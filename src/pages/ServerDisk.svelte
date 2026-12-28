<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import { watchTopic } from '$lib/api/events';
  import { ArrowUp, FolderSearch, HardDrive, LoaderCircle, RefreshCw } from '@lucide/svelte';
  import { errorMessage, serverApi, type DockerDisk, type Filesystem, type FolderUsageResult } from '$lib/api';
  import { Button, EmptyState, IconButton, Input, Panel, ProgressBar, Skeleton } from '$lib/components/ui';
  import DockerCleanup from '$features/server/DockerCleanup.svelte';
  import { formatBytes } from '$features/server/shared.svelte';

  let filesystems = $state<Filesystem[] | null>(null);
  let docker = $state<DockerDisk | null>(null);
  let loading = $state(true);
  let error = $state('');
  let cleanupOpen = $state(false);

  let folderPath = $state('/home');
  let folders = $state<FolderUsageResult | null>(null);
  let measuring = $state(false);
  let folderError = $state('');

  async function load() {
    try { const result = await serverApi.disk(); filesystems = result.filesystems; docker = result.docker; error = ''; }
    catch (err) { error = errorMessage(err, 'Pemakaian disk tidak bisa dimuat'); }
    finally { loading = false; }
  }

  async function measure(path = folderPath) {
    const target = path.trim() || '/';
    folderPath = target;
    measuring = true; folderError = '';
    try { folders = await serverApi.largestFolders(target); }
    catch (err) { folderError = errorMessage(err, 'Folder tidak bisa diukur'); }
    finally { measuring = false; }
  }
  const parent = (path: string) => (path === '/' ? '/' : path.replace(/\/[^/]+\/?$/, '') || '/');
  const name = (path: string) => path.split('/').filter(Boolean).pop() ?? path;

  onMount(() => watchTopic<Awaited<ReturnType<typeof serverApi.disk>>>('/api/server/disk', {
    onData: (data) => { filesystems = data.filesystems; docker = data.docker; error = ''; loading = false; },
    onError: (err) => { error = err.message || 'Pemakaian disk tidak bisa dimuat'; loading = false; },
    fallback: () => serverApi.disk(),
    every: 30_000,
  }));

  const percent = (fs: Filesystem) => (fs.totalBytes > 0 ? Math.round((fs.usedBytes / fs.totalBytes) * 100) : 0);
  const tone = (value: number) => (value >= 90 ? 'text-danger' : value >= 80 ? 'text-warning' : 'text-fg-muted');
  const largest = $derived(folders?.folders[0]?.bytes ?? 0);
</script>

