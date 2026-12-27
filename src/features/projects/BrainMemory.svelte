<script lang="ts">
  /** Decisions and knowledge of a project (project_memory), with edit, delete and history. */
  import { BookOpen, History, Lightbulb, Pencil, Plus, Scale, Trash2 } from "@lucide/svelte";
  import { Badge, Button, ConfirmDialog, EmptyState, IconButton, ListSkeleton, Modal, SearchInput, SegmentedControl } from "$lib/components/ui";
  import { errorMessage } from "$lib/api";
  import { brainApi, brainUnsupported, brainValueText, type BrainEvent, type BrainMemory, type MemoryKind } from "$lib/api/brain";
  import { toast } from "$lib/stores/toast.svelte";
  import AgentAvatar from "./AgentAvatar.svelte";
  import { timeAgo } from "./agents";

  let { projectId }: { projectId: string } = $props();

  type Filter = "all" | MemoryKind;
  let items = $state<BrainMemory[] | null>(null);
  let query = $state("");
  let filter = $state<Filter>("all");
  let draftKind = $state<MemoryKind>("decision");
  let draft = $state("");
  let saving = $state(false);
  let editing = $state<{ id: string; text: string } | null>(null);
  let deleteTarget = $state<BrainMemory | null>(null);
  let historyFor = $state<BrainMemory | null>(null);
  let historyEvents = $state<BrainEvent[] | null>(null);
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let unsupported = $state(false);

  async function load(id = projectId) {
    try {
      const list = await brainApi.memory(id, query.trim());
      if (id === projectId) items = list;
    } catch (reason) {
      items = items ?? [];
      if (brainUnsupported(reason)) { unsupported = true; return; }
      toast.error("Gagal memuat memori proyek", errorMessage(reason, ""));
    }
  }

  // Reload only when another project is opened (the parent re-renders with the same id).
  let shownId = "";
  $effect(() => {
    const id = projectId;
    if (id === shownId) return;
    shownId = id;
    items = null;
    void load(id);
  });
  // Search on the runtime, a moment after typing stops.
  let lastQuery = "";
  $effect(() => {
    const q = query.trim();
    if (q === lastQuery) return;
    lastQuery = q;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => void load(), 250);
  });

  const shown = $derived((items ?? []).filter((m) => filter === "all" || m.kind === filter));
  const counts = $derived({
    decision: (items ?? []).filter((m) => m.kind === "decision").length,
    knowledge: (items ?? []).filter((m) => m.kind === "knowledge").length,
  });

  async function add() {
    const text = draft.trim();
    if (!text) return;
    saving = true;
    try {
      await brainApi.saveMemory(projectId, { kind: draftKind, text });
      draft = "";
      await load();
    } catch (reason) {
      toast.error("Gagal menyimpan", errorMessage(reason, ""));
    } finally {
      saving = false;
    }
  }

  async function saveEdit(item: BrainMemory) {
    if (!editing || !editing.text.trim()) return;
    try {
      await brainApi.saveMemory(projectId, { kind: item.kind, id: item.id, revision: item.revision, text: editing.text.trim() });
      editing = null;
      await load();
    } catch (reason) {
      toast.error("Gagal menyimpan perubahan", errorMessage(reason, ""));
    }
  }

  async function remove() {
    const item = deleteTarget;
    deleteTarget = null;
    if (!item) return;
    try {
      await brainApi.saveMemory(projectId, { kind: item.kind, id: item.id, revision: item.revision, text: null });
      await load();
    } catch (reason) {
      toast.error("Gagal menghapus", errorMessage(reason, ""));
    }
  }

  async function openHistory(item: BrainMemory) {
    historyFor = item;
    historyEvents = null;
    try {
      historyEvents = (await brainApi.history(projectId, item.kind, item.id)).reverse();
    } catch (reason) {
      historyEvents = [];
      toast.error("Gagal memuat riwayat", errorMessage(reason, ""));
    }
  }

  const kindIcon = (kind: MemoryKind) => (kind === "decision" ? Scale : Lightbulb);
</script>

