<script lang="ts">
  import PathPicker from '$lib/components/workspace/PathPicker.svelte';
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from "svelte";
  import {
    Activity, ArrowLeft, Bot, Brain, CheckCircle2, Circle, CircleDot, ClipboardList, FileText, FolderGit2, History,
    Pin, PinOff, Plus, RefreshCw, Save, Sparkles, Terminal, Trash2,
  } from "@lucide/svelte";
  import {
    Badge, Button, ConfirmDialog, EmptyState, IconButton, Input, ListSkeleton, Modal, Panel, SearchInput, SegmentedControl,
  } from "$lib/components/ui";
  import { onServerConnection, onServerEvents } from "$lib/api/events";
  import { errorMessage, projectsApi, skillsApi } from "$lib/api";
  import { router } from "$lib/stores/router.svelte";
  import { toast } from "$lib/stores/toast.svelte";
  import type { Project, ProjectDetail, ProjectSkill, ProjectTodoStatus } from "$lib/types";
  import AgentAvatar from "../features/projects/AgentAvatar.svelte";
  import { timeAgo } from "../features/projects/agents";

  import BrainPanel from "../features/projects/BrainPanel.svelte";
  import { instanceRegistry } from "$lib/stores/instances.svelte";

  type Tab = "brain" | "summary" | "handoffs" | "todos" | "skills" | "activity";
  const SELECTED_KEY = "toolsmith-console-project";

  let projects = $state<Project[]>([]);
  let loading = $state(true);
  let error = $state("");
  let search = $state("");
  let selectedId = $state<string | null>(null);
  let detail = $state<ProjectDetail | null>(null);
  let detailLoading = $state(false);
  let detailError = $state("");
  let tab = $state<Tab>("summary");

  let summaryDraft = $state("");
  let savingSummary = $state(false);
  let agentsMdConfirm = $state(false);
  let noteDraft = $state("");
  let noteOpen = $state(false);
  let noteSaving = $state(false);
  let todoDraft = $state("");
  let addOpen = $state(false);
  let addForm = $state({ root: "~", name: "" });
  let addNew = $state(true);
  let picking = $state(false);
  let adding = $state(false);
  let addError = $state("");
  let deleteTarget = $state<Project | null>(null);
  let deleteNoteId = $state<string | null>(null);
  let docOpen = $state<string | null>(null);
  let projectSkills = $state<ProjectSkill[] | null>(null);

  async function loadSkills(id: string) {
    try {
      const list = await skillsApi.forProject(id);
      if (selectedId === id) projectSkills = list;
    } catch (reason) {
      toast.error("Gagal memuat skill proyek", errorMessage(reason, ""));
    }
  }

  async function setSkill(name: string, choice: string) {
    if (!detail) return;
    const enabled = choice === "on" ? true : choice === "off" ? false : null;
    try {
      const updated = await skillsApi.setForProject(detail.project.id, name, enabled);
      projectSkills = (projectSkills ?? []).map((s) => (s.name === name ? updated : s));
    } catch (reason) {
      toast.error("Gagal mengubah skill", errorMessage(reason, ""));
    }
  }
  $effect(() => {
    if (tab === "skills" && selectedId) void loadSkills(selectedId);
  });

  const filtered = $derived.by(() => {
    const q = search.trim().toLowerCase();
    return q ? projects.filter((p) => `${p.name} ${p.root} ${p.lastAgent ?? ""}`.toLowerCase().includes(q)) : projects;
  });
  const summaryDirty = $derived(Boolean(detail && summaryDraft !== detail.project.summary));
  const openTodos = $derived(detail ? detail.todos.filter((t) => t.status !== "completed").length : 0);
  // Finished todos pile up; the list opens on what is still open, in progress first.
  let todoFilter = $state<"open" | "completed" | "all">("open");
  const doneTodos = $derived(detail ? detail.todos.length - openTodos : 0);
  const shownTodos = $derived.by(() => {
    const list = detail?.todos ?? [];
    if (todoFilter === "completed") return list.filter((todo) => todo.status === "completed");
    if (todoFilter === "all") return list;
    return list.filter((todo) => todo.status !== "completed").sort((a, b) => Number(b.status === "in_progress") - Number(a.status === "in_progress"));
  });

  let listVersion = 0;
  let detailVersion = 0;

  async function loadList() {
    const version = ++listVersion;
    error = "";
    try {
      const next = await projectsApi.list();
      if (version !== listVersion) return;
      projects = next;
      if (selectedId && !projects.some((p) => p.id === selectedId)) select(null);
    } catch (reason) {
      if (version === listVersion) error = errorMessage(reason, "Gagal memuat proyek");
    } finally {
      if (version === listVersion) loading = false;
    }
  }

  async function loadDetail(id: string, keepDraft = false) {
    const version = ++detailVersion;
    detailLoading = !detail || detail.project.id !== id;
    detailError = "";
    try {
      const next = await projectsApi.get(id);
      if (version !== detailVersion || selectedId !== id) return;
      if (!keepDraft || !detail || detail.project.id !== id || !summaryDirty) summaryDraft = next.project.summary;
      detail = next;
    } catch (reason) {
      if (version === detailVersion) {
        const message = errorMessage(reason, "Gagal memuat proyek");
        detailError = message === "not_found"
          ? "Endpoint detail proyek belum tersedia di backend runtime. Perbarui backend lalu coba lagi."
          : message;
        toast.error("Gagal memuat proyek", detailError);
      }
    } finally {
      if (version === detailVersion) detailLoading = false;
    }
  }

  function select(id: string | null) {
    detailVersion++;
    detailLoading = false;
    selectedId = id;
    detail = null;
    detailError = "";
    projectSkills = null;
    try { id ? localStorage.setItem(SELECTED_KEY, id) : localStorage.removeItem(SELECTED_KEY); } catch {}
    if (id) void loadDetail(id);
  }

  onMount(() => {
    try { selectedId = localStorage.getItem(SELECTED_KEY); } catch {}
    void loadList().then(() => { if (selectedId) void loadDetail(selectedId); });
    // Agents write while you watch: the runtime announces each change, and the
    // page refreshes quietly then, once per burst, instead of on a timer.
    let queued: ReturnType<typeof setTimeout> | undefined;
    let detailChanged = false;
    const refreshSoon = (event?: MessageEvent) => {
      let project: string | undefined;
      try { project = event ? (JSON.parse(event.data) as { project?: string }).project : undefined; } catch { /* refresh everything */ }
      if (!project || project === selectedId) detailChanged = true;
      if (queued) return;
      queued = setTimeout(() => {
        queued = undefined;
        void loadList();
        if (detailChanged && selectedId) void loadDetail(selectedId, true);
        detailChanged = false;
      }, 300);
    };
    const unsubscribeEvents = onServerEvents(["project.updated", "brain.updated"], refreshSoon);
    let wasConnected = false;
    const unsubscribeConnection = onServerConnection((connected) => {
      // Back after a dropped connection: changes may have been missed.
      if (connected && wasConnected) refreshSoon();
      if (connected) wasConnected = true;
    });
    const onInstanceChange = () => { loading = true; projects = []; search = ""; deleteTarget = null; deleteNoteId = null; agentsMdConfirm = false; addOpen = false; noteOpen = false; noteDraft = ""; todoDraft = ""; select(null); void loadList(); };
    window.addEventListener("toolsmith-console:instance-change", onInstanceChange);
    return () => { if (queued) clearTimeout(queued); unsubscribeEvents(); unsubscribeConnection(); window.removeEventListener("toolsmith-console:instance-change", onInstanceChange); };
  });

  async function saveSummary() {
    if (!detail) return;
    savingSummary = true;
    try {
      await projectsApi.update(detail.project.id, { summary: summaryDraft });
      toast.success("Ringkasan disimpan", "Agent berikutnya akan membacanya lewat project_context.");
      await loadDetail(detail.project.id);
      void loadList();
    } catch (reason) {
      toast.error("Gagal menyimpan ringkasan", errorMessage(reason, ""));
    } finally {
      savingSummary = false;
    }
  }

  async function saveToAgentsMd() {
    agentsMdConfirm = false;
    if (!detail) return;
    try {
      if (summaryDirty) await projectsApi.update(detail.project.id, { summary: summaryDraft });
      const out = await projectsApi.saveToAgentsMd(detail.project.id);
      toast.success(out.created ? "AGENTS.md dibuat" : "AGENTS.md diperbarui", out.file);
      await loadDetail(detail.project.id);
    } catch (reason) {
      toast.error("Gagal menulis AGENTS.md", errorMessage(reason, ""));
    }
  }

  async function addNote() {
    if (!detail || !noteDraft.trim() || noteSaving) return;
    noteSaving = true;
    try {
      await projectsApi.addNote(detail.project.id, { summary: noteDraft.trim() });
      noteOpen = false;
      noteDraft = "";
      await loadDetail(detail.project.id, true);
    } catch (reason) {
      toast.error("Gagal menambah catatan", errorMessage(reason, ""));
    } finally {
      noteSaving = false;
    }
  }

  async function togglePin(noteId: string, pinned: boolean) {
    if (!detail) return;
    try {
      await projectsApi.updateNote(detail.project.id, noteId, { pinned: !pinned });
      await loadDetail(detail.project.id, true);
    } catch (reason) {
      toast.error("Gagal mengubah catatan", errorMessage(reason, ""));
    }
  }

  async function removeNote() {
    const noteId = deleteNoteId;
    deleteNoteId = null;
    if (!detail || !noteId) return;
    try {
      await projectsApi.removeNote(detail.project.id, noteId);
      await loadDetail(detail.project.id, true);
    } catch (reason) {
      toast.error("Gagal menghapus catatan", errorMessage(reason, ""));
    }
  }

  async function addTodo() {
    if (!detail || !todoDraft.trim()) return;
    try {
      await projectsApi.addTodo(detail.project.id, todoDraft.trim());
      todoDraft = "";
      await loadDetail(detail.project.id, true);
      void loadList();
    } catch (reason) {
      toast.error("Gagal menambah todo", errorMessage(reason, ""));
    }
  }

  const nextStatus: Record<ProjectTodoStatus, ProjectTodoStatus> = { pending: "in_progress", in_progress: "completed", completed: "pending" };
  const statusLabel: Record<ProjectTodoStatus, string> = { pending: "Belum", in_progress: "Dikerjakan", completed: "Selesai" };

  async function cycleTodo(todoId: string, status: ProjectTodoStatus) {
    if (!detail) return;
    try {
      await projectsApi.updateTodo(detail.project.id, todoId, { status: nextStatus[status] });
      await loadDetail(detail.project.id, true);
      void loadList();
    } catch (reason) {
      toast.error("Gagal mengubah todo", errorMessage(reason, ""));
    }
  }

  async function removeTodo(todoId: string) {
    if (!detail) return;
    try {
      await projectsApi.removeTodo(detail.project.id, todoId);
      await loadDetail(detail.project.id, true);
      void loadList();
    } catch (reason) {
      toast.error("Gagal menghapus todo", errorMessage(reason, ""));
    }
  }

  async function createProject(event: SubmitEvent) {
    event.preventDefault();
    adding = true;
    addError = "";
    try {
      const project = await projectsApi.create(addForm.root, addForm.name.trim() || undefined, addNew);
      addOpen = false;
      addForm = { root: "~", name: "" };
      await loadList();
      select(project.id);
    } catch (reason) {
      addError = errorMessage(reason, "Gagal menambah proyek");
    } finally {
      adding = false;
    }
  }

  async function removeProject() {
    const target = deleteTarget;
    deleteTarget = null;
    if (!target) return;
    try {
      await projectsApi.remove(target.id);
      if (selectedId === target.id) select(null);
      toast.success("Proyek dihapus dari Toolsmith", "File di folder proyek tidak disentuh.");
      await loadList();
    } catch (reason) {
      toast.error("Gagal menghapus proyek", errorMessage(reason, ""));
    }
  }

  const actionIcon = (action: string) => (action === "bash" || action === "sudo_exec" || action === "eval" ? Terminal : action === "skill_load" ? Sparkles : action.startsWith("project_") ? Bot : FileText);
  const actionLabel: Record<string, string> = {
    write: "menulis", edit: "mengedit", ast_edit: "mengedit (AST)", bash: "menjalankan", sudo_exec: "menjalankan (sudo)", eval: "menjalankan kode",
    project_context: "membaca konteks", project_summary: "memperbarui ringkasan", skill_load: "memuat skill",
  };
  const tabs = $derived([
    { value: "summary" as Tab, label: "Ringkasan", icon: FileText },
    { value: "brain" as Tab, label: "Brain", icon: Brain },
    { value: "handoffs" as Tab, label: `Serah terima${detail ? " (" + detail.notes.length + ")" : ""}`, icon: History },
    { value: "todos" as Tab, label: `Todo${detail ? " (" + openTodos + ")" : ""}`, icon: ClipboardList },
    { value: "skills" as Tab, label: "Skill", icon: Sparkles },
    { value: "activity" as Tab, label: "Aktivitas", icon: Activity },
  ]);
