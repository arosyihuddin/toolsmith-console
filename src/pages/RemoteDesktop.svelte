<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from "svelte";
  import { watchTopic } from "$lib/api/events";
  import { Cpu, ExternalLink, Globe, Maximize2, Monitor, MonitorPlay, MonitorSmartphone, Play, Power, RefreshCw, Square, TriangleAlert, Unplug, Users } from "@lucide/svelte";
  import { Badge, Button, CodeBlock, EmptyState, IconButton, ListSkeleton, Panel } from "$lib/components/ui";
  import { errorMessage, remoteDesktopApi } from "$lib/api";
  import { toast } from "$lib/stores/toast.svelte";
  import type { RemoteDesktopStatus } from "$lib/types";

  let status = $state<RemoteDesktopStatus | null>(null);
  let loading = $state(true);
  let error = $state("");
  let busy = $state<"" | "start" | "stop">("");
  // The viewer starts a streaming session as soon as it loads, so it is
  // only mounted after the user asks to connect.
  let connected = $state(false);
  let frameKey = $state(0);
  let frame = $state<HTMLIFrameElement>();

  // What the viewer inside the frame shows: TailRemote keeps its "Connecting…"
  // card up until video arrives. The viewer is served on this origin by the
  // runtime proxy, so the console can read it. If the card stays up, the video
  // (WebRTC, sent straight from the server) is not reaching this device.
  type VideoState = "idle" | "connecting" | "streaming" | "stalled";
  let video = $state<VideoState>("idle");
  const STALL_MS = 12_000;
  let frameObserver: MutationObserver | undefined;
  let stallTimer: ReturnType<typeof setTimeout> | undefined;

  function stopWatching() {
    frameObserver?.disconnect();
    frameObserver = undefined;
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = undefined;
  }

  function watchFrame() {
    stopWatching();
    video = "connecting";
    addCursorButton();

    const inspect = () => {
      let doc: Document | null | undefined;
      try {
        doc = frame?.contentDocument;
      } catch {
        stopWatching();
        return;
      }
      if (!doc) return;
      const card = doc.getElementById("connection");
      const waiting = Boolean(card && !card.hidden && card.offsetParent !== null);
      if (!waiting && doc.getElementById("stage")) {
        video = "streaming";
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = undefined;
        return;
      }
      if (waiting) {
        // Lost after streaming (network change): wait for TailRemote to retry.
        if (video === "streaming") video = "connecting";
        if (!stallTimer) {
          stallTimer = setTimeout(() => {
            stallTimer = undefined;
            const currentCard = frame?.contentDocument?.getElementById("connection");
            if (currentCard && !currentCard.hidden && currentCard.offsetParent !== null) video = "stalled";
          }, STALL_MS);
        }
      }
    };

    const doc = frame?.contentDocument;
    if (!doc?.documentElement) return;
    frameObserver = new MutationObserver(inspect);
    frameObserver.observe(doc.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden"],
    });
    inspect();
  }

  // "Computer cursor": keep the server's real cursor visible during the session
  // (TailRemote hides it and draws its own in the viewer). The runtime proxy's
  // cursorScript reads localStorage "toolsmith.remoteShowCursor" when the viewer
  // loads and offers window.__tsmSetShowCursor for the running session. The
  // button goes into TailRemote's own toolbar, like in the mobile app; the
  // viewer is on this origin through the proxy, so the console can add it.
  type CursorWindow = Window & { __tsmSetShowCursor?: (on: boolean) => Promise<boolean>; __tsmShowCursorOn?: () => boolean };
  const CURSOR_ICON = '<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 2.5l9 4.2-3.9 1.2-1.2 3.9z"/><path d="M8.7 8.7l3.8 3.8"/></svg>';

  function addCursorButton(tries = 0) {
    let doc: Document | null | undefined;
    let win: CursorWindow | null | undefined;
    try {
      doc = frame?.contentDocument;
      win = frame?.contentWindow as CursorWindow | null | undefined;
    } catch {
      return;
    }
    if (!doc || !win || typeof win.__tsmSetShowCursor !== "function") return;
    const toolbar = doc.getElementById("toolbar");
    if (!toolbar) {
      if (tries < 40) setTimeout(() => addCursorButton(tries + 1), 250);
      return;
    }
    if (doc.getElementById("tsmCursor")) return;
    const style = doc.createElement("style");
    style.textContent = "#toolbar #tsmCursor{width:30px;padding:0;justify-content:center}#toolbar #tsmCursor[aria-pressed=true]{background:#3b82f647;color:#93c5fd}";
    doc.head.appendChild(style);
    const button = doc.createElement("button");
    button.id = "tsmCursor";
    button.type = "button";
    button.className = "iconOnly";
    button.innerHTML = CURSOR_ICON;
    const paint = () => {
      const on = Boolean(win?.__tsmShowCursorOn?.());
      const label = on ? t("Kursor komputer: tampil") : t("Kursor komputer: disembunyikan");
      button.setAttribute("aria-pressed", on ? "true" : "false");
      button.setAttribute("aria-label", label);
      button.title = label;
    };
    button.addEventListener("click", async () => {
      const next = !win?.__tsmShowCursorOn?.();
      const ok = await win?.__tsmSetShowCursor?.(next);
      paint();
      toast.info(next ? t("Kursor komputer: tampil") : t("Kursor komputer: disembunyikan"), ok === false ? t("Berlaku setelah sambungan berikutnya") : undefined);
    });
    paint();
    const full = doc.getElementById("full");
    toolbar.insertBefore(button, full && full.parentNode === toolbar ? full : null);
  }

  const ready = $derived(Boolean(status?.installed && status.running && status.direct.enabled));
  const displays = $derived(status?.displays ?? []);
  const viewUrl = $derived(remoteDesktopApi.viewUrl());

  async function load() {
    error = "";
    try {
      status = await remoteDesktopApi.status();
      if (!status.running || !status.direct.enabled) disconnect();
    } catch (reason) {
      error = errorMessage(reason, "Gagal memuat status Remote Desktop");
    } finally {
      loading = false;
    }
  }

  function apply(next: RemoteDesktopStatus) {
    status = next;
    error = "";
    loading = false;
    if (!next.running || !next.direct.enabled) disconnect();
  }

  onMount(() => {
    // The route answers { remoteDesktop }, in a push and in the fallback alike.
    const stop = watchTopic<{ remoteDesktop: RemoteDesktopStatus }>("/api/remote-desktop", {
      onData: (data) => apply(data.remoteDesktop),
      onError: (err) => { error = err.message || "Gagal memuat status Remote Desktop"; loading = false; },
      fallback: async () => ({ remoteDesktop: await remoteDesktopApi.status() }),
      every: 15_000,
    });
    const onInstanceChange = () => { loading = true; status = null; disconnect(); void load(); };
    window.addEventListener("toolsmith-console:instance-change", onInstanceChange);
    return () => {
      stop();
      stopWatching();
      window.removeEventListener("toolsmith-console:instance-change", onInstanceChange);
    };
  });

  async function control(action: "start" | "stop") {
    busy = action;
    try {
      status = action === "start" ? await remoteDesktopApi.start() : await remoteDesktopApi.stop();
      if (action === "stop") disconnect();
      toast.success(action === "start" ? "TailRemote berjalan" : "TailRemote dihentikan");
    } catch (reason) {
      toast.error(action === "start" ? "Gagal menjalankan TailRemote" : "Gagal menghentikan TailRemote", errorMessage(reason, ""));
    } finally {
      busy = "";
    }
  }

  function reconnect() {
    frameKey += 1;
    connected = true;
    video = "connecting";
  }

  function disconnect() {
    connected = false;
    video = "idle";
    stopWatching();
  }

  const videoBadge = $derived(
    !connected ? { tone: "neutral" as const, label: "Belum terhubung" }
    : video === "streaming" ? { tone: "success" as const, label: "Terhubung" }
    : video === "stalled" ? { tone: "warning" as const, label: "Video belum tersambung" }
    : { tone: "info" as const, label: "Menghubungkan…" },
  );

  function fullscreen() {
    frame?.requestFullscreen?.().catch(() => {});
  }
