<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount, untrack } from "svelte";
  import { Database, RefreshCw, Link2 } from "@lucide/svelte";
  import { Button, Badge, IconButton, Modal, Skeleton } from "$lib/components/ui";
  import {
    brainApi,
    listProjects,
    labels,
    states,
    type Conflict,
    type Status,
    type Peer,
    type Pending,
    type Value,
    type Kind,
  } from "$lib/api/brain";
  import { errorMessage } from "$lib/api";
  import { onServerConnection, onServerEvent } from "$lib/api/events";
  import { instanceRegistry } from "$lib/stores/instances.svelte";
  import type { Instance } from "$lib/api/instances";
  import type { Project } from "$lib/types";
  import BrainConnect from "./BrainConnect.svelte";
  import BrainMemory from "./BrainMemory.svelte";
  import BrainConflicts from "./BrainConflicts.svelte";

  let { project, instance, changed }: { project: Project; instance: Instance; changed: () => void } = $props();
  const api = untrack(() => brainApi(instance.id, project.id));
  let status = $state<Status>();
  let legacy = $state(false);
  let failure = $state("");
  let conflicts = $state<Conflict[]>([]);
  let peers = $state<Peer[]>([]);
  let pending = $state<Pending[]>([]);
  let review = $state<{ notes: string[]; activity: { path: string }[] }>();
  let version = $state(0);
  let busy = $state(false);
  let action = $state<"connect" | "recover" | "disconnect" | "revoke">();
  let target = $state("");
  let actionError = $state("");
  let connections = $state<Record<string, string>>({});
  let discovering = $state(false);
  let requestId = 0;
  let disposed = false;
  const hub = $derived(
    instanceRegistry.items.find((i) => i.baseUrl.replace(/\/$/, "") === status?.endpoint?.replace(/\/$/, "")),
  );
  const otherInstances = $derived(instanceRegistry.items.some((i) => i.id !== instance.id));

  // Older runtimes provide only a replica ID. Resolve names on demand from
  // registered instances, and stop as soon as we find their matching project.
  async function findConnections() {
    if (!status?.brain || discovering) return;
    const brain = status.brain;
    const instances =
      status.mode === "replica" ? (hub ? [hub] : []) : instanceRegistry.items.filter((i) => i.id !== instance.id);
    discovering = true;
    const found: Record<string, string> = {};
    try {
      for (const server of instances) {
        if (disposed || status?.brain !== brain) return;
        try {
          const { projects } = await listProjects(server.id);
          for (const candidate of projects) {
            if (disposed || status?.brain !== brain) return;
            const remote = await brainApi(server.id, candidate.id).status();
            if (remote.brain === brain && remote.replica) {
              found[remote.replica] = server.name + " · " + candidate.name;
              if (remote.mode === "hub") found.hub = found[remote.replica];
              break;
            }
          }
        } catch {
          // Offline and legacy instances can still be identified by their IDs.
        }
      }
      if (!disposed && status?.brain === brain) connections = found;
    } finally {
      discovering = false;
    }
  }

  async function refresh() {
    const id = ++requestId;
    try {
      const next = await api.status();
      if (disposed || id !== requestId) return;
      legacy = next.protocol !== 1;
      if (legacy) return;
      const [conflictList, peerList, queue, reviewItems] = await Promise.all([
        next.conflicts ? api.conflicts() : [],
        next.mode === "hub" ? api.peers() : [],
        next.pending ? api.pending() : [],
        review && status?.brain === next.brain ? review : api.review(),
      ]);
      if (disposed || id !== requestId) return;
      if (status?.brain !== next.brain) connections = {};
      status = next;
      conflicts = conflictList;
      peers = peerList;
      pending = queue;
      review = reviewItems;
      version++;
      failure = "";
    } catch (e) {
      if (disposed || id !== requestId) return;
      legacy = !status && e instanceof Error && "status" in e && [404, 405, 501].includes(Number(e.status));
      failure = errorMessage(e, "Gagal memuat Brain.");
    }
  }

  onMount(() => {
    void refresh();
    // The runtime announces every Brain change and sync state change on its
    // event stream; refresh then, instead of asking every few seconds.
    let queued = false;
    const onChange = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as { project?: string };
        if (data.project && data.project !== project.id) return;
      } catch { /* refresh anyway */ }
      if (queued) return;
      queued = true;
      // Changes come in bursts (a sync applies a page of them): one refresh each burst.
      setTimeout(() => {
        queued = false;
        if (!disposed && !busy && !legacy && !action) void refresh();
      }, 250);
    };
    const unsubscribe = onServerEvent("brain.updated", onChange);
    let wasConnected = false;
    const unsubscribeConnection = onServerConnection((connected) => {
      // Back after a dropped connection: events may have been missed.
      if (connected && wasConnected && !disposed) void refresh();
      if (connected) wasConnected = true;
    });
    return () => {
      disposed = true;
      unsubscribe();
      unsubscribeConnection();
    };
  });

  function updated() {
    if (disposed) return;
    action = undefined;
    void refresh();
    changed();
  }
  function ask(next: typeof action, id = "") {
    actionError = "";
    action = next;
    target = id;
  }
  async function perform() {
    busy = true;
    actionError = "";
    try {
      if (action === "disconnect") await api.disconnect();
      else if (action === "revoke") await api.revoke(target);
      else if (action === "recover") await api.recover();
      else await api.retry();
      updated();
    } catch (e) {
      actionError = errorMessage(e, "Permintaan gagal.");
    } finally {
      busy = false;
    }
  }
  async function resolve(conflict: Conflict, value: Value | null) {
    await api.resolve(conflict, value);
    updated();
  }