<div class="flex w-full min-w-0 flex-col gap-4">
  <Panel title={t('Filesystem')} description={t('Ruang disk per perangkat. Subvolume dan bind mount di perangkat yang sama digabung.')}>
    {#snippet actions()}
      <IconButton label={t('Muat ulang')} onclick={() => { loading = true; void load(); }} disabled={loading}><RefreshCw size={15} class={loading ? 'animate-spin' : ''} /></IconButton>
    {/snippet}
    {#if error}<p class="border-b border-line bg-danger/5 px-4 py-2.5 text-sm text-danger" role="alert">{t(error)}</p>{/if}
    {#if loading && !filesystems}
      <div class="space-y-4 p-4" aria-busy="true" aria-label={t('Memuat disk')}>{#each Array(2) as _, index (index)}<Skeleton class="h-10 w-full" />{/each}</div>
    {:else if !filesystems?.length}
      <EmptyState icon={HardDrive} title={t('Tidak ada filesystem')} description={t('df tidak mengembalikan filesystem yang bisa dibaca.')} />
    {:else}
      <ul class="divide-y divide-line">
        {#each filesystems as fs (fs.device)}
          {@const used = percent(fs)}
          <li class="px-4 py-3">
            <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span class="font-mono text-sm text-fg">{fs.mounts[0]}</span>
              <span class="min-w-0 flex-1 truncate text-xs text-fg-faint" title={fs.mounts.join(', ')}>{fs.device}, {fs.type}{fs.mounts.length > 1 ? t(', juga di {v0}', { v0: fs.mounts.slice(1).join(', ') }) : ''}</span>
              <span class="text-sm tabular-nums"><span class={tone(used)}>{used}%</span> <span class="text-fg-subtle">{t('{v0} dari {v1}, sisa {v2}', { v0: formatBytes(fs.usedBytes), v1: formatBytes(fs.totalBytes), v2: formatBytes(fs.availableBytes) })}</span></span>
            </div>
            <ProgressBar class="mt-2" value={used} label={t('Terpakai di {v0}', { v0: fs.mounts[0] })} />
            {#if fs.inodesTotal && fs.inodesUsed !== undefined && fs.inodesUsed / fs.inodesTotal >= 0.8}
              <p class="mt-1.5 text-xs text-warning">{t('Inode terpakai {v0}%. File baru bisa gagal dibuat meski ruang masih ada.', { v0: Math.round((fs.inodesUsed / fs.inodesTotal) * 100) })}</p>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </Panel>

  {#if docker}
    <Panel title={t('Docker')} description={t('Ruang yang dipakai Docker, dan berapa yang tidak dipakai lagi.')}>
      {#snippet actions()}
        <Button size="sm" onclick={() => (cleanupOpen = true)}>{t('Bersihkan')}</Button>
      {/snippet}
      <dl class="divide-y divide-line">
        {#each [
          { label: 'Image', count: docker.images.count, bytes: docker.images.bytes, note: docker.images.reclaimableBytes ? t('{v0} tidak dipakai container', { v0: formatBytes(docker.images.reclaimableBytes) }) : '' },
          { label: 'Container', count: docker.containers.count, bytes: docker.containers.bytes, note: '' },
          { label: 'Volume', count: docker.volumes.count, bytes: docker.volumes.bytes, note: docker.volumes.unusedCount ? t('{v0} tidak dipakai container', { v0: docker.volumes.unusedCount }) : '' },
          { label: 'Cache build', count: docker.buildCache.count, bytes: docker.buildCache.bytes, note: docker.buildCache.reclaimableBytes ? t('{v0} bisa dibersihkan', { v0: formatBytes(docker.buildCache.reclaimableBytes) }) : '' },
        ] as row (row.label)}
          <div class="flex items-center gap-3 px-4 py-2.5">
            <dt class="w-28 shrink-0 text-sm text-fg">{t(row.label)}</dt>
            <dd class="w-12 shrink-0 text-right text-sm tabular-nums text-fg-subtle">{row.count}</dd>
            <dd class="min-w-0 flex-1 truncate text-xs text-fg-subtle">{row.note}</dd>
            <dd class="text-sm tabular-nums text-fg">{formatBytes(row.bytes)}</dd>
          </div>
        {/each}
      </dl>
    </Panel>
  {/if}

  <Panel title={t('Folder terbesar')} description={t('Ukur isi sebuah folder di satu filesystem. Bisa makan waktu untuk folder besar.')}>
    <form class="flex gap-2 border-b border-line p-3" onsubmit={(event) => { event.preventDefault(); void measure(); }}>
      <Input bind:value={folderPath} aria-label={t('Folder')} class="font-mono text-sm" spellcheck="false" />
      <Button type="submit" disabled={measuring}>{#if measuring}<LoaderCircle size={14} class="animate-spin" /> {t('Mengukur…')}{:else}<FolderSearch size={14} /> {t('Ukur')}{/if}</Button>
    </form>
    {#if folderError}<p class="border-b border-line bg-danger/5 px-4 py-2.5 text-sm text-danger" role="alert">{t(folderError)}</p>{/if}
    {#if folders}
      <div class="flex items-center gap-2 border-b border-line px-4 py-2 text-sm">
        <IconButton label={t('Folder induk')} size="sm" disabled={folders.path === '/' || measuring} onclick={() => folders && void measure(parent(folders.path))}><ArrowUp size={14} /></IconButton>
        <span class="min-w-0 flex-1 truncate font-mono text-xs text-fg-muted">{folders.path}</span>
        {#if folders.totalBytes !== undefined}<span class="tabular-nums text-fg">{formatBytes(folders.totalBytes)}</span>{/if}
      </div>
      {#if folders.folders.length === 0}
        <p class="px-4 py-6 text-center text-sm text-fg-subtle">{t('Tidak ada subfolder.')}</p>
      {:else}
        <ul class="divide-y divide-line">
          {#each folders.folders as folder (folder.path)}
            <li>
              <button type="button" class="flex w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-surface-hover/60 disabled:opacity-60" disabled={measuring} onclick={() => void measure(folder.path)}>
                <span class="w-48 min-w-0 shrink-0 truncate font-mono text-xs text-fg" title={folder.path}>{name(folder.path)}</span>
                <span class="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-active"><span class="block h-full rounded-full bg-fg-muted" style:width="{largest ? Math.max(1, (folder.bytes / largest) * 100) : 0}%"></span></span>
                <span class="w-20 shrink-0 text-right text-sm tabular-nums text-fg-muted">{formatBytes(folder.bytes)}</span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
      {#if folders.skipped}<p class="border-t border-line px-4 py-2 text-xs text-fg-faint">{t('{v0} folder dilewati karena tidak ada izin baca.', { v0: folders.skipped })}</p>{/if}
    {/if}
  </Panel>
</div>

<DockerCleanup open={cleanupOpen} onclose={() => (cleanupOpen = false)} ondone={() => void load()} />