</script>

<div class="grid h-full min-h-0 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
  <!-- Project list -->
  <div class={["min-h-0 min-w-0", selectedId && "hidden lg:block"]}>
    <Panel class="h-full" title={t('Proyek')} description={t('Konteks yang dibagikan ke semua agent di server ini.')}>
      {#snippet actions()}
        <IconButton label={t('Muat ulang')} onclick={() => { loading = true; void loadList(); }}><RefreshCw size={15} /></IconButton>
        <Button size="sm" variant="primary" onclick={() => { addError = ""; addOpen = true; }}><Plus size={13} /> {t('Tambah')}</Button>
      {/snippet}
      {#if error}<p class="border-b border-line bg-danger/5 px-4 py-2 text-sm text-danger" role="alert">{t(error)}</p>{/if}
      {#if loading && !projects.length}
        <ListSkeleton rows={3} label={t('Memuat proyek')} />
      {:else if !projects.length}
        <EmptyState icon={FolderGit2} title={t('Belum ada proyek')} description={t('Proyek terdaftar otomatis saat agent memanggil project_context, atau tambahkan foldernya di sini.')} />
      {:else}
        {#if projects.length > 6}
          <div class="border-b border-line px-3 py-2"><SearchInput bind:value={search} placeholder={t('Cari proyek…')} label={t('Cari proyek')} /></div>
        {/if}
        <ul class="divide-y divide-line">
          {#each filtered as project (project.id)}
            <li>
              <button type="button" onclick={() => select(project.id)}
                class={["flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover/60", selectedId === project.id && "bg-surface-hover"]}>
                <span class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-hover text-fg-subtle"><FolderGit2 size={15} /></span>
                <span class="min-w-0 flex-1">
                  <span class="flex items-center gap-2"><span class="truncate text-sm font-medium text-fg">{project.name}</span>
                    {#if project.openTodos}<Badge tone="accent">{t('{v0} todo', { v0: project.openTodos })}</Badge>{/if}</span>
                  <span class="block truncate font-mono text-[11px] text-fg-faint" title={project.root}>{project.root}</span>
                  {#if project.lastAgent}
                    <span class="mt-1 flex items-center gap-1.5 text-xs text-fg-subtle"><AgentAvatar name={project.lastAgent} size={16} /> {project.lastAgent} · {timeAgo(project.lastActiveAt)}</span>
                  {/if}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </Panel>
  </div>

  <!-- Project detail -->
  <div class={["min-h-0 min-w-0", !selectedId && "hidden lg:block"]}>
    {#if !selectedId}
      <div class="h-full rounded-xl border border-line bg-surface-raised">
        <EmptyState icon={Bot} title={t('Pilih proyek')} description={t('Lihat dan perbaiki ringkasan, catatan serah terima, todo, dan aktivitas yang dibagikan antar agent.')} />
      </div>
    {:else if detailLoading}
      <div class="h-full rounded-xl border border-line bg-surface-raised"><ListSkeleton rows={4} label={t('Memuat detail proyek')} /></div>
    {:else if detailError || !detail}
      <div class="flex h-full flex-col items-center justify-center gap-3 rounded-xl border border-line bg-surface-raised p-6 text-center">
        <p class="max-w-lg text-sm text-danger" role="alert">{detailError || t('Detail proyek tidak tersedia.')}</p>
        <Button size="sm" variant="secondary" onclick={() => selectedId && void loadDetail(selectedId)} disabled={!selectedId}>
          <RefreshCw size={13} /> {t('Coba lagi')}
        </Button>
      </div>
    {:else}
      {@const project = detail.project}
      <Panel class="h-full" title={project.name} description={project.root}>
        {#snippet leading()}
          <IconButton label={t('Kembali ke daftar')} class="lg:hidden" onclick={() => select(null)}><ArrowLeft size={15} /></IconButton>
        {/snippet}
        {#snippet actions()}
          {#if tab === "summary"}
            {#if summaryDirty}<span class="hidden text-xs text-warning sm:inline">{t('Belum disimpan')}</span>{/if}
            <Button size="sm" variant="primary" onclick={saveSummary} disabled={!summaryDirty || savingSummary}><Save size={13} /> {savingSummary ? t("Menyimpan…") : t("Simpan")}</Button>
            <IconButton label={t('Simpan juga ke AGENTS.md')} onclick={() => (agentsMdConfirm = true)} disabled={!summaryDraft.trim()}><FileText size={15} /></IconButton>
          {/if}
          <IconButton label={t('Hapus proyek dari Toolsmith')} onclick={() => (deleteTarget = project)}><Trash2 size={15} /></IconButton>
        {/snippet}
        <div class="flex h-full min-h-0 flex-col">
        <div class="shrink-0 overflow-x-auto border-b border-line px-4 py-2.5">
          <SegmentedControl options={tabs} bind:value={tab} label={t('Bagian proyek')} class="whitespace-nowrap" />
        </div>
        <div class="min-h-0 flex-1">

        {#if tab === "brain" && instanceRegistry.active}
          {#key instanceRegistry.active.id + project.id}
            <BrainPanel {project} instance={instanceRegistry.active} changed={() => {
              if (selectedId === project.id) void loadDetail(project.id, true);
            }} />
          {/key}
        {:else if tab === "summary"}
          <div class="flex h-full flex-col gap-3 p-3 sm:p-4">
            <div class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-subtle">
              <span>{t('Disimpan di Toolsmith; agent membacanya lewat')} <code class="font-mono">project_context</code>.</span>
              {#if project.summaryUpdatedBy}<span class="flex items-center gap-1.5"><AgentAvatar name={project.summaryUpdatedBy} size={16} /> {project.summaryUpdatedBy} · {timeAgo(project.summaryUpdatedAt)}</span>{/if}
            </div>
            <textarea bind:value={summaryDraft} spellcheck="false" aria-label={t('Ringkasan proyek')}
              placeholder={t('Tujuan proyek, stack, struktur repo, konvensi, perintah build/test, keputusan penting, status terkini…')}
              class="min-h-[200px] w-full flex-1 resize-none rounded-lg border border-line-field bg-field px-3 py-2.5 font-mono text-[13px] leading-6 text-fg outline-none placeholder:text-fg-faint focus:border-accent/60"></textarea>
            {#if detail.repoDocs.length}
              <div class="max-h-[40%] shrink-0 space-y-2 overflow-auto">
                <p class="text-xs font-medium text-fg-muted">{t('Dari repo (hanya dibaca, juga dikirim ke agent)')}</p>
                {#each detail.repoDocs as doc (doc.file)}
                  <div class="overflow-hidden rounded-lg border border-line">
                    <button type="button" class="flex w-full items-center gap-2 bg-surface-hover/50 px-3 py-2 text-left text-sm" onclick={() => (docOpen = docOpen === doc.file ? null : doc.file)} aria-expanded={docOpen === doc.file}>
                      <FileText size={14} class="text-fg-subtle" /> <span class="font-mono">{doc.file}</span>
                      {#if doc.truncated}<Badge tone="neutral">{t('dipotong')}</Badge>{/if}
                      <span class="ml-auto text-xs text-fg-faint">{docOpen === doc.file ? t("Sembunyikan") : t("Lihat")}</span>
                    </button>
                    {#if docOpen === doc.file}<pre class="max-h-80 overflow-auto whitespace-pre-wrap px-3 py-2 font-mono text-[12px] leading-5 text-fg-muted">{doc.content}</pre>{/if}
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        {:else if tab === "handoffs"}
          <div class="flex h-full flex-col">
            <div class="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-2.5 sm:px-4">
              <p class="text-sm text-fg-subtle">{t('Catatan untuk agent berikutnya')}</p>
              <Button size="sm" variant="primary" onclick={() => (noteOpen = true)}><Plus size={13} /> {t('Tambah catatan')}</Button>
            </div>
            <div class="min-h-0 flex-1 overflow-auto p-3 sm:p-4">
            {#if !detail.notes.length}
              <EmptyState icon={History} title={t('Belum ada catatan serah terima')} description={t('Agent menulisnya lewat project_handoff sebelum berhenti. Kalau lupa, Toolsmith membuat catatan otomatis dari aktivitas sesinya.')} />
            {:else}
              <ol class="space-y-3">
                {#each detail.notes as note (note.id)}
                  <li class={["rounded-lg border bg-surface p-3", note.pinned ? "border-accent/40" : "border-line"]}>
                    <div class="flex flex-wrap items-center gap-2">
                      <AgentAvatar name={note.agent} size={22} />
                      <span class="text-sm font-medium text-fg">{note.agent}</span>
                      {#if note.kind === "auto"}<Badge tone="neutral">{t('Otomatis')}</Badge>{/if}
                      {#if note.pinned}<Badge tone="accent">{t('Disematkan')}</Badge>{/if}
                      <span class="text-xs text-fg-faint" title={new Date(note.createdAt).toLocaleString(t("id-ID"))}>{timeAgo(note.createdAt)}</span>
                      <span class="ml-auto flex items-center gap-0.5">
                        <IconButton size="sm" label={note.pinned ? t("Lepas sematan") : t("Sematkan")} onclick={() => togglePin(note.id, note.pinned)}>{#if note.pinned}<PinOff size={14} />{:else}<Pin size={14} />{/if}</IconButton>
                        <IconButton size="sm" label={t('Hapus catatan')} onclick={() => (deleteNoteId = note.id)}><Trash2 size={14} /></IconButton>
                      </span>
                    </div>
                    <p class="mt-2 whitespace-pre-wrap text-sm leading-6 text-fg-muted">{note.summary}</p>
                    {#if note.done.length}
                      <p class="mt-2 text-xs font-medium text-fg-subtle">{t('Selesai')}</p>
                      <ul class="mt-1 space-y-0.5 text-sm text-fg-muted">{#each note.done as item, i (i)}<li class="flex gap-2"><CheckCircle2 size={14} class="mt-1 shrink-0 text-success" /><span class="break-words font-[inherit]">{item}</span></li>{/each}</ul>
                    {/if}
                    {#if note.next.length}
                      <p class="mt-2 text-xs font-medium text-fg-subtle">{t('Berikutnya')}</p>
                      <ul class="mt-1 space-y-0.5 text-sm text-fg-muted">{#each note.next as item, i (i)}<li class="flex gap-2"><Circle size={14} class="mt-1 shrink-0 text-warning" /><span class="break-words">{item}</span></li>{/each}</ul>
                    {/if}
                    {#if note.files.length}
                      <div class="mt-2 flex flex-wrap gap-1">{#each note.files.slice(0, 30) as file (file)}<span class="rounded bg-surface-active px-1.5 py-0.5 font-mono text-[11px] text-fg-muted">{file}</span>{/each}
                        {#if note.files.length > 30}<span class="text-xs text-fg-faint">{t('+{v0} lagi', { v0: note.files.length - 30 })}</span>{/if}</div>
                    {/if}
                  </li>
                {/each}
              </ol>
            {/if}
            </div>
          </div>
        {:else if tab === "todos"}
          <div class="flex h-full flex-col">
            <form class="flex shrink-0 gap-2 border-b border-line p-3 sm:p-4" onsubmit={(e) => { e.preventDefault(); void addTodo(); }}>
              <Input bind:value={todoDraft} placeholder={t('Tambah todo untuk proyek ini…')} aria-label={t('Todo baru')} class="flex-1" />
              <Button type="submit" size="sm" variant="primary" disabled={!todoDraft.trim()}><Plus size={13} /> {t('Tambah')}</Button>
            </form>
            {#if detail.todos.length}
              <div class="flex shrink-0 items-center border-b border-line px-3 py-2 sm:px-4">
                <SegmentedControl label={t('Filter status todo')} options={[{ value: "open" as const, label: t('Belum selesai ({v0})', { v0: openTodos }) }, { value: "completed" as const, label: t('Selesai ({v0})', { v0: doneTodos }) }, { value: "all" as const, label: t('Semua ({v0})', { v0: detail.todos.length }) }]} value={todoFilter} onchange={(value) => (todoFilter = value)} />
              </div>
            {/if}
            <div class="min-h-0 flex-1 overflow-auto p-3 sm:p-4">
            {#if !detail.todos.length}
              <EmptyState icon={ClipboardList} title={t('Belum ada todo')} description={t('Todo proyek dibagikan ke semua agent lewat project_todo.')} />
            {:else if !shownTodos.length}
              <p class="px-1 py-6 text-center text-sm text-fg-subtle">{todoFilter === "open" ? t('Semua todo sudah selesai.') : t('Belum ada todo yang selesai.')}</p>
            {:else}
              <ul class="divide-y divide-line rounded-lg border border-line">
                {#each shownTodos as todo (todo.id)}
                  <li class="flex items-center gap-3 px-3 py-2.5">
                    <button type="button" class="flex items-center gap-2 text-xs" title={t("Ubah status: ") + statusLabel[todo.status]} aria-label={t("Status ") + todo.title + ": " + statusLabel[todo.status]} onclick={() => cycleTodo(todo.id, todo.status)}>
                      {#if todo.status === "completed"}<CheckCircle2 size={18} class="text-success" />{:else if todo.status === "in_progress"}<CircleDot size={18} class="text-warning" />{:else}<Circle size={18} class="text-fg-faint" />{/if}
                    </button>
                    <span class={["min-w-0 flex-1 text-sm", todo.status === "completed" ? "text-fg-faint line-through" : "text-fg"]}>{t(todo.title)}</span>
                    {#if todo.updatedBy}<span class="hidden items-center gap-1 text-xs text-fg-faint sm:flex"><AgentAvatar name={todo.updatedBy} size={16} /> {timeAgo(todo.updatedAt)}</span>{/if}
                    <IconButton size="sm" label={t("Hapus ") + todo.title} onclick={() => removeTodo(todo.id)}><Trash2 size={14} /></IconButton>
                  </li>
                {/each}
              </ul>
            {/if}
            </div>
          </div>
        {:else if tab === "skills"}
          <div class="h-full space-y-3 overflow-auto p-3 sm:p-4">
            <p class="text-xs text-fg-subtle">{t('Skill aktif muncul di')} <code class="font-mono">project_context</code> {t('dan')} <code class="font-mono">skill_list</code> {t('untuk proyek ini. "Ikuti bawaan" memakai pengaturan di halaman Skill.')}</p>
            {#if projectSkills === null}
              <ListSkeleton rows={3} label={t('Memuat skill proyek')} />
            {:else if !projectSkills.length}
              <EmptyState icon={Sparkles} title={t('Belum ada skill')} description={t('Tambahkan skill di halaman Skill, lalu atur skill mana yang aktif untuk proyek ini.')}>
                <Button size="sm" variant="secondary" onclick={() => router.navigate("skills")}><Sparkles size={13} /> {t('Buka halaman Skill')}</Button>
              </EmptyState>
            {:else}
              <ul class="divide-y divide-line rounded-lg border border-line">
                {#each projectSkills as skill (skill.name)}
                  <li class="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                    <span class={["h-2 w-2 shrink-0 rounded-full", skill.enabled ? "bg-success" : "bg-fg-faint"]} title={skill.enabled ? t("Aktif") : t("Nonaktif")}></span>
                    <span class="min-w-0 flex-1">
                      <span class="flex flex-wrap items-center gap-1.5"><span class="font-mono text-sm text-fg">{skill.name}</span>{#if skill.hasScripts}<Badge tone="warning">{t('Skrip')}</Badge>{/if}</span>
                      <span class="line-clamp-1 text-xs text-fg-subtle">{t(skill.description)}</span>
                    </span>
                    <div class="overflow-x-auto">
                      <SegmentedControl class="whitespace-nowrap" label={t("Skill ") + skill.name + t(" untuk proyek ini")}
                        value={skill.override === null ? "default" : skill.override ? "on" : "off"}
                        onchange={(value) => setSkill(skill.name, value)}
                        options={[
                          { value: "default", label: "Bawaan (" + (skill.enabledByDefault ? "aktif" : "nonaktif") + ")" },
                          { value: "on", label: "Aktif" },
                          { value: "off", label: "Nonaktif" },
                        ]} />
                    </div>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        {:else}
          <div class="h-full overflow-auto p-3 sm:p-4">
            {#if !detail.activity.length}
              <EmptyState icon={Activity} title={t('Belum ada aktivitas')} description={t('Perubahan file dan perintah yang dijalankan agent di folder proyek muncul di sini.')} />
            {:else}
              <ul class="divide-y divide-line rounded-lg border border-line">
                {#each detail.activity as item (item.id)}
                  {@const Icon = actionIcon(item.action)}
                  <li class="flex items-start gap-3 px-3 py-2">
                    <AgentAvatar name={item.agent} size={20} class="mt-0.5" />
                    <div class="min-w-0 flex-1 text-sm">
                      <span class="text-fg">{item.agent}</span>
                      <span class="text-fg-subtle"> {actionLabel[item.action] ?? item.action}</span>
                      {#if item.detail}<div class="mt-0.5 flex items-center gap-1.5 font-mono text-[12px] text-fg-muted"><Icon size={12} class="shrink-0 text-fg-faint" /><span class="truncate" title={item.detail}>{item.detail}</span></div>{/if}
                    </div>
                    <span class="shrink-0 text-xs text-fg-faint" title={new Date(item.createdAt).toLocaleString(t("id-ID"))}>{timeAgo(item.createdAt)}</span>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        {/if}
        </div>
        </div>
      </Panel>
    {/if}
  </div>
</div>

<Modal open={addOpen && !picking} title={t('Tambah proyek')} description={t('Daftarkan folder di server Toolsmith sebagai proyek.')} onclose={() => (addOpen = false)} width="max-w-lg">
  <form class="space-y-3 p-4" onsubmit={createProject}>
    <div class="flex gap-2">
      <Button size="sm" variant={addNew ? 'primary' : 'secondary'} onclick={() => (addNew = true)}>{t('Folder baru')}</Button>
      <Button size="sm" variant={addNew ? 'secondary' : 'primary'} onclick={() => (addNew = false)}>{t('Folder yang sudah ada')}</Button>
    </div>
    <div class="space-y-1.5 text-sm"><span class="font-medium text-fg">{addNew ? t('Lokasi') : t('Folder')}</span>
      <div class="flex items-center gap-2">
        <span class="min-w-0 flex-1 truncate font-mono text-xs text-fg-muted">{addForm.root}</span>
        <Button variant="secondary" size="sm" onclick={() => (picking = true)}>{t('Pilih folder')}</Button>
      </div>
    </div>
    <label class="block space-y-1.5 text-sm"><span class="font-medium text-fg">{t('Nama')}{#if !addNew} <span class="font-normal text-fg-faint">{t('(opsional)')}</span>{/if}</span>
      <Input bind:value={addForm.name} placeholder={addNew ? 'toolsmith-mcp' : t('Nama folder dipakai kalau kosong')} /></label>
    {#if addError}<p class="text-sm text-danger" role="alert">{t(addError)}</p>{/if}
    <div class="flex justify-end gap-2 pt-1">
      <Button variant="secondary" size="sm" onclick={() => (addOpen = false)}>{t('Batal')}</Button>
      <Button type="submit" variant="primary" size="sm" disabled={(addNew && !addForm.name.trim()) || adding}>{adding ? t("Menambah…") : t("Tambah")}</Button>
    </div>
  </form>
</Modal>

<PathPicker open={picking} mode="directory" title={t('Pilih folder')} confirmLabel={t('Pilih')}
  onselect={(path) => { addForm.root = path.startsWith('/') ? path : path === '.' ? '~' : '~/' + path; picking = false; }}
  oncancel={() => (picking = false)} />

<ConfirmDialog open={agentsMdConfirm} title={t('Simpan ringkasan ke AGENTS.md?')}
  description={t('Ringkasan ditulis ke AGENTS.md di folder proyek, di antara penanda Toolsmith. Bagian lain file itu tidak diubah. Perubahan ini akan ikut terlihat di git.')}
  confirmLabel={t('Simpan ke AGENTS.md')} onconfirm={saveToAgentsMd} oncancel={() => (agentsMdConfirm = false)} />
<ConfirmDialog open={deleteTarget !== null} title={t('Hapus proyek dari Toolsmith?')}
  description={t('Ringkasan, catatan serah terima, todo, dan aktivitas proyek ini dihapus dari Toolsmith. File di folder proyek tidak disentuh.')}
  confirmLabel={t('Hapus')} destructive onconfirm={removeProject} oncancel={() => (deleteTarget = null)} />
<Modal open={noteOpen} title={t('Tambah catatan serah terima')} description={detail?.project.name ?? ''} width="max-w-lg" autofocus onclose={() => { if (!noteSaving) noteOpen = false; }}>
  <form id="handoff-note-form" class="p-4" onsubmit={(e) => { e.preventDefault(); void addNote(); }}>
    <textarea bind:value={noteDraft} rows="6" aria-label={t('Catatan baru')} placeholder={t('Tulis catatan untuk agent berikutnya…')} disabled={noteSaving}
      onkeydown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void addNote(); } }}
      class="block min-h-[120px] w-full resize-y rounded-lg border border-line-field bg-field px-3 py-2 text-sm leading-6 text-fg outline-none placeholder:text-fg-faint focus:border-accent/60"></textarea>
    <p class="mt-2 text-xs text-fg-subtle">{t('Catatan ini muncul di project_context untuk semua agent di proyek ini.')}</p>
  </form>
  {#snippet footer()}
    <Button size="sm" disabled={noteSaving} onclick={() => (noteOpen = false)}>{t('Batal')}</Button>
    <Button type="submit" form="handoff-note-form" size="sm" variant="primary" disabled={noteSaving || !noteDraft.trim()}>{noteSaving ? t('Menyimpan…') : t('Simpan')}</Button>
  {/snippet}
</Modal>
<ConfirmDialog open={deleteNoteId !== null} title={t('Hapus catatan?')} description={t('Catatan serah terima ini dihapus untuk semua agent.')}
  confirmLabel={t('Hapus')} destructive onconfirm={removeNote} oncancel={() => (deleteNoteId = null)} />