</script>

<div class="h-full min-w-0 space-y-4 overflow-y-auto p-3 text-sm text-fg [overflow-wrap:anywhere] sm:p-4">
  {#if legacy}
    <h3 class="font-semibold">{t('Brain belum tersedia')}</h3>
    <p class="text-fg-muted">
      {t('Perbarui Toolsmith MCP di {v0} ke versi yang mendukung Brain v1. Tab proyek lainnya tetap bisa digunakan.', { v0: instance.name })}
    </p>
    <Button size="sm" onclick={refresh}>{t('Periksa lagi')}</Button>
  {:else}
    {#if failure}<div role="alert" class="flex flex-wrap items-center gap-2 text-danger">
        {failure}<Button size="sm" onclick={refresh}>{t('Muat ulang')}</Button>
      </div>{/if}
    {#if status}
      <section class="space-y-3 rounded-xl border border-line p-3">
        <div class="flex flex-wrap items-center gap-2">
          <Database size={16} />
          <h3 class="font-semibold">
            {{ local: t("Lokal"), hub: t("Hub"), replica: t("Replika") }[status.mode]} · {instance.name}
          </h3>
          {#if status.state}<Badge tone={status.state === "ready" ? "success" : "warning"}>
              {states[status.state] ?? status.state}
            </Badge>{/if}
          <IconButton label={t('Perbarui Brain')} class="ml-auto" onclick={refresh}><RefreshCw size={14} /></IconButton>
        </div>
        {#if status.mode === "local"}
          <p class="text-fg-muted">
            {t('Memori proyek tersimpan di instance ini. Hubungkan ke instance lain untuk berbagi dengan proyek di sana.')}
          </p>
          <div class="flex flex-wrap gap-2">
            <Button size="sm" disabled={!otherInstances} onclick={() => ask("connect")}>
              <Link2 size={14} />{t('Hubungkan ke instance lain')}
            </Button>
          </div>
          {#if !otherInstances}<p class="text-xs text-fg-subtle">
              {t('Daftarkan instance kedua di console untuk menghubungkan proyek.')}
            </p>{/if}
        {:else}
          {#if status.endpoint}<p>{t('Hub · {v0}', { v0: connections.hub ?? hub?.name ?? status.endpoint })}</p>{/if}
          <p class="text-fg-muted">{status.categories?.map((k) => labels[k]).join(" · ")}</p>
          {#if status.mode === "replica" && status.pullOnly}<Badge>{t('Hanya menerima dari hub')}</Badge>{/if}
          <div class="flex flex-wrap gap-x-5 gap-y-1 text-fg-muted">
            {#if status.mode === "replica"}
              <span>
                {t('Sinkron terakhir · {v0}', { v0: status.synced ? new Date(status.synced).toLocaleString(t("id-ID")) : t("Belum pernah") })}
              </span>
              <span>{t('{v0} tertunda', { v0: status.pending })}</span>
            {:else}<span>{t('{v0} replika aktif', { v0: peers.filter((p) => !p.revoked).length })}</span>{/if}
            <span class:text-warning={status.conflicts > 0}>{t('{v0} konflik', { v0: status.conflicts })}</span>
          </div>
          <details
            ontoggle={(e) => {
              if (e.currentTarget.open) void findConnections();
            }}
          >
            <summary class="cursor-pointer font-medium">{t('Koneksi dan antrean')}</summary>
            <div class="mt-3 space-y-2 text-xs text-fg-muted">
              {#if discovering}<div class="space-y-2" role="status" aria-busy="true" aria-label={t('Mencari proyek pasangan')}><Skeleton class="h-2.5 w-2/3" /><Skeleton class="h-2.5 w-1/2" /><span class="sr-only">{t('Mencari proyek pasangan…')}</span></div>{/if}
              <p>{t('Brain · {v0}', { v0: status.brain })}</p>
              <p>{t('ID lokal · {v0}', { v0: status.replica })}</p>
              {#each peers as peer}
                <div class="flex flex-wrap items-center gap-2 border-t border-line pt-2">
                  <span>{connections[peer.replica] ?? t("Replika")} · {peer.replica}</span>
                  {#if peer.revoked}<Badge>{t('Dicabut')}</Badge>{:else}<Button
                      size="sm"
                      variant="danger"
                      onclick={() => ask("revoke", peer.replica)}
                    >
                      {t('Cabut akses')}
                    </Button>{/if}
                </div>
              {:else}{#if status.mode === "hub"}<p>{t('Belum ada instance lain yang terhubung.')}</p>{/if}{/each}
              {#each pending as entry}
                <p>
                  {t('{v0} · {v1} · revisi {v2}', { v0: labels[entry.item.split(":")[0] as Kind], v1: entry.item.split(":")[1], v2: entry.revision.slice(
                    0,
                    8,
                  ) })}
                </p>
              {/each}
            </div>
          </details>
          <div class="flex flex-wrap gap-2">
            {#if status.mode === "hub" && otherInstances}<Button size="sm" disabled={busy} onclick={() => ask("connect")}>
                <Link2 size={14} />{t('Hubungkan ke instance lain')}
              </Button>{/if}
            {#if status.state === "restore_required"}<Button size="sm" onclick={() => ask("recover")}>
                {t('Pulihkan sinkronisasi')}
              </Button>
            {:else if status.mode === "replica"}<Button size="sm" disabled={busy} onclick={perform}>
                {busy ? t("Menghubungi…") : t("Coba sinkronkan")}
              </Button>{/if}
            {#if status.state !== "disconnecting"}<Button
                size="sm"
                variant="danger"
                disabled={busy || !!status.conflicts}
                onclick={() => ask("disconnect")}
              >
                {t('Putuskan tautan')}
              </Button>{/if}
          </div>
          {#if status.conflicts}<p class="text-xs text-warning">{t('Selesaikan konflik sebelum memutuskan tautan.')}</p>{/if}
        {/if}
        {#if actionError && !action}<p role="alert" class="text-danger">{t(actionError)}</p>{/if}
      </section>
      {#if review && (review.notes.length || review.activity.length)}
        <details>
          <summary class="cursor-pointer text-warning">{t('Periksa referensi di luar proyek')}</summary>
          {#each review.notes as id}<p>{t('Catatan · {v0}', { v0: id })}</p>{/each}
          {#each review.activity as a}<p>{a.path}</p>{/each}
        </details>
      {/if}
      {#if conflicts.length}
        <section>
          <h3 class="font-semibold text-warning">{t('Konflik')}</h3>
          <BrainConflicts items={conflicts} {resolve} />
        </section>
      {/if}
      <BrainMemory {api} {version} changed={updated} />
    {:else if !failure}
      <div class="space-y-3" role="status" aria-busy="true" aria-label={t('Memuat Brain')}>
        <div class="flex items-center gap-2"><Skeleton class="h-4 w-4 rounded" /><Skeleton class="h-3.5 w-40" /><Skeleton class="h-5 w-14 rounded-full" /><Skeleton class="ml-auto h-7 w-7 rounded-md" /></div>
        <Skeleton class="h-3 w-3/4" />
        <Skeleton class="h-3 w-1/2" />
        <Skeleton class="h-8 w-52 rounded-lg" />
        <span class="sr-only">{t('Memuat Brain…')}</span>
      </div>
    {/if}
  {/if}
</div>
{#if action === "connect" && status}
  <BrainConnect {instance} {project} {status} close={() => (action = undefined)} connected={updated} />
{:else if action && action !== "connect"}
  <Modal
    open
    title={{ disconnect: t("Putuskan tautan?"), revoke: t("Cabut akses replika?"), recover: t("Pulihkan sinkronisasi?") }[
      action
    ]}
    width="max-w-md"
    onclose={() => {
      if (!busy) ask(undefined);
    }}
  >
    <div class="space-y-2 p-4 text-sm text-fg-muted [overflow-wrap:anywhere]">
      {#if action === "revoke"}<p>
          {t('{v0} ({v1}) akan kehilangan akses ke hub. Salinan lokal tetap tersimpan.', { v0: connections[target] ?? t("Replika"), v1: target })}
        </p>
      {:else if action === "recover"}<p>
          {t('Riwayat lama akan diarsipkan. Brain akan membaca ulang perubahan dari hub dan mempertahankan pekerjaan lokal untuk ditinjau.')}
        </p>
      {:else}
        <p>
          {t('{v0} di {v1} akan kembali ke mode lokal. {v2}', { v0: project.name, v1: instance.name, v2: status?.mode === "hub"
            ? t("Semua replika akan kehilangan akses.")
            : t("Salinan lokal tetap tersimpan.") })}
        </p>
        {#if status?.pending}<p class="text-warning">
            {t('{v0} perubahan tertunda hanya disimpan secara lokal.', { v0: status.pending })}
          </p>{/if}
      {/if}
      {#if actionError}<p role="alert" class="text-danger">{t(actionError)}</p>{/if}
    </div>
    {#snippet footer()}
      <Button size="sm" disabled={busy} onclick={() => ask(undefined)}>{t('Batal')}</Button>
      <Button size="sm" disabled={busy} variant={action === "recover" ? "primary" : "danger"} onclick={perform}>
        {action === "recover" ? t("Pulihkan") : action === "revoke" ? t("Cabut") : t("Putuskan")}
      </Button>
    {/snippet}
  </Modal>
{/if}
