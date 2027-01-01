<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from "svelte";
  import { ArrowLeft, FileCode2, FileText, FolderSearch, PackagePlus, Plus, RefreshCw, Save, Sparkles, Trash2, Upload } from "@lucide/svelte";
  import {
    Badge, Button, ConfirmDialog, EmptyState, IconButton, Input, ListSkeleton, Modal, Panel, SearchInput, SegmentedControl, Switch,
  } from "$lib/components/ui";
  import { errorMessage, skillsApi } from "$lib/api";
  import { request } from "$lib/api/http";
  import { toast } from "$lib/stores/toast.svelte";
  import type { DiscoveredSkill, Skill, SkillDetail, SkillFileContent } from "$lib/types";

  let skills = $state<Skill[]>([]);
  let loading = $state(true);
  let error = $state("");
  let detailLoading = $state(false);
  let detailError = $state("");
  let listRequestId = 0;
  let detailRequestId = 0;
  let search = $state("");
  let selected = $state<string | null>(null);
  let detail = $state<SkillDetail | null>(null);
  let draft = $state("");
  let saving = $state(false);
  let fileView = $state<SkillFileContent | null>(null);
  let deleteTarget = $state<string | null>(null);

  type ImportTab = "discover" | "upload" | "create";
  let importOpen = $state(false);
  let importTab = $state<ImportTab>("discover");
  let discovered = $state<DiscoveredSkill[]>([]);
  let discovering = $state(false);
  let picked = $state<Set<string>>(new Set());
  let extraRoot = $state("");
  let overwrite = $state(false);
  let importing = $state(false);
  let importError = $state("");
  let uploadFile = $state<File | null>(null);
  let createForm = $state({ name: "", description: "", body: "" });

  const filtered = $derived.by(() => {
    const q = search.trim().toLowerCase();
    return q ? skills.filter((s) => `${s.name} ${s.description}`.toLowerCase().includes(q)) : skills;
  });
  const dirty = $derived(Boolean(detail && draft !== detail.content));

  // Abort the actual fetch, not just the UI wait: a timed-out request must release
  // its browser connection slot when other tabs keep long-lived SSE connections open.
  const SKILLS_REQUEST_TIMEOUT_MS = 4_000;

  async function timedRequest<T>(url: string, timeoutMessage: string): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SKILLS_REQUEST_TIMEOUT_MS);
    try {
      return await request<T>(url, { signal: controller.signal });
    } catch (reason) {
      if (controller.signal.aborted) throw new Error(timeoutMessage);
      throw reason;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function load() {
    const requestId = ++listRequestId;
    error = "";
    loading = true;
    try {
      const result = await timedRequest<{ skills: Skill[] }>("/api/skills", "Waktu tunggu memuat daftar skill habis. Periksa koneksi instance lalu coba lagi.");
      if (requestId !== listRequestId) return;
      skills = result.skills ?? [];
      if (selected && !skills.some((s) => s.name === selected)) { selected = null; detail = null; }
    } catch (reason) {
      if (requestId === listRequestId) error = errorMessage(reason, "Gagal memuat skill");
    } finally {
      if (requestId === listRequestId) loading = false;
    }
  }

  async function open(name: string) {
    const requestId = ++detailRequestId;
    selected = name;
    detail = null;
    detailError = "";
    detailLoading = true;
    fileView = null;
    try {
      detail = await timedRequest<SkillDetail>("/api/skills/" + encodeURIComponent(name), "Waktu tunggu memuat detail skill habis. Coba lagi.");
      if (requestId === detailRequestId) draft = detail.content;
    } catch (reason) {
      if (requestId === detailRequestId) detailError = errorMessage(reason, "Gagal memuat skill");
    } finally {
      if (requestId === detailRequestId) detailLoading = false;
    }
  }

  onMount(() => {
    void load();
    const onInstanceChange = () => { listRequestId++; detailRequestId++; loading = true; skills = []; selected = null; detail = null; detailError = ""; void load(); };
    window.addEventListener("toolsmith-console:instance-change", onInstanceChange);
    return () => window.removeEventListener("toolsmith-console:instance-change", onInstanceChange);
  });

  async function save() {
    if (!detail) return;
    saving = true;
    try {
      detail = await skillsApi.update(detail.name, { content: draft });
      draft = detail.content;
      toast.success("SKILL.md disimpan", detail.name);
      void load();
    } catch (reason) {
      toast.error("Gagal menyimpan SKILL.md", errorMessage(reason, ""));
    } finally {
      saving = false;
    }
  }

  async function toggleDefault(enabled: boolean) {
    if (!detail) return;
    try {
      detail = await skillsApi.update(detail.name, { enabledByDefault: enabled });
      void load();
    } catch (reason) {
      toast.error("Gagal mengubah skill", errorMessage(reason, ""));
    }
  }

  async function showFile(path: string) {
    if (!detail) return;
    if (path === "SKILL.md") { fileView = null; return; }
    try {
      fileView = await skillsApi.file(detail.name, path);
    } catch (reason) {
      toast.error("Gagal membuka file", errorMessage(reason, ""));
    }
  }

  async function remove() {
    const name = deleteTarget;
    deleteTarget = null;
    if (!name) return;
    try {
      await skillsApi.remove(name);
      if (selected === name) { selected = null; detail = null; }
      toast.success("Skill dihapus", name);
      await load();
    } catch (reason) {
      toast.error("Gagal menghapus skill", errorMessage(reason, ""));
    }
  }

  // ---- import ----
  async function scan() {
    discovering = true;
    importError = "";
    try {
      discovered = await skillsApi.discover(extraRoot.trim() ? [extraRoot.trim()] : []);
    } catch (reason) {
      importError = errorMessage(reason, "Gagal mencari skill");
    } finally {
      discovering = false;
    }
  }

  function openImport() {
    importOpen = true;
    importError = "";
    picked = new Set();
    uploadFile = null;
    createForm = { name: "", description: "", body: "" };
    if (!discovered.length) void scan();
  }

  function togglePick(path: string) {
    const next = new Set(picked);
    if (next.has(path)) next.delete(path); else next.add(path);
    picked = next;
  }

  async function readBase64(file: File): Promise<string> {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }

  async function runImport() {
    importing = true;
    importError = "";
    try {
      if (importTab === "discover") {
        const results = await skillsApi.importFolders([...picked], overwrite);
        const ok = results.filter((r) => r.ok);
        const failed = results.filter((r) => !r.ok);
        if (ok.length) toast.success(`${ok.length} skill diimpor`, ok.map((r) => r.skill).join(", "));
        if (failed.length) importError = failed.map((r) => `${r.path}: ${r.error}`).join("\n");
        else importOpen = false;
        void scan();
      } else if (importTab === "upload") {
        if (!uploadFile) throw new Error("Pilih file .zip atau .skill.");
        if (uploadFile.size > 20 * 1024 * 1024) throw new Error("File terlalu besar (maks 20 MB).");
        const skill = await skillsApi.upload(uploadFile.name, await readBase64(uploadFile), overwrite);
        toast.success("Skill diunggah", skill.name);
        importOpen = false;
        void open(skill.name);
      } else {
        const skill = await skillsApi.create(createForm);
        toast.success("Skill dibuat", skill.name);
        importOpen = false;
        void open(skill.name);
      }
      await load();
    } catch (reason) {
      importError = errorMessage(reason, "Gagal menambah skill");
    } finally {
      importing = false;
    }
  }

  const importReady = $derived(
    importTab === "discover" ? picked.size > 0 : importTab === "upload" ? Boolean(uploadFile) : Boolean(createForm.name.trim() && createForm.description.trim()),
  );
  const sourceLabel = (source: string) => source.startsWith("upload:") ? "Unggahan " + source.slice(7) : source.startsWith("import:") ? "Impor dari " + source.slice(7) : "Dibuat di Toolsmith";
  const size = (bytes: number) => (bytes < 1024 ? bytes + " B" : bytes < 1048576 ? (bytes / 1024).toFixed(1) + " KB" : (bytes / 1048576).toFixed(1) + " MB");
</script>

<div class="grid h-full min-h-0 gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
  <div class={["min-h-0 min-w-0", selected && "hidden lg:block"]}>
    <Panel class="h-full" title={t('Skill')} description={t('Dipasang sekali di Toolsmith, dipakai semua agent lewat skill_list dan skill_load.')}>
      {#snippet actions()}
        <IconButton label={t('Muat ulang')} onclick={() => { loading = true; void load(); }}><RefreshCw size={15} /></IconButton>
        <Button size="sm" variant="primary" onclick={openImport}><Plus size={13} /> {t('Tambah')}</Button>
      {/snippet}
      {#if error && skills.length}<p class="border-b border-line bg-danger/5 px-4 py-2 text-sm text-danger" role="alert">{t(error)}</p>{/if}
      {#if loading && !skills.length}
        <ListSkeleton rows={3} label={t('Memuat skill')} />
      {:else if error && !skills.length}
        <EmptyState icon={Sparkles} title={t('Gagal memuat skill')} description={t(error)}>
          <Button size="sm" variant="secondary" onclick={() => void load()}><RefreshCw size={13} /> {t('Coba lagi')}</Button>
        </EmptyState>
      {:else if !skills.length}
        <EmptyState icon={Sparkles} title={t('Belum ada skill')} description={t('Impor skill yang sudah kamu punya (misalnya di ~/.claude/skills), unggah .skill/.zip, atau buat baru.')}>
          <Button size="sm" variant="primary" onclick={openImport}><PackagePlus size={13} /> {t('Tambah skill')}</Button>
        </EmptyState>
      {:else}
        {#if skills.length > 6}<div class="border-b border-line px-3 py-2"><SearchInput bind:value={search} placeholder={t('Cari skill…')} label={t('Cari skill')} /></div>{/if}
        <ul class="divide-y divide-line">
          {#each filtered as skill (skill.name)}
            <li>
              <button type="button" onclick={() => open(skill.name)} class={["flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover/60", selected === skill.name && "bg-surface-hover"]}>
                <span class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-hover text-fg-subtle"><Sparkles size={15} /></span>
                <span class="min-w-0 flex-1">
                  <span class="flex flex-wrap items-center gap-1.5">
                    <span class="truncate font-mono text-sm text-fg">{skill.name}</span>
                    {#if skill.hasScripts}<Badge tone="warning">{t('Skrip')}</Badge>{/if}
                    {#if !skill.enabledByDefault}<Badge tone="neutral">{t('Nonaktif')}</Badge>{/if}
                  </span>
                  <span class="mt-0.5 line-clamp-2 text-xs text-fg-subtle">{t(skill.description)}</span>
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </Panel>
  </div>

  <div class={["min-h-0 min-w-0", !selected && "hidden lg:block"]}>
    {#if !selected}
      <div class="h-full rounded-xl border border-line bg-surface-raised"><EmptyState icon={FileText} title={t('Pilih skill')} description={t('Lihat dan edit SKILL.md, file pendukungnya, dan apakah skill aktif secara bawaan.')} /></div>
    {:else if detailLoading}
      <div class="rounded-xl border border-line bg-surface-raised"><ListSkeleton rows={4} label={t('Memuat skill')} /></div>
    {:else if detailError}
      <div class="flex h-full min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-line bg-surface-raised p-6 text-center">
        <p class="text-sm text-danger" role="alert">{t(detailError)}</p>
        <Button size="sm" variant="secondary" onclick={() => selected && void open(selected)}><RefreshCw size={13} /> {t('Coba lagi')}</Button>
      </div>
    {:else if detail}
      <Panel class="h-full" title={detail.name} description={sourceLabel(detail.source)}>
        {#snippet leading()}<IconButton label={t('Kembali ke daftar')} class="lg:hidden" onclick={() => { selected = null; detail = null; }}><ArrowLeft size={15} /></IconButton>{/snippet}
        {#snippet actions()}
          {#if dirty}<span class="hidden text-xs text-warning sm:inline">{t('Belum disimpan')}</span>{/if}
          <Button size="sm" variant="primary" onclick={save} disabled={!dirty || saving || Boolean(fileView)}><Save size={13} /> {saving ? t("Menyimpan…") : t("Simpan")}</Button>
          <IconButton label={t('Hapus skill')} onclick={() => (deleteTarget = detail?.name ?? null)}><Trash2 size={15} /></IconButton>
        {/snippet}
        <div class="flex h-full min-h-0 flex-col">
        <div class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div class="min-w-0">
            <p class="text-sm text-fg">{t('Aktif secara bawaan')}</p>
            <p class="text-xs text-fg-subtle">{t('Berlaku untuk semua proyek, kecuali yang diatur sendiri di tab Skill proyek.')}</p>
          </div>
          <Switch checked={detail.enabledByDefault} label={t('Aktif secara bawaan')} onchange={toggleDefault} />
        </div>
        {#if detail.hasScripts}
          <p class="shrink-0 border-b border-line bg-warning/5 px-4 py-2 text-xs text-warning">{t('Skill ini berisi skrip. Toolsmith tidak menjalankannya; agent hanya bisa menjalankannya lewat')} <code class="font-mono">bash</code>{t(', yang tetap mengikuti izin tool.')}</p>
        {/if}
        <div class="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[200px_minmax(0,1fr)]">
          <ul class="max-h-36 shrink-0 overflow-auto border-b border-line py-1 md:max-h-none md:border-b-0 md:border-r">
            {#each detail.files as file (file.path)}
              <li>
                <button type="button" onclick={() => showFile(file.path)}
                  class={["flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors hover:bg-surface-hover", (file.path === "SKILL.md" ? !fileView : fileView?.path === file.path) && "bg-surface-hover text-fg"]}>
                  {#if file.script}<FileCode2 size={13} class="shrink-0 text-warning" />{:else}<FileText size={13} class="shrink-0 text-fg-faint" />{/if}
                  <span class="min-w-0 flex-1 truncate font-mono" title={file.path}>{file.path}</span>
                  <span class="shrink-0 text-[10px] text-fg-faint">{size(file.size)}</span>
                </button>
              </li>
            {/each}
          </ul>
          <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-2 p-3 sm:p-4">
            {#if fileView}
              <div class="flex shrink-0 items-center gap-2 text-xs text-fg-subtle"><span class="font-mono text-fg">{fileView.path}</span> · {size(fileView.size)} {#if fileView.truncated}<Badge tone="neutral">{t('dipotong')}</Badge>{/if}</div>
              {#if fileView.binary}<p class="text-sm text-fg-subtle">{t('File biner, tidak ditampilkan.')}</p>
              {:else}<pre class="min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-surface p-3 font-mono text-[12px] leading-5 text-fg-muted">{fileView.text}</pre>{/if}
            {:else}
              <textarea bind:value={draft} spellcheck="false" aria-label={t('SKILL.md')} title={detail.path}
                class="min-h-[240px] w-full flex-1 resize-none rounded-lg border border-line-field bg-field px-3 py-2.5 font-mono text-[13px] leading-6 text-fg outline-none focus:border-accent/60"></textarea>
            {/if}
          </div>
        </div>
        </div>
      </Panel>
    {:else}
      <div class="flex h-full min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-line bg-surface-raised p-6 text-center">
        <p class="text-sm text-danger" role="alert">{t('Detail skill belum tersedia.')}</p>
        <Button size="sm" variant="secondary" onclick={() => selected && void open(selected)}><RefreshCw size={13} /> {t('Coba lagi')}</Button>
      </div>
    {/if}
  </div>
</div>

<Modal open={importOpen} title={t('Tambah skill')} description={t('Skill disalin ke Toolsmith; folder aslinya tidak diubah.')} onclose={() => (importOpen = false)} width="max-w-2xl" height="h-[min(82vh,720px)]">
  {#snippet footer()}
    <div class="flex w-full flex-wrap items-center gap-x-3 gap-y-2">
      {#if importTab !== "create"}
        <label class="flex items-center gap-2 text-xs text-fg-subtle"><input type="checkbox" bind:checked={overwrite} class="accent-[rgb(var(--c-accent))]" /> {t('Timpa skill dengan nama yang sama')}</label>
      {/if}
      <div class="ml-auto flex gap-2">
        <Button size="sm" variant="secondary" onclick={() => (importOpen = false)}>{t('Batal')}</Button>
        <Button size="sm" variant="primary" onclick={runImport} disabled={!importReady || importing}>
          {importing ? t("Memproses…") : importTab === "discover" ? `Impor${picked.size ? " " + picked.size : ""}` : importTab === "upload" ? t("Unggah") : t("Buat skill")}
        </Button>
      </div>
      {#if importError}<p class="w-full max-h-24 overflow-auto whitespace-pre-wrap text-sm text-danger" role="alert">{t(importError)}</p>{/if}
    </div>
  {/snippet}
  <div class="flex h-full min-h-0 flex-col">
    <!-- Fixed: tabs (and the search row for discovery) -->
    <div class="shrink-0 space-y-3 border-b border-line px-4 py-3">
    <div class="overflow-x-auto">
      <SegmentedControl class="whitespace-nowrap" label={t('Cara menambah skill')} bind:value={importTab} options={[
        { value: "discover", label: "Temukan", icon: FolderSearch },
        { value: "upload", label: "Unggah .skill/.zip", icon: Upload },
        { value: "create", label: "Buat baru", icon: Plus },
      ]} />
    </div>

    {#if importTab === "discover"}
      <p class="text-xs text-fg-subtle">{t('Dicari di ~/.claude/skills, ~/.codex/skills, ~/.agents/skills, ~/.config/opencode/skills, ~/.cursor/skills, dan folder .claude/skills milik proyek.')}</p>
      <form class="flex gap-2" onsubmit={(e) => { e.preventDefault(); void scan(); }}>
        <Input bind:value={extraRoot} placeholder={t('Folder lain (opsional), mis. /path/ke/skills')} class="flex-1 font-mono" />
        <Button type="submit" size="sm" variant="secondary" disabled={discovering}><RefreshCw size={13} /> {discovering ? t("Mencari…") : t("Cari")}</Button>
      </form>
    {/if}
    </div>

    <!-- Scrolls: only the content -->
    <div class="min-h-0 flex-1 overflow-auto px-4 py-3">
    {#if importTab === "discover"}
      {#if discovering && !discovered.length}
        <ListSkeleton rows={3} label={t('Mencari skill')} />
      {:else if !discovered.length}
        <p class="rounded-lg border border-line px-3 py-6 text-center text-sm text-fg-subtle">{t('Tidak ada SKILL.md yang ditemukan.')}</p>
      {:else}
        <ul class="divide-y divide-line rounded-lg border border-line">
          {#each discovered as item (item.path)}
            <li>
              <label class={["flex items-start gap-3 px-3 py-2.5", item.error ? "opacity-60" : "cursor-pointer hover:bg-surface-hover/50"]}>
                <input type="checkbox" class="mt-1 accent-[rgb(var(--c-accent))]" checked={picked.has(item.path)} disabled={Boolean(item.error) || (item.imported && !overwrite)} onchange={() => togglePick(item.path)} />
                <span class="min-w-0 flex-1">
                  <span class="flex flex-wrap items-center gap-1.5"><span class="font-mono text-sm text-fg">{item.name}</span><Badge tone="neutral">{item.origin}</Badge>{#if item.imported}<Badge tone="success">{t('Sudah ada')}</Badge>{/if}</span>
                  {#if item.error}<span class="block text-xs text-danger">{item.error}</span>{:else}<span class="line-clamp-2 text-xs text-fg-subtle">{t(item.description)}</span>{/if}
                  <span class="block truncate font-mono text-[10px] text-fg-faint" title={item.path}>{item.path}</span>
                </span>
              </label>
            </li>
          {/each}
        </ul>
      {/if}
    {:else if importTab === "upload"}
      <label class="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line-strong px-4 py-10 text-center hover:bg-surface-hover/40">
        <Upload size={20} class="text-fg-subtle" />
        <span class="text-sm text-fg">{uploadFile ? uploadFile.name : t("Pilih file .skill atau .zip")}</span>
        <span class="text-xs text-fg-subtle">{t('Berisi satu SKILL.md, di akar atau di dalam satu folder. Maks 20 MB.')}</span>
        <input type="file" accept=".skill,.zip,application/zip" class="sr-only" onchange={(e) => (uploadFile = e.currentTarget.files?.[0] ?? null)} />
      </label>
    {:else}
      <div class="space-y-3">
        <label class="block space-y-1.5 text-sm"><span class="font-medium text-fg">{t('Nama')}</span><Input bind:value={createForm.name} placeholder={t('laporan-mingguan')} class="font-mono" /></label>
        <label class="block space-y-1.5 text-sm"><span class="font-medium text-fg">{t('Deskripsi')}</span>
          <Input bind:value={createForm.description} placeholder={t('Kapan skill ini dipakai, mis. Buat laporan mingguan dari catatan rapat.')} />
          <span class="block text-xs text-fg-subtle">{t('Agent memakai deskripsi ini untuk memutuskan kapan memuat skill.')}</span></label>
        <label class="block space-y-1.5 text-sm"><span class="font-medium text-fg">{t('Instruksi')}</span>
          <textarea bind:value={createForm.body} rows="8" placeholder={t('Langkah-langkah, aturan, contoh…')} class="w-full resize-y rounded-lg border border-line-field bg-field px-3 py-2 font-mono text-[13px] leading-6 text-fg outline-none focus:border-accent/60"></textarea></label>
      </div>
    {/if}

    </div>
  </div>
</Modal>

<ConfirmDialog open={deleteTarget !== null} title={t('Hapus skill?')} description={t('Skill dihapus dari Toolsmith dan tidak bisa dimuat agent lagi. Folder asal yang diimpor tidak disentuh.')}
  confirmLabel={t('Hapus')} destructive onconfirm={remove} oncancel={() => (deleteTarget = null)} />
