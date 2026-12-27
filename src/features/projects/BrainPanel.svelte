<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { Database, RefreshCw, Link2, Server } from "@lucide/svelte";
  import { Button, Badge, IconButton, Modal } from "$lib/components/ui";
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
  import { instanceRegistry } from "$lib/stores/instances.svelte";
  import type { Instance } from "$lib/api/instances";
  import type { Project } from "$lib/types";
  import BrainPair from "./BrainPair.svelte";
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
  let action = $state<"hub" | "join" | "recover" | "disconnect" | "revoke">();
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
    const timer = setInterval(() => {
      if (!busy && !document.hidden && !legacy && !action) void refresh();
    }, 8000);
    return () => {
      disposed = true;
      clearInterval(timer);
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
    <h3 class="font-semibold">Brain belum tersedia</h3>
    <p class="text-fg-muted">
      Perbarui Toolsmith MCP di {instance.name} ke versi yang mendukung Brain v1. Tab proyek lainnya tetap bisa digunakan.
    </p>
    <Button size="sm" onclick={refresh}>Periksa lagi</Button>
  {:else}
    {#if failure}<div role="alert" class="flex flex-wrap items-center gap-2 text-danger">
        {failure}<Button size="sm" onclick={refresh}>Muat ulang</Button>
      </div>{/if}
    {#if status}
      <section class="space-y-3 rounded-xl border border-line p-3">
        <div class="flex flex-wrap items-center gap-2">
          <Database size={16} />
          <h3 class="font-semibold">
            {{ local: "Lokal", hub: "Hub", replica: "Replika" }[status.mode]} · {instance.name}
          </h3>
          {#if status.state}<Badge tone={status.state === "ready" ? "success" : "warning"}>
              {states[status.state] ?? status.state}
            </Badge>{/if}
          <IconButton label="Perbarui Brain" class="ml-auto" onclick={refresh}><RefreshCw size={14} /></IconButton>
        </div>
        {#if status.mode === "local"}
          <p class="text-fg-muted">
            Memori proyek tersimpan di instance ini. Buat hub untuk berbagi dengan server lain.
          </p>
          <div class="flex flex-wrap gap-2">
            <Button size="sm" onclick={() => ask("hub")}><Server size={14} />Jadikan hub</Button>
            <Button size="sm" disabled={!otherInstances} onclick={() => ask("join")}>
              <Link2 size={14} />Hubungkan ke hub
            </Button>
          </div>
          {#if !otherInstances}<p class="text-xs text-fg-subtle">
              Daftarkan instance kedua untuk terhubung ke hub.
            </p>{/if}
        {:else}
          {#if status.endpoint}<p>Hub · {connections.hub ?? hub?.name ?? status.endpoint}</p>{/if}
          <p class="text-fg-muted">{status.categories?.map((k) => labels[k]).join(" · ")}</p>
          <div class="flex flex-wrap gap-x-5 gap-y-1 text-fg-muted">
            {#if status.mode === "replica"}
              <span>
                Sinkron terakhir · {status.synced ? new Date(status.synced).toLocaleString("id-ID") : "Belum pernah"}
              </span>
              <span>{status.pending} tertunda</span>
            {:else}<span>{peers.filter((p) => !p.revoked).length} replika aktif</span>{/if}
            <span class:text-warning={status.conflicts > 0}>{status.conflicts} konflik</span>
          </div>
          <details
            ontoggle={(e) => {
              if (e.currentTarget.open) void findConnections();
            }}
          >
            <summary class="cursor-pointer font-medium">Koneksi dan antrean</summary>
            <div class="mt-3 space-y-2 text-xs text-fg-muted">
              {#if discovering}<p>Mencari proyek pasangan…</p>{/if}
              <p>Brain · {status.brain}</p>
              <p>ID lokal · {status.replica}</p>
              {#each peers as peer}
                <div class="flex flex-wrap items-center gap-2 border-t border-line pt-2">
                  <span>{connections[peer.replica] ?? "Replika"} · {peer.replica}</span>
                  {#if peer.revoked}<Badge>Dicabut</Badge>{:else}<Button
                      size="sm"
                      variant="danger"
                      onclick={() => ask("revoke", peer.replica)}
                    >
                      Cabut akses
                    </Button>{/if}
                </div>
              {:else}{#if status.mode === "hub"}<p>
                    Di instance lain, buka Brain pada proyek tujuan lalu pilih Hubungkan ke hub.
                  </p>{/if}{/each}
              {#each pending as entry}
                <p>
                  {labels[entry.item.split(":")[0] as Kind]} · {entry.item.split(":")[1]} · revisi {entry.revision.slice(
                    0,
                    8,
                  )}
                </p>
              {/each}
            </div>
          </details>
          <div class="flex flex-wrap gap-2">
            {#if status.state === "restore_required"}<Button size="sm" onclick={() => ask("recover")}>
                Pulihkan sinkronisasi
              </Button>
            {:else if status.mode === "replica"}<Button size="sm" disabled={busy} onclick={perform}>
                {busy ? "Menghubungi…" : "Coba sinkronkan"}
              </Button>{/if}
            {#if status.state !== "disconnecting"}<Button
                size="sm"
                variant="danger"
                disabled={busy || !!status.conflicts}
                onclick={() => ask("disconnect")}
              >
                Putuskan tautan
              </Button>{/if}
          </div>
          {#if status.conflicts}<p class="text-xs text-warning">Selesaikan konflik sebelum memutuskan tautan.</p>{/if}
        {/if}
        {#if actionError && !action}<p role="alert" class="text-danger">{actionError}</p>{/if}
      </section>
      {#if review && (review.notes.length || review.activity.length)}
        <details>
          <summary class="cursor-pointer text-warning">Periksa referensi di luar proyek</summary>
          {#each review.notes as id}<p>Catatan · {id}</p>{/each}
          {#each review.activity as a}<p>{a.path}</p>{/each}
        </details>
      {/if}
      {#if conflicts.length}
        <section>
          <h3 class="font-semibold text-warning">Konflik</h3>
          <BrainConflicts items={conflicts} {resolve} />
        </section>
      {/if}
      <BrainMemory {api} {version} changed={updated} />
    {:else if !failure}<p>Memuat Brain…</p>{/if}
  {/if}
</div>
{#if action === "hub" || action === "join"}
  <BrainPair
    {api}
    {instance}
    {project}
    joining={action === "join"}
    close={() => (action = undefined)}
    paired={updated}
  />
{:else if action}
  <Modal
    open
    title={{ disconnect: "Putuskan tautan?", revoke: "Cabut akses replika?", recover: "Pulihkan sinkronisasi?" }[
      action
    ]}
    width="max-w-md"
    onclose={() => {
      if (!busy) ask(undefined);
    }}
  >
    <div class="space-y-2 p-4 text-sm text-fg-muted [overflow-wrap:anywhere]">
      {#if action === "revoke"}<p>
          {connections[target] ?? "Replika"} ({target}) akan kehilangan akses ke hub. Salinan lokal tetap tersimpan.
        </p>
      {:else if action === "recover"}<p>
          Riwayat lama akan diarsipkan. Brain akan membaca ulang perubahan dari hub dan mempertahankan pekerjaan lokal
          untuk ditinjau.
        </p>
      {:else}
        <p>
          {project.name} di {instance.name} akan kembali ke mode lokal. {status?.mode === "hub"
            ? "Semua replika akan kehilangan akses."
            : "Salinan lokal tetap tersimpan."}
        </p>
        {#if status?.pending}<p class="text-warning">
            {status.pending} perubahan tertunda hanya disimpan secara lokal.
          </p>{/if}
      {/if}
      {#if actionError}<p role="alert" class="text-danger">{actionError}</p>{/if}
    </div>
    {#snippet footer()}
      <Button size="sm" disabled={busy} onclick={() => ask(undefined)}>Batal</Button>
      <Button size="sm" disabled={busy} variant={action === "recover" ? "primary" : "danger"} onclick={perform}>
        {action === "recover" ? "Pulihkan" : action === "revoke" ? "Cabut" : "Putuskan"}
      </Button>
    {/snippet}
  </Modal>
{/if}