<div class="flex h-full flex-col">
  <form class="flex shrink-0 flex-col gap-2 border-b border-line p-3 sm:p-4" onsubmit={(e) => { e.preventDefault(); void add(); }}>
    <div class="flex flex-wrap items-center gap-2">
      <SegmentedControl label="Jenis memori baru" bind:value={draftKind} options={[
        { value: "decision", label: "Keputusan", icon: Scale },
        { value: "knowledge", label: "Pengetahuan", icon: Lightbulb },
      ]} />
      <span class="text-xs text-fg-subtle">Agent membaca dan menulisnya lewat <code class="font-mono">project_memory</code>.</span>
    </div>
    <div class="flex flex-col gap-2 sm:flex-row">
      <textarea bind:value={draft} rows="2" aria-label="Isi memori baru"
        placeholder={draftKind === "decision" ? "Contoh: Pakai Bun, bukan npm, untuk semua skrip." : "Contoh: Runtime dev berjalan di port 48766."}
        class="min-h-[40px] flex-1 resize-y rounded-lg border border-line-field bg-field px-3 py-2 text-sm text-fg outline-none placeholder:text-fg-faint focus:border-accent/60"></textarea>
      <Button type="submit" size="sm" variant="primary" disabled={!draft.trim() || saving}><Plus size={13} /> {saving ? "Menyimpan…" : "Tambah"}</Button>
    </div>
  </form>

  <div class="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2 sm:px-4">
    <div class="min-w-[180px] flex-1"><SearchInput bind:value={query} placeholder="Cari memori…" label="Cari memori" /></div>
    <SegmentedControl label="Saring jenis" bind:value={filter} options={[
      { value: "all", label: `Semua (${counts.decision + counts.knowledge})` },
      { value: "decision", label: `Keputusan (${counts.decision})` },
      { value: "knowledge", label: `Pengetahuan (${counts.knowledge})` },
    ]} class="whitespace-nowrap" />
  </div>

  <div class="min-h-0 flex-1 overflow-auto p-3 sm:p-4">
    {#if unsupported}
      <EmptyState icon={BookOpen} title="Runtime belum mendukung" description="Memori proyek butuh Toolsmith MCP 0.10 atau lebih baru. Perbarui runtime dengan toolsmith update --nightly." />
    {:else if items === null}
      <ListSkeleton rows={3} label="Memuat memori" />
    {:else if !shown.length}
      <EmptyState icon={BookOpen} title={query ? "Tidak ada yang cocok" : "Belum ada memori"}
        description="Simpan keputusan dan pengetahuan proyek supaya setiap agent memakainya. Teks yang mirip rahasia otomatis disamarkan." />
    {:else}
      <ul class="space-y-2.5">
        {#each shown as item (item.id)}
          {@const Icon = kindIcon(item.kind)}
          <li class="rounded-lg border border-line bg-surface p-3">
            <div class="flex flex-wrap items-center gap-2">
              <Badge tone={item.kind === "decision" ? "accent" : "info"}><Icon size={11} class="mr-1 inline" />{item.kind === "decision" ? "Keputusan" : "Pengetahuan"}</Badge>
              <span class="flex items-center gap-1.5 text-xs text-fg-subtle"><AgentAvatar name={item.author} size={16} /> {item.author}</span>
              <span class="text-xs text-fg-faint" title={new Date(item.updated).toLocaleString("id-ID")}>{timeAgo(item.updated)}</span>
              <span class="ml-auto flex items-center gap-0.5">
                <IconButton size="sm" label="Riwayat" onclick={() => openHistory(item)}><History size={14} /></IconButton>
                <IconButton size="sm" label="Ubah" onclick={() => (editing = { id: item.id, text: item.content })}><Pencil size={14} /></IconButton>
                <IconButton size="sm" label="Hapus" onclick={() => (deleteTarget = item)}><Trash2 size={14} /></IconButton>
              </span>
            </div>
            {#if editing?.id === item.id}
              <textarea bind:value={editing.text} rows="3" aria-label="Ubah memori"
                class="mt-2 w-full resize-y rounded-lg border border-line-field bg-field px-3 py-2 text-sm text-fg outline-none focus:border-accent/60"></textarea>
              <div class="mt-2 flex justify-end gap-2">
                <Button size="sm" variant="secondary" onclick={() => (editing = null)}>Batal</Button>
                <Button size="sm" variant="primary" disabled={!editing.text.trim()} onclick={() => saveEdit(item)}>Simpan</Button>
              </div>
            {:else}
              <p class="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-fg-muted">{item.content}</p>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>

<ConfirmDialog open={deleteTarget !== null} title="Hapus memori?"
  description="Memori ini dihapus untuk semua agent. Revisinya tetap ada di riwayat proyek."
  confirmLabel="Hapus" destructive onconfirm={remove} oncancel={() => (deleteTarget = null)} />

<Modal open={historyFor !== null} title="Riwayat memori" description={historyFor ? historyFor.content.slice(0, 120) : ""} onclose={() => (historyFor = null)} width="max-w-2xl">
  <div class="max-h-[60vh] overflow-auto p-4">
    {#if historyEvents === null}
      <ListSkeleton rows={3} label="Memuat riwayat" />
    {:else if !historyEvents.length}
      <p class="text-sm text-fg-subtle">Belum ada riwayat.</p>
    {:else}
      <ol class="space-y-3">
        {#each historyEvents as event (event.revision)}
          <li class="rounded-lg border border-line p-3">
            <div class="flex flex-wrap items-center gap-2 text-xs text-fg-subtle">
              <AgentAvatar name={event.author} size={16} /> {event.author}
              <span title={new Date(event.at).toLocaleString("id-ID")}>{timeAgo(event.at)}</span>
              {#if !event.value}<Badge tone="danger">Dihapus</Badge>{/if}
              <span class="ml-auto font-mono text-[11px] text-fg-faint">{event.revision.slice(0, 8)}</span>
            </div>
            {#if event.value}<p class="mt-1.5 whitespace-pre-wrap break-words text-sm text-fg-muted">{brainValueText(event.value)}</p>{/if}
          </li>
        {/each}
      </ol>
    {/if}
  </div>
</Modal>
