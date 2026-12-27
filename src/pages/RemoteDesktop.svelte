<script lang="ts">
  import { onMount } from "svelte";
  import { ExternalLink, Maximize2, MonitorSmartphone, Play, Power, RefreshCw, Square, Unplug, Wifi } from "@lucide/svelte";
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

  const ready = $derived(Boolean(status?.installed && status.running && status.direct.enabled));
  const viewUrl = $derived(remoteDesktopApi.viewUrl());

  async function load() {
    error = "";
    try {
      status = await remoteDesktopApi.status();
      if (!status.running || !status.direct.enabled) connected = false;
    } catch (reason) {
      error = errorMessage(reason, "Gagal memuat status Remote Desktop");
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void load();
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 15_000);
    const onInstanceChange = () => { loading = true; status = null; connected = false; void load(); };
    window.addEventListener("toolsmith-console:instance-change", onInstanceChange);
    return () => {
      clearInterval(timer);
      window.removeEventListener("toolsmith-console:instance-change", onInstanceChange);
    };
  });

  async function control(action: "start" | "stop") {
    busy = action;
    try {
      status = action === "start" ? await remoteDesktopApi.start() : await remoteDesktopApi.stop();
      if (action === "stop") connected = false;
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
  }

  function fullscreen() {
    frame?.requestFullscreen?.().catch(() => {});
  }
</script>

<div class="flex min-h-0 flex-col gap-4">
  <Panel
    title="Remote Desktop"
    description="Layar server ini lewat TailRemote, proyek terpisah berlisensi AGPL-3.0, langsung di Console."
    tag={status ? (status.installed && status.supported === false ? "Perlu diperbarui" : status.running ? "Berjalan" : status.installed ? "Berhenti" : "Belum terpasang") : undefined}
    tagTone={status?.installed && status.supported === false ? "warning" : status?.running ? "success" : status?.installed ? "warning" : "neutral"}
  >
    {#snippet actions()}
      <IconButton label="Muat ulang status" onclick={() => { loading = true; void load(); }}><RefreshCw size={15} /></IconButton>
      {#if status?.installed}
        {#if status.running}
          <Button size="sm" variant="secondary" onclick={() => control("stop")} disabled={busy !== ""}><Square size={13} /> {busy === "stop" ? "Menghentikan…" : "Stop"}</Button>
        {:else}
          <Button size="sm" variant="primary" onclick={() => control("start")} disabled={busy !== ""}><Play size={13} /> {busy === "start" ? "Menjalankan…" : "Start"}</Button>
        {/if}
      {/if}
    {/snippet}

    {#if error}<p class="border-b border-line bg-danger/5 px-4 py-2 text-sm text-danger" role="alert">{error}</p>{/if}

    {#if loading && !status}
      <ListSkeleton rows={2} label="Memuat status Remote Desktop" />
    {:else if status && !status.installed}
      <EmptyState icon={MonitorSmartphone} title="TailRemote belum terpasang" description="Pasang TailRemote di server ini, lalu muat ulang halaman ini.">
        <Button size="sm" variant="secondary" href="https://github.com/LewisOrton/tailremote#install" target="_blank" rel="noopener noreferrer"><ExternalLink size={13} /> Cara memasang</Button>
      </EmptyState>
    {:else if status && status.supported === false}
      <EmptyState icon={MonitorSmartphone} title="Versi TailRemote terlalu lama" description={`Server ini memakai TailRemote ${status.version || "versi tidak dikenal"}. Toolsmith butuh TailRemote ${status.minVersion ?? "2.5.1"} atau lebih baru. Perbarui TailRemote di server ini, lalu muat ulang halaman ini.`}>
        <Button size="sm" variant="secondary" href="https://github.com/LewisOrton/tailremote#install" target="_blank" rel="noopener noreferrer"><ExternalLink size={13} /> Cara memperbarui</Button>
      </EmptyState>
    {:else if status && !status.running}
      <EmptyState icon={Power} title="TailRemote tidak berjalan" description="Jalankan host TailRemote untuk melihat layar server ini.">
        <Button size="sm" variant="primary" onclick={() => control("start")} disabled={busy !== ""}><Play size={13} /> Start</Button>
      </EmptyState>
    {:else if status && !status.direct.enabled}
      <div class="space-y-3 px-4 py-4 text-sm">
        <p class="text-warning">Direct Network TailRemote belum aktif. Console terhubung ke TailRemote lewat Direct Network, jadi aktifkan dulu di server:</p>
        <CodeBlock code="tailremote direct on" />
      </div>
    {:else if status}
      <div class="grid gap-x-6 gap-y-2 border-b border-line px-4 py-3 text-xs text-fg-subtle sm:grid-cols-2 lg:grid-cols-4">
        <div><div class="text-fg-faint">Monitor</div><div class="text-fg">{status.displays.map((d) => d.name + (d.detail ? " (" + d.detail + ")" : "")).join(", ") || "—"}</div></div>
        <div><div class="text-fg-faint">Sesi</div><div class="text-fg">{status.sessions || "—"}</div></div>
        <div><div class="text-fg-faint">Encoder</div><div class="text-fg">{status.encoder || "—"}</div></div>
        <div>
          <div class="text-fg-faint">Tailscale</div>
          {#if status.url}<a class="text-accent hover:underline" href={status.url} target="_blank" rel="noopener noreferrer">{status.url.replace(/^https:\/\//, "")}</a>{:else}<span class="text-fg">—</span>{/if}
        </div>
      </div>
    {/if}
  </Panel>

  {#if ready}
    <section class="flex min-h-[420px] flex-1 flex-col overflow-hidden rounded-xl border border-line bg-surface-raised">
      <div class="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <Badge tone={connected ? "success" : "neutral"}>{connected ? "Terhubung" : "Belum terhubung"}</Badge>
        <span class="hidden text-xs text-fg-subtle sm:inline">Video dikirim langsung dari server ke perangkat ini, jadi perangkat ini perlu berada di tailnet atau jaringan yang sama.</span>
        <div class="ml-auto flex items-center gap-1">
          {#if connected}
            <IconButton label="Layar penuh" onclick={fullscreen}><Maximize2 size={15} /></IconButton>
            <IconButton label="Sambungkan ulang" onclick={reconnect}><RefreshCw size={15} /></IconButton>
            <IconButton label="Putuskan" onclick={() => (connected = false)}><Unplug size={15} /></IconButton>
          {/if}
          <Button size="sm" variant="ghost" href={viewUrl} target="_blank" rel="noopener"><ExternalLink size={13} /> Tab baru</Button>
        </div>
      </div>
      {#if connected}
        {#key frameKey}
          <iframe
            bind:this={frame}
            src={viewUrl}
            title="TailRemote viewer"
            class="h-[calc(100vh-260px)] min-h-[420px] w-full flex-1 bg-black"
            allow="autoplay; fullscreen; clipboard-read; clipboard-write; keyboard-map"
            allowfullscreen
          ></iframe>
        {/key}
      {:else}
        <div class="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-16 text-center">
          <span class="flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-surface-hover text-fg-subtle"><Wifi size={22} /></span>
          <p class="max-w-md text-sm text-fg-subtle">Menghubungkan memulai sesi streaming layar server di TailRemote.</p>
          <Button variant="primary" onclick={reconnect}><MonitorSmartphone size={15} /> Hubungkan</Button>
        </div>
      {/if}
      <p class="border-t border-line px-3 py-1.5 text-[11px] text-fg-faint">
        Viewer: TailRemote {status?.version} ·
        <a class="hover:text-fg hover:underline" href="https://github.com/LewisOrton/tailremote" target="_blank" rel="noopener noreferrer">source (AGPL-3.0)</a>
        · ditampilkan lewat proxy Toolsmith tanpa mengubah instalasi TailRemote.
      </p>
    </section>
  {/if}
</div>