</script>

<div class="flex min-h-0 flex-col gap-4">
  <Panel
    title={t('Remote Desktop')}
    description={t('Layar server ini lewat TailRemote, proyek terpisah berlisensi AGPL-3.0, langsung di Console.')}
    tag={status ? (status.installed && status.supported === false ? t("Perlu diperbarui") : status.running ? t("Berjalan") : status.installed ? t("Berhenti") : t("Belum terpasang")) : undefined}
    tagTone={status?.installed && status.supported === false ? "warning" : status?.running ? "success" : status?.installed ? "warning" : "neutral"}
  >
    {#snippet actions()}
      <IconButton label={t('Muat ulang status')} onclick={() => { loading = true; void load(); }}><RefreshCw size={15} /></IconButton>
      {#if status?.installed}
        {#if status.running}
          <Button size="sm" variant="secondary" onclick={() => control("stop")} disabled={busy !== ""}><Square size={13} /> {busy === "stop" ? t("Menghentikan…") : t("Stop")}</Button>
        {:else}
          <Button size="sm" variant="primary" onclick={() => control("start")} disabled={busy !== ""}><Play size={13} /> {busy === "start" ? t("Menjalankan…") : t("Start")}</Button>
        {/if}
      {/if}
    {/snippet}

    {#if error}<p class="border-b border-line bg-danger/5 px-4 py-2 text-sm text-danger" role="alert">{t(error)}</p>{/if}

    {#if loading && !status}
      <ListSkeleton rows={2} label={t('Memuat status Remote Desktop')} />
    {:else if status && !status.installed}
      <EmptyState icon={MonitorSmartphone} title={t('TailRemote belum terpasang')} description={t('Pasang TailRemote di server ini, lalu muat ulang halaman ini.')}>
        <Button size="sm" variant="secondary" href="https://github.com/LewisOrton/tailremote#install" target="_blank" rel="noopener noreferrer"><ExternalLink size={13} /> {t('Cara memasang')}</Button>
      </EmptyState>
    {:else if status && status.supported === false}
      <EmptyState icon={MonitorSmartphone} title={t('Versi TailRemote terlalu lama')} description={`Server ini memakai TailRemote ${status.version || t("versi tidak dikenal")}. Toolsmith butuh TailRemote ${status.minVersion ?? "2.5.1"} atau lebih baru. Perbarui TailRemote di server ini, lalu muat ulang halaman ini.`}>
        <Button size="sm" variant="secondary" href="https://github.com/LewisOrton/tailremote#install" target="_blank" rel="noopener noreferrer"><ExternalLink size={13} /> {t('Cara memperbarui')}</Button>
      </EmptyState>
    {:else if status && !status.running}
      <EmptyState icon={Power} title={t('TailRemote tidak berjalan')} description={t('Jalankan host TailRemote untuk melihat layar server ini.')}>
        <Button size="sm" variant="primary" onclick={() => control("start")} disabled={busy !== ""}><Play size={13} /> {t('Start')}</Button>
      </EmptyState>
    {:else if status && !status.direct.enabled}
      <div class="space-y-3 px-4 py-4 text-sm">
        <p class="text-warning">{t('Direct Network TailRemote belum aktif. Console terhubung ke TailRemote lewat Direct Network, jadi aktifkan dulu di server:')}</p>
        <CodeBlock code="tailremote direct on" />
      </div>
    {:else if status}
      <div class="grid gap-3 p-4 sm:px-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div class="min-w-0 space-y-2">
          <div class="text-xs font-medium uppercase tracking-wide text-fg-faint">{t('Layar')}</div>
          <ul class="space-y-1.5">
            {#each displays as d (d.name)}
              {@const virtual = /virtual/i.test(d.detail)}
              <li class="flex min-w-0 items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2">
                <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface-hover text-fg-subtle"><Monitor size={16} /></span>
                <div class="min-w-0 flex-1">
                  <div class="truncate text-sm font-medium text-fg">{d.name}</div>
                  <div class="truncate text-xs text-fg-subtle">{d.detail.replace(/,\s*(primary|virtual)\b/gi, "")}</div>
                </div>
                {#if d.primary}<Badge tone="accent">{t('utama')}</Badge>{/if}
                {#if virtual}<Badge tone="info">{t('virtual')}</Badge>{/if}
              </li>
            {:else}
              <li class="text-sm text-fg-subtle">—</li>
            {/each}
          </ul>
        </div>
        <dl class="grid grid-cols-2 gap-2 self-start">
          <div class="rounded-lg border border-line bg-surface px-3 py-2">
            <dt class="flex items-center gap-1.5 text-xs text-fg-faint"><Users size={12} /> {t('Sesi')}</dt>
            <dd class="mt-0.5 truncate text-sm text-fg">{status.sessions.trim().toLowerCase() === "none" ? t("Tidak ada") : status.sessions || "—"}</dd>
          </div>
          <div class="rounded-lg border border-line bg-surface px-3 py-2">
            <dt class="flex items-center gap-1.5 text-xs text-fg-faint"><Cpu size={12} /> {t('Encoder')}</dt>
            <dd class="mt-0.5 truncate text-sm text-fg">{status.encoder || "—"}</dd>
          </div>
          <div class="col-span-2 rounded-lg border border-line bg-surface px-3 py-2">
            <dt class="flex items-center gap-1.5 text-xs text-fg-faint"><Globe size={12} /> {t('Alamat tailnet')}</dt>
            <dd class="mt-0.5 truncate text-sm">
              {#if status.url && /^https:/.test(status.url)}<a class="text-accent-link hover:underline" href={status.url} target="_blank" rel="noopener noreferrer">{status.url.replace(/^https:\/\//, "")}</a>{:else}<span class="text-fg-subtle">{t('Tidak ada')}</span>{/if}
            </dd>
          </div>
        </dl>
      </div>
    {/if}
  </Panel>

  {#if ready}
    <section class="flex min-h-[420px] flex-1 flex-col overflow-hidden rounded-xl border border-line bg-surface-raised">
      <div class="flex min-h-12 flex-wrap items-center gap-2 border-b border-line px-3 py-2 sm:px-4">
        <Badge tone={videoBadge.tone}>{t(videoBadge.label)}</Badge>
        {#if !connected || video !== "streaming"}
          <span class="hidden min-w-0 truncate text-xs text-fg-subtle md:inline">{t('Video dikirim langsung dari server ke perangkat ini, jadi perangkat ini perlu berada di tailnet atau jaringan yang sama.')}</span>
        {/if}
        <div class="ml-auto flex items-center gap-2">
          {#if connected}
            <div class="flex items-center rounded-lg border border-line bg-surface p-0.5">
              <IconButton size="sm" label={t('Layar penuh')} onclick={fullscreen}><Maximize2 size={14} /></IconButton>
              <IconButton size="sm" label={t('Sambungkan ulang')} onclick={reconnect}><RefreshCw size={14} /></IconButton>
              <IconButton size="sm" label={t('Putuskan')} onclick={disconnect} class="hover:!text-danger"><Unplug size={14} /></IconButton>
            </div>
            <Button size="sm" variant="secondary" href={viewUrl} target="_blank" rel="noopener"><ExternalLink size={13} /> {t('Tab baru')}</Button>
          {/if}
        </div>
      </div>
      {#if connected}
        {#if video === "stalled"}
          <div class="flex flex-wrap items-center gap-3 border-b border-warning/30 bg-warning/10 px-4 py-2.5 text-sm" role="status">
            <TriangleAlert size={16} class="shrink-0 text-warning" />
            <p class="min-w-0 flex-1 text-warning">{t('Video belum tersambung. Perangkat ini kemungkinan tidak satu jaringan dengan server dan tidak memakai Tailscale, atau firewall server memblokir UDP dari jaringan ini.')}</p>
            <Button size="sm" variant="secondary" onclick={reconnect}><RefreshCw size={13} /> {t('Coba lagi')}</Button>
          </div>
        {/if}
        {#key frameKey}
          <iframe
            bind:this={frame}
            src={viewUrl}
            title={t('TailRemote viewer')}
            class="h-[calc(100vh-280px)] min-h-[420px] w-full flex-1 bg-black"
            allow="autoplay; fullscreen; clipboard-read; clipboard-write; keyboard-map"
            allowfullscreen
            onload={watchFrame}
          ></iframe>
        {/key}
      {:else}
        <div class="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
          <span class="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent-link"><MonitorPlay size={26} /></span>
          <div class="space-y-1">
            <p class="text-md font-semibold text-fg">{t('Siap menampilkan layar server')}</p>
            <p class="max-w-md text-sm text-fg-subtle">{t('Menghubungkan memulai sesi streaming layar server di TailRemote.')}</p>
          </div>
          <div class="flex flex-wrap items-center justify-center gap-2">
            <Button variant="primary" onclick={reconnect}><MonitorSmartphone size={15} /> {t('Hubungkan')}</Button>
            <Button variant="secondary" href={viewUrl} target="_blank" rel="noopener"><ExternalLink size={14} /> {t('Buka di tab baru')}</Button>
          </div>
        </div>
      {/if}
      <p class="border-t border-line px-3 py-1.5 text-[11px] text-fg-faint sm:px-4">
        {t('Viewer: TailRemote {v0} ·', { v0: status?.version })}
        <a class="hover:text-fg hover:underline" href="https://github.com/LewisOrton/tailremote" target="_blank" rel="noopener noreferrer">{t('source (AGPL-3.0)')}</a>
        {t('· ditampilkan lewat proxy Toolsmith tanpa mengubah instalasi TailRemote.')}
      </p>
    </section>
  {/if}
</div>
