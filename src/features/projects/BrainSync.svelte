<script lang="ts">
  /**
   * Sync a project between Toolsmith runtimes. One runtime is the hub; others
   * join it as replicas with a one-time invitation (valid 10 minutes).
   * The invitation is shown as one "join code" (hub address + brain + invitation).
   */
  import { onMount } from "svelte";
  import { AlertTriangle, Check, Copy, Link2, Network, RefreshCw, Server, ShieldOff, Unplug, UserPlus } from "@lucide/svelte";
  import { Badge, Button, ConfirmDialog, EmptyState, IconButton, Input, ListSkeleton } from "$lib/components/ui";
  import { errorMessage } from "$lib/api";
  import { instancesApi, type Instance } from "$lib/api/instances";
  import {
    brainApi, brainKindLabel, brainUnsupported, brainValueText,
    type BrainConflict, type BrainInventory, type BrainInvitation, type BrainKind, type BrainPairing, type BrainStatus, type BrainHubPreview,
  } from "$lib/api/brain";
  import { toast } from "$lib/stores/toast.svelte";
  import { timeAgo } from "./agents";

  let { projectId, onchange }: { projectId: string; onchange?: () => void } = $props();

  const KINDS: BrainKind[] = ["summary", "handoff", "todo", "decision", "knowledge"];
  const ACTIVE_INSTANCE_KEY = "toolsmith-console-active-instance";

  let status = $state<BrainStatus | null>(null);
  let conflicts = $state<BrainConflict[]>([]);
  let peers = $state<{ replica: string; revoked: number }[]>([]);
  let busy = $state("");
  let instances = $state<Instance[]>([]);
  let unsupported = $state(false);

  // Setup
  let setup = $state<"" | "hub" | "join">("");
  let kinds = $state<BrainKind[]>(["summary", "handoff", "todo", "decision", "knowledge"]);
  let localPreview = $state<BrainInventory | null>(null);
  let hubPreview = $state<BrainHubPreview | null>(null);
  let joinCode = $state("");
  let pairing = $state<Omit<BrainPairing, "categories">>({ endpoint: "", brain: "", invitation: "" });
  let invitation = $state<(BrainInvitation & { code: string; endpoint: string }) | null>(null);
  let copied = $state(false);
  let confirmDisconnect = $state(false);
  let revokeTarget = $state<string | null>(null);

  const linked = $derived(status && status.mode !== "local" ? status : null);
  const activeInstance = $derived.by(() => {
    let id: string | null = null;
    try { id = localStorage.getItem(ACTIVE_INSTANCE_KEY); } catch {}
    return instances.find((i) => i.id === id) ?? null;
  });
  const httpsInstances = $derived(instances.filter((i) => i.id !== activeInstance?.id && i.baseUrl.startsWith("https://")));

  async function load(id = projectId) {
    try {
      const next = await brainApi.status(id);
      if (id !== projectId) return;
      status = next;
      if (next.mode !== "local") {
        const [c, p] = await Promise.all([brainApi.conflicts(id), next.mode === "hub" ? brainApi.peers(id) : Promise.resolve([])]);
        conflicts = c;
        peers = p;
      } else {
        conflicts = [];
        peers = [];
      }
    } catch (reason) {
      if (brainUnsupported(reason)) { unsupported = true; return; }
      toast.error("Gagal memuat status sinkronisasi", errorMessage(reason, ""));
    }
  }

  // Reset only when another project is opened; the parent re-renders this
  // component with the same id after every project reload.
  let shownId = "";
  $effect(() => {
    const id = projectId;
    if (id === shownId) return;
    shownId = id;
    status = null;
    setup = "";
    invitation = null;
    localPreview = null;
    hubPreview = null;
    void load(id);
  });
  onMount(() => {
    void instancesApi.list().then((r) => (instances = r.instances)).catch(() => undefined);
    // Replicas sync in the background; keep the numbers fresh while this tab is open.
    const timer = setInterval(() => { if (!document.hidden && linked) void load(); }, 10_000);
    return () => clearInterval(timer);
  });

  async function run<T>(label: string, action: () => Promise<T>, done?: string, changesProject = true) {
    busy = label;
    try {
      const result = await action();
      if (done) toast.success(done);
      await load();
      if (changesProject) onchange?.();
      return result;
    } catch (reason) {
      toast.error("Gagal", errorMessage(reason, ""));
      return undefined;
    } finally {
      busy = "";
    }
  }

  function toggleKind(kind: BrainKind) {
    kinds = kinds.includes(kind) ? kinds.filter((k) => k !== kind) : [...kinds, kind];
    localPreview = null;
    hubPreview = null;
  }

  // ---- join code: base64url JSON of the hub address, brain id and invitation
  function encodeCode(value: { endpoint: string; brain: string; invitation: string; categories: BrainKind[] }) {
    return "tsb1." + btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function decodeCode(code: string) {
    const raw = code.trim().replace(/^tsb1\./, "").replace(/-/g, "+").replace(/_/g, "/");
    const value = JSON.parse(atob(raw)) as { endpoint?: string; brain?: string; invitation?: string; categories?: BrainKind[] };
    if (!value.endpoint || !value.brain || !value.invitation) throw new Error("Kode tidak lengkap");
    return value;
  }
  $effect(() => {
    if (!joinCode.trim()) return;
    try {
      const value = decodeCode(joinCode);
      pairing = { endpoint: value.endpoint!, brain: value.brain!, invitation: value.invitation! };
      if (value.categories?.length) kinds = value.categories.filter((k) => KINDS.includes(k));
      hubPreview = null;
    } catch {
      // Leave the fields for manual entry.
    }
  });

  const hubEndpoint = $derived.by(() => {
    const base = activeInstance?.baseUrl ?? "";
    try { const url = new URL(base); return url.protocol === "https:" ? url.origin + "/" : ""; } catch { return ""; }
  });

  async function previewHub() {
    localPreview = (await run("preview", () => brainApi.preview(projectId, { categories: kinds }), undefined, false))?.local ?? null;
    return localPreview;
  }
  // "Jadikan hub" checks the content first when that was not done yet.
  async function makeHub() {
    const preview = localPreview ?? (await previewHub());
    if (!preview || preview.blocked.length) return;
    const result = await run("hub", () => brainApi.makeHub(projectId, kinds), "Proyek sekarang menjadi hub");
    if (result) setup = "";
  }
  async function createInvite() {
    const result = await run("invite", () => brainApi.invite(projectId), undefined, false);
    if (!result || !linked) return;
    const endpoint = hubEndpoint;
    invitation = { ...result, endpoint, code: encodeCode({ endpoint, brain: result.brain, invitation: result.invitation, categories: linked.categories }) };
    copied = false;
  }
  async function copyInvite() {
    if (!invitation) return;
    try { await navigator.clipboard.writeText(invitation.code); copied = true; } catch { toast.error("Tidak bisa menyalin", "Salin kodenya secara manual."); }
  }
  async function previewJoin() {
    const result = await run("preview", () => brainApi.preview(projectId, { categories: kinds, ...pairing }), undefined, false);
    localPreview = result?.local ?? null;
    hubPreview = result?.hub ?? null;
    return result;
  }
  async function join() {
    if (!hubPreview || !localPreview) await previewJoin();
    if (!hubPreview || !localPreview || localPreview.blocked.length) return;
    const result = await run("join", () => brainApi.join(projectId, { ...pairing, categories: kinds }), "Proyek tersambung ke hub");
    if (result) { setup = ""; joinCode = ""; }
  }

  async function resolve(conflict: BrainConflict, pick: number) {
    const [kind, id] = conflict.item.split(/:(.*)/s) as [BrainKind, string];
    await run("resolve", () => brainApi.resolve(projectId, { kind, id, parents: conflict.tips.map((t) => t.revision), value: conflict.tips[pick].value }), "Konflik diselesaikan");
  }

  const stateTone = (state: string) => (state === "ready" ? "success" : state === "offline" || state === "restore_required" ? "danger" : "warning");
  const stateLabel: Record<string, string> = {
    ready: "Sinkron", pending: "Menyinkronkan", offline: "Hub tidak terjangkau", disconnecting: "Memutuskan…", restore_required: "Perlu pemulihan",
  };
  const countText = (counts: Partial<Record<BrainKind, number>>) =>
    KINDS.filter((k) => counts[k]).map((k) => `${counts[k]} ${brainKindLabel[k].toLowerCase()}`).join(", ") || "kosong";
</script>

<div class="h-full space-y-4 overflow-auto p-3 sm:p-4">
  {#if unsupported}
    <EmptyState icon={Network} title="Runtime belum mendukung" description="Sinkronisasi proyek butuh Toolsmith MCP 0.10 atau lebih baru. Perbarui runtime dengan toolsmith update --nightly." />
  {:else if status === null}
    <ListSkeleton rows={3} label="Memuat status sinkronisasi" />
  {:else if !linked}
    <!-- Not linked -->
    <div class="rounded-lg border border-line p-4">
      <div class="flex items-start gap-3">
        <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-hover text-fg-subtle"><Network size={17} /></span>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium text-fg">Proyek ini hanya ada di runtime ini</p>
          <p class="mt-1 text-sm text-fg-subtle">Sambungkan ke runtime Toolsmith lain (misalnya laptop) supaya ringkasan, serah terima, todo, dan memori ikut sama di sana. Satu runtime jadi <b>hub</b>, yang lain bergabung sebagai <b>replika</b>.</p>
        </div>
      </div>
      <div class="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant={setup === "hub" ? "primary" : "secondary"} onclick={() => { setup = "hub"; localPreview = null; }}><Server size={13} /> Jadikan hub</Button>
        <Button size="sm" variant={setup === "join" ? "primary" : "secondary"} onclick={() => { setup = "join"; localPreview = null; hubPreview = null; }}><Link2 size={13} /> Gabung ke hub</Button>
      </div>
    </div>

    {#if setup}
      <div class="space-y-3 rounded-lg border border-line p-4">
        {#if setup === "join"}
          <label class="block space-y-1.5 text-sm"><span class="font-medium text-fg">Kode gabung dari hub</span>
            <Input bind:value={joinCode} placeholder="tsb1.…" class="font-mono" /></label>
          <details class="text-sm">
            <summary class="cursor-pointer text-fg-subtle">Isi manual</summary>
            <div class="mt-2 grid gap-2 sm:grid-cols-3">
              <Input bind:value={pairing.endpoint} placeholder="https://hub.contoh.com/" aria-label="Alamat hub" class="font-mono" />
              <Input bind:value={pairing.brain} placeholder="ID brain" aria-label="ID brain" class="font-mono" />
              <Input bind:value={pairing.invitation} placeholder="Undangan" aria-label="Undangan" class="font-mono" />
            </div>
            {#if httpsInstances.length}
              <div class="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-fg-subtle">Instance lain:
                {#each httpsInstances as inst (inst.id)}
                  <button type="button" class="rounded border border-line px-1.5 py-0.5 hover:bg-surface-hover" onclick={() => (pairing.endpoint = new URL(inst.baseUrl).origin + "/")}>{inst.name}</button>
                {/each}
              </div>
            {/if}
          </details>
        {/if}

        <div>
          <p class="text-sm font-medium text-fg">Yang dibagikan</p>
          <div class="mt-2 flex flex-wrap gap-1.5">
            {#each KINDS as kind (kind)}
              <button type="button" onclick={() => toggleKind(kind)} aria-pressed={kinds.includes(kind)}
                class={["flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs transition-colors", kinds.includes(kind) ? "border-accent/60 bg-accent/10 text-fg" : "border-line text-fg-subtle hover:bg-surface-hover"]}>
                {#if kinds.includes(kind)}<Check size={12} />{/if}{brainKindLabel[kind]}
              </button>
            {/each}
          </div>
          {#if setup === "join"}<p class="mt-1.5 text-xs text-fg-faint">Harus sama dengan pilihan di hub.</p>{/if}
        </div>

        {#if localPreview}
          <div class="rounded-md bg-surface-hover/60 px-3 py-2 text-sm text-fg-muted">
            <p>Dari runtime ini: {countText(localPreview.counts)}.</p>
            {#if hubPreview}<p class="mt-1">Dari hub: {countText(hubPreview.counts as Partial<Record<BrainKind, number>>)}.</p>{/if}
            {#if localPreview.blocked.length}
              <p class="mt-2 flex items-start gap-1.5 text-warning"><AlertTriangle size={14} class="mt-0.5 shrink-0" />
                {localPreview.blocked.length} item ditahan karena berisi data mirip rahasia, path absolut, atau file di luar proyek. Ubah atau hapus item itu dulu: {localPreview.blocked.slice(0, 6).join(", ")}{localPreview.blocked.length > 6 ? ", …" : ""}</p>
            {/if}
          </div>
        {/if}

        <div class="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" onclick={() => (setup = "")}>Batal</Button>
          {#if setup === "hub"}
            <Button size="sm" variant="secondary" disabled={!kinds.length || !!busy} onclick={previewHub}>Periksa isi</Button>
            <Button size="sm" variant="primary" disabled={!kinds.length || (localPreview?.blocked.length ?? 0) > 0 || !!busy} onclick={makeHub}>{busy === "hub" ? "Menyiapkan…" : "Jadikan hub"}</Button>
          {:else}
            <Button size="sm" variant="secondary" disabled={!kinds.length || !pairing.endpoint || !pairing.brain || !pairing.invitation || !!busy} onclick={previewJoin}>{busy === "preview" ? "Menghubungi hub…" : "Periksa"}</Button>
            <Button size="sm" variant="primary" disabled={!kinds.length || !pairing.endpoint || !pairing.brain || !pairing.invitation || (localPreview?.blocked.length ?? 0) > 0 || !!busy} onclick={join}>{busy === "join" ? "Menyambungkan…" : "Gabung"}</Button>
          {/if}
        </div>
      </div>
    {/if}
  {:else}
    <!-- Linked -->
    <div class="rounded-lg border border-line p-4">
      <div class="flex flex-wrap items-center gap-2">
        <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-hover text-fg-subtle">{#if linked.mode === "hub"}<Server size={17} />{:else}<Link2 size={17} />{/if}</span>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium text-fg">{linked.mode === "hub" ? "Hub" : "Replika"}{#if linked.mode === "replica" && linked.endpoint} dari <span class="font-mono">{linked.endpoint}</span>{/if}</p>
          <p class="text-xs text-fg-subtle">Membagikan: {linked.categories.map((k) => brainKindLabel[k]).join(", ")}{linked.synced ? " · sinkron " + timeAgo(linked.synced) : ""}</p>
        </div>
        {#if linked.mode === "replica"}<Badge tone={stateTone(linked.state)}>{stateLabel[linked.state] ?? linked.state}</Badge>{/if}
        {#if linked.pending}<Badge tone="warning">{linked.pending} tertunda</Badge>{/if}
        {#if linked.conflicts}<Badge tone="danger">{linked.conflicts} konflik</Badge>{/if}
        <IconButton label="Muat ulang" onclick={() => load()}><RefreshCw size={15} /></IconButton>
      </div>
      <div class="mt-3 flex flex-wrap gap-2">
        {#if linked.mode === "hub"}
          <Button size="sm" variant="primary" disabled={!!busy} onclick={createInvite}><UserPlus size={13} /> Buat kode gabung</Button>
        {:else}
          <Button size="sm" variant="secondary" disabled={!!busy} onclick={() => run("retry", () => brainApi.retry(projectId), "Sinkronisasi dijalankan")}><RefreshCw size={13} /> Sinkronkan sekarang</Button>
          {#if linked.state === "restore_required"}
            <Button size="sm" variant="primary" disabled={!!busy} onclick={() => run("recover", () => brainApi.recover(projectId), "Pemulihan selesai")}>Pulihkan dari hub</Button>
          {/if}
        {/if}
        <Button size="sm" variant="danger" disabled={!!busy || linked.conflicts > 0} onclick={() => (confirmDisconnect = true)}><Unplug size={13} /> Putuskan</Button>
      </div>

      {#if invitation}
        <div class="mt-3 space-y-2 rounded-md border border-accent/40 bg-accent/5 p-3">
          <p class="text-sm text-fg">Tempel kode ini di tab Sinkronisasi proyek yang sama pada runtime lain. Berlaku 10 menit, sekali pakai.</p>
          {#if !invitation.endpoint}
            <p class="text-xs text-warning">Alamat hub tidak diketahui (instance ini tidak memakai https). Replika perlu mengisi alamat https runtime ini secara manual.</p>
          {/if}
          <div class="flex items-center gap-2">
            <code class="min-w-0 flex-1 truncate rounded bg-field px-2 py-1.5 font-mono text-[12px] text-fg-muted" title={invitation.code}>{invitation.code}</code>
            <Button size="sm" variant="secondary" onclick={copyInvite}>{#if copied}<Check size={13} /> Disalin{:else}<Copy size={13} /> Salin{/if}</Button>
          </div>
          <p class="text-xs text-fg-faint">Kedaluwarsa {new Date(invitation.expires).toLocaleTimeString("id-ID")}</p>
        </div>
      {/if}
    </div>

    {#if conflicts.length}
      <div class="space-y-3">
        <p class="text-sm font-medium text-fg">Konflik</p>
        {#each conflicts as conflict (conflict.item)}
          {@const kind = conflict.item.split(":")[0] as BrainKind}
          <div class="rounded-lg border border-danger/30 p-3">
            <p class="text-xs text-fg-subtle">{brainKindLabel[kind] ?? kind} diubah di dua tempat. Pilih versi yang dipakai.</p>
            {#if conflict.base}<p class="mt-1 text-xs text-fg-faint">Versi awal: {brainValueText(conflict.base.value).slice(0, 160)}</p>{/if}
            <div class="mt-2 grid gap-2 sm:grid-cols-2">
              {#each conflict.tips as tip, i (tip.revision)}
                <div class="flex flex-col rounded-md border border-line p-2.5">
                  <p class="text-xs text-fg-subtle">{tip.author} · {timeAgo(tip.at)}</p>
                  <p class="mt-1 flex-1 whitespace-pre-wrap break-words text-sm text-fg-muted">{brainValueText(tip.value).slice(0, 600)}</p>
                  <Button size="sm" variant="secondary" class="mt-2 self-end" disabled={!!busy} onclick={() => resolve(conflict, i)}>Pakai versi ini</Button>
                </div>
              {/each}
            </div>
          </div>
        {/each}
      </div>
    {/if}

    {#if linked.mode === "hub"}
      <div>
        <p class="mb-2 text-sm font-medium text-fg">Replika</p>
        {#if !peers.length}
          <EmptyState icon={Network} title="Belum ada replika" description="Buat kode gabung, lalu tempel di runtime lain." />
        {:else}
          <ul class="divide-y divide-line rounded-lg border border-line">
            {#each peers as peer (peer.replica)}
              <li class="flex items-center gap-3 px-3 py-2">
                <span class="min-w-0 flex-1 truncate font-mono text-[12px] text-fg-muted">{peer.replica}</span>
                {#if peer.revoked}<Badge tone="neutral">Dicabut</Badge>{:else}
                  <IconButton size="sm" label="Cabut akses replika" onclick={() => (revokeTarget = peer.replica)}><ShieldOff size={14} /></IconButton>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    {/if}
  {/if}
</div>

<ConfirmDialog open={confirmDisconnect} title="Putuskan sinkronisasi?"
  description={linked?.mode === "hub"
    ? "Proyek ini berhenti menjadi hub; replika tidak bisa sinkron lagi. Data di runtime ini tetap ada."
    : "Runtime ini berhenti sinkron dengan hub. Perubahan yang belum terkirim tetap disimpan di sini."}
  confirmLabel="Putuskan" destructive
  onconfirm={() => { confirmDisconnect = false; void run("disconnect", () => brainApi.disconnect(projectId, true), "Sinkronisasi diputuskan"); }}
  oncancel={() => (confirmDisconnect = false)} />
<ConfirmDialog open={revokeTarget !== null} title="Cabut akses replika?"
  description="Replika ini tidak bisa sinkron lagi dengan hub. Datanya di runtime itu tidak dihapus."
  confirmLabel="Cabut" destructive
  onconfirm={() => { const r = revokeTarget!; revokeTarget = null; void run("revoke", () => brainApi.revoke(projectId, r), "Akses dicabut"); }}
  oncancel={() => (revokeTarget = null)} />
