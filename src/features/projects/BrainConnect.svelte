<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { untrack } from 'svelte';
  import { Button, Modal, OptionDropdown, Switch } from '$lib/components/ui';
  import { brainApi, createProjectOn, kinds, labels, listFoldersOn, listProjects, type FolderListing, type Kind, type Preview, type Status } from '$lib/api/brain';
  import { instanceRegistry } from '$lib/stores/instances.svelte';
  import { errorMessage } from '$lib/api';
  import FolderPicker from './FolderPicker.svelte';
  import { planProjectFolder } from '$lib/utils/workspace';
  import type { Instance } from '$lib/api/instances';
  import type { Project } from '$lib/types';

  /**
   * One step to share a project's Brain with another registered instance.
   * The console works out who is the hub (this project, unless the other one
   * already is), makes it a hub if needed, asks it for an invitation and has
   * the other side join with it.
   */
  let { instance, project, status, close, connected }: {
    instance: Instance;
    project: Project;
    status: Status;
    close: () => void;
    connected: () => void;
  } = $props();

  const NEW = '__new__';
  const others = $derived(instanceRegistry.items.filter((item) => item.id !== instance.id));
  let targetId = $state(untrack(() => (instanceRegistry.items.filter((item) => item.id !== instance.id).length === 1 ? instanceRegistry.items.find((item) => item.id !== instance.id)!.id : '')));
  let choices = $state<Project[]>([]);
  let targetProjectId = $state('');
  // New project on the target: the folder browsed to there, and what it resolves to.
  let picked = $state('');
  let folder = $state<ReturnType<typeof planProjectFolder> | null>(null);
  let picking = $state(false);
  let targetStatus = $state<Status | null>(null);
  let categories = $state<Kind[]>(untrack(() => (status.mode === 'hub' && status.categories ? [...status.categories] : [...kinds])));
  let pullOnly = $state(true);
  let preview = $state<Preview | null>(null);
  let step = $state<'choose' | 'review'>('choose');
  let busy = $state(false);
  let progress = $state('');
  let error = $state('');

  const target = $derived(instanceRegistry.items.find((item) => item.id === targetId));
  const targetProject = $derived(choices.find((item) => item.id === targetProjectId));
  // Which side is the hub: this one, unless only the other one already is.
  const hubIsHere = $derived(status.mode === 'hub' || targetStatus?.mode !== 'hub');
  const categoriesFixed = $derived(status.mode === 'hub' || targetStatus?.mode === 'hub');
  const instanceOptions = $derived(others.map((item) => ({ value: item.id, label: item.name })));
  const projectOptions = $derived([
    ...choices.map((item) => ({ value: item.id, label: item.name, description: item.root })),
    { value: NEW, label: t('Buat proyek baru…') },
  ]);

  // The parent unmounts this component on close, which would cut the modal's
  // outro short. Close the modal first and hand back once it has faded out.
  let open = $state(true);
  function dismiss(then: () => void) {
    open = false;
    setTimeout(then, 200);
  }
  function toggleCategory(kind: Kind, on: boolean) {
    categories = on ? kinds.filter((item) => item === kind || categories.includes(item)) : categories.filter((item) => item !== kind);
  }

  async function loadProjects(id: string) {
    choices = []; targetProjectId = ''; targetStatus = null; error = '';
    picked = ''; folder = null; picking = false;
    if (!id) return;
    busy = true;
    try {
      choices = (await listProjects(id)).projects;
      // Same folder name on the other side is the likely match.
      const match = choices.find((item) => item.name === project.name);
      if (match) { targetProjectId = match.id; await loadTargetStatus(); }
      else selectProject(NEW);
    } catch (e) { error = errorMessage(e, 'Proyek di instance itu tidak bisa dimuat.'); }
    finally { busy = false; }
  }
  $effect(() => { const id = targetId; untrack(() => void loadProjects(id)); });

  function selectProject(id: string) {
    targetProjectId = id; error = '';
    if (id === NEW) { targetStatus = null; picking = !folder; }
    else void loadTargetStatus();
  }

  function chooseFolder(listing: FolderListing) {
    picking = false; error = ''; picked = listing.path;
    const plan = planProjectFolder(listing, project.name);
    // A folder that is already a project there is connected to, not added again.
    const registered = choices.find((item) => item.id === plan.projectId);
    folder = registered ? null : plan;
    if (registered) selectProject(registered.id);
  }

  async function loadTargetStatus() {
    targetStatus = null;
    if (!targetProjectId || targetProjectId === NEW) return;
    try {
      targetStatus = await brainApi(targetId, targetProjectId).status();
      if (targetStatus.mode === 'hub' && status.mode !== 'hub' && targetStatus.categories) categories = [...targetStatus.categories];
    } catch (e) { error = errorMessage(e, 'Status Brain proyek tujuan tidak bisa dibaca.'); }
  }

  function problem(): string {
    if (!target) return t('Pilih instance tujuan.');
    if (targetProjectId === NEW && !folder) return t('Pilih folder proyek di instance tujuan.');
    if (!targetProjectId) return t('Pilih proyek tujuan.');
    if (targetStatus?.mode === 'replica') return t('Proyek tujuan sudah terhubung ke hub lain. Putuskan dulu tautannya di sana.');
    if (targetStatus?.protocol !== undefined && targetStatus.protocol !== 1) return t('Toolsmith di instance tujuan perlu diperbarui ke versi yang mendukung Brain.');
    if (status.mode === 'hub' && targetStatus?.mode === 'hub') return t('Kedua proyek sudah menjadi hub. Pilih proyek lain sebagai tujuan.');
    if (!categories.length) return t('Pilih minimal satu kategori.');
    return '';
  }

  async function review() {
    error = problem();
    if (error) return;
    busy = true;
    try {
      // What the hub side would share, and anything it holds back (secrets, outside paths).
      preview = hubIsHere && status.mode !== 'hub' ? await brainApi(instance.id, project.id).preview({ categories }) : null;
      step = 'review';
    } catch (e) { error = errorMessage(e, 'Proyek tidak bisa ditinjau.'); }
    finally { busy = false; }
  }

  async function connect() {
    busy = true; error = '';
    try {
      let remoteProject = targetProject;
      if (targetProjectId === NEW) {
        progress = t('Membuat proyek di {v0}…', { v0: target!.name });
        remoteProject = await createProjectOn(targetId, folder!);
        choices = [...choices, remoteProject];
        targetProjectId = remoteProject.id;
      }
      const here = brainApi(instance.id, project.id);
      const there = brainApi(targetId, remoteProject!.id);
      const [hubApi, hubInstance, joinApi] = hubIsHere ? [here, instance, there] : [there, target!, here];
      const hubMode = hubIsHere ? status.mode : targetStatus?.mode;
      if (hubMode !== 'hub') {
        progress = t('Menjadikan {v0} hub…', { v0: hubInstance.name });
        await hubApi.pair({ categories });
      }
      progress = t('Menghubungkan…');
      const { brain, invitation } = await hubApi.invite();
      await joinApi.pair({ hubId: hubInstance.id, brain, invitation, categories, pullOnly });
      dismiss(connected);
    } catch (e) {
      error = errorMessage(e, 'Gagal menghubungkan proyek.');
      step = 'choose';
    } finally { busy = false; progress = ''; }
  }
</script>

<Modal open={open && !picking} title={t('Hubungkan ke instance lain')} width="max-w-lg" onclose={() => { if (!busy) dismiss(close); }}>
  <div class="space-y-4 p-4 text-sm text-fg [overflow-wrap:anywhere]">
    {#if step === 'choose'}
      <p class="text-fg-muted">{t('Memori proyek {v0} akan dibagikan dua arah dengan proyek di instance lain.', { v0: project.name })}</p>
      <div>
        <p>{t('Instance tujuan')}</p>
        <OptionDropdown label={t('Instance tujuan')} placeholder={t('Pilih instance')} class="mt-1.5 w-full" width="trigger" value={targetId} options={instanceOptions} disabled={busy} onchange={(next) => (targetId = next)} />
      </div>
      {#if targetId}
        <div>
          <p>{t('Proyek di {v0}', { v0: target?.name ?? '' })}</p>
          <OptionDropdown label={t('Proyek di {v0}', { v0: target?.name ?? '' })} placeholder={t('Pilih proyek')} class="mt-1.5 w-full" width="trigger" value={targetProjectId} options={projectOptions} disabled={busy} onchange={selectProject} />
        </div>
        {#if targetProjectId === NEW}
          <div>
            <p>{t('Folder proyek di {v0}', { v0: target?.name ?? '' })}</p>
            <div class="mt-1.5 flex items-center gap-2">
              <span class="min-w-0 flex-1 font-mono text-xs text-fg-muted">{folder?.path ?? t('Belum dipilih')}</span>
              <Button variant="secondary" size="sm" disabled={busy} onclick={() => (picking = true)}>{t('Pilih folder')}</Button>
            </div>
            {#if folder}<p class="mt-1 text-xs text-fg-subtle">{folder.exists ? t('Folder yang sudah ada akan dipakai.') : t('Folder ini belum ada dan akan dibuat otomatis.')}</p>{/if}
          </div>
        {/if}
      {/if}
      <fieldset>
        <legend class="mb-1.5 font-medium">{t('Yang dibagikan')}</legend>
        {#if categoriesFixed}<p class="mb-1.5 text-xs text-fg-subtle">{t('Mengikuti pengaturan hub yang sudah ada.')}</p>{/if}
        <div class="grid grid-cols-2 gap-x-4">
          {#each kinds as kind (kind)}
            <div class="flex items-center justify-between gap-3 py-1.5"><span>{t(labels[kind])}</span><Switch label={t(labels[kind])} checked={categories.includes(kind)} disabled={busy || categoriesFixed} onchange={(on) => toggleCategory(kind, on)} /></div>
          {/each}
        </div>
      </fieldset>
    {:else}
      <dl class="grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-2">
        <dt class="text-fg-subtle">{t('Hub')}</dt>
        <dd>{hubIsHere ? `${instance.name}, ${project.name}` : `${target?.name}, ${targetProject?.name}`}</dd>
        <dt class="text-fg-subtle">{t('Bergabung')}</dt>
        <dd>{hubIsHere ? `${target?.name}, ${targetProjectId === NEW ? folder?.path : targetProject?.name}` : `${instance.name}, ${project.name}`}</dd>
        <dt class="text-fg-subtle">{t('Dibagikan')}</dt>
        <dd>{categories.map((kind) => t(labels[kind])).join(', ')}</dd>
      </dl>
      {#if preview}
        {#if preview.local.blocked?.length}
          <div role="alert" class="text-danger">
            {t('Catatan berikut tidak ikut disinkronkan karena terlihat memuat rahasia atau merujuk repo lain:')}
            {#each preview.local.blocked as item (item)}<p class="font-mono text-xs">{item}</p>{/each}
          </div>
        {/if}
          <p class="text-fg-muted">{t('Isi saat ini: {v0}.', { v0: categories.map((kind) => `${t(labels[kind])} ${preview?.local.counts[kind] ?? 0}`).join(', ') })}</p>
      {/if}
      <div class="flex items-center justify-between gap-3 rounded-lg border border-line p-3">
        <div><p class="font-medium">{t('Sinkronisasi satu arah')}</p><p class="text-xs text-fg-muted">{t('Replika hanya menerima perubahan dari hub. Perubahan lokal di replika tidak dikirim ke hub.')}</p></div>
        <Switch label={t('Sinkronisasi satu arah')} checked={pullOnly} disabled={busy} onchange={(on) => (pullOnly = on)} />
      </div>
      <p class="text-xs leading-5 text-fg-subtle">{t('Instance tujuan harus bisa menjangkau alamat hub yang terdaftar di console.')}</p>
    {/if}
    {#if progress}<p class="text-fg-muted" role="status">{progress}</p>{/if}
    {#if error}<p role="alert" class="text-danger">{t(error)}</p>{/if}
  </div>
  {#snippet footer()}
    <Button size="sm" disabled={busy} onclick={() => (step === 'review' ? (step = 'choose') : dismiss(close))}>{step === 'review' ? t('Kembali') : t('Batal')}</Button>
    {#if step === 'choose'}
      <Button size="sm" variant="primary" disabled={busy || !targetId || (!targetProjectId)} onclick={() => void review()}>{busy ? t('Memuat…') : t('Lanjut')}</Button>
    {:else}
      <Button size="sm" variant="primary" disabled={busy} onclick={() => void connect()}>{busy ? t('Menghubungkan…') : t('Hubungkan')}</Button>
    {/if}
  {/snippet}
</Modal>

{#key targetId}
  <FolderPicker open={open && picking} instance={targetId} title={t('Folder proyek di {v0}', { v0: target?.name ?? '' })}
    initialPath={picked} onselect={chooseFolder} oncancel={() => (picking = false)} />
{/key}
