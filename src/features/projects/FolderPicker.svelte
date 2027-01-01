<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { untrack } from 'svelte';
  import { ArrowUp, Folder } from '@lucide/svelte';
  import { Button, EmptyState, IconButton, Modal, Skeleton, Switch } from '$lib/components/ui';
  import { listFoldersOn, type FolderListing } from '$lib/api/brain';
  import { errorMessage } from '$lib/api';

  /** Browses the folders of one instance through its /api/folders endpoint. */
  let { open, instance, title, initialPath = '', onselect, oncancel }: {
    open: boolean;
    instance: string;
    title: string;
    initialPath?: string;
    onselect: (listing: FolderListing) => void;
    oncancel: () => void;
  } = $props();

  let listing = $state<FolderListing | null>(null);
  let loading = $state(false);
  let error = $state('');
  let hidden = $state(false);
  let requested = '';
  let seq = 0;

  async function load(path: string) {
    const id = ++seq;
    requested = path; loading = true; error = '';
    try {
      const next = await listFoldersOn(instance, path, hidden);
      if (id === seq) listing = next;
    } catch (cause) {
      const message = errorMessage(cause, 'Folder di instance tujuan tidak bisa dibaca.');
      if (id === seq) error = /\(404\)|not.found/i.test(message) ? 'Folder tidak ditemukan, atau Toolsmith di instance itu perlu diperbarui.' : message;
    } finally {
      if (id === seq) loading = false;
    }
  }
  $effect(() => { if (open) untrack(() => void load(listing?.path ?? initialPath)); });
</script>

<Modal {open} {title} width="max-w-2xl" onclose={oncancel} autofocus>
  <div class="flex h-[min(60vh,480px)] flex-col text-sm">
    <div class="flex items-center gap-2 border-b border-line px-3 py-2">
      <IconButton label={t('Folder induk')} size="sm" disabled={loading || !listing?.parent} onclick={() => listing?.parent && void load(listing.parent)}><ArrowUp size={15} /></IconButton>
      <span class="min-w-0 flex-1 truncate font-mono text-xs text-fg-muted" title={listing?.path}>{listing?.path ?? ''}</span>
      <span class="text-xs text-fg-subtle">{t('Folder tersembunyi')}</span>
      <Switch label={t('Folder tersembunyi')} checked={hidden} disabled={loading} onchange={(on) => { hidden = on; void load(requested); }} />
    </div>
    {#if listing && listing.roots.length > 1}
      <div class="flex gap-1 overflow-x-auto border-b border-line px-3 py-1.5">
        {#each listing.roots as root (root)}<Button variant="secondary" size="sm" disabled={loading} onclick={() => void load(root)}>{root}</Button>{/each}
      </div>
    {/if}
    <div class="min-h-0 flex-1 overflow-auto p-1.5">
      {#if loading}
        <div class="space-y-1">{#each [0, 1, 2, 3] as row (row)}<Skeleton class="h-9 w-full" />{/each}</div>
      {:else if error}
        <EmptyState title={t(error)}><Button size="sm" onclick={() => void load(requested)}>{t('Coba lagi')}</Button><Button size="sm" variant="secondary" onclick={() => void load('')}>{t('Ke Home')}</Button></EmptyState>
      {:else if listing && !listing.entries.length}
        <EmptyState title={t('Tidak ada subfolder.')} class="py-10" />
      {:else if listing}
        {#each listing.entries as entry (entry.name)}
          <button type="button" class="flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-fg-muted hover:bg-surface-hover hover:text-fg" onclick={() => void load(entry.path)}>
            <Folder size={15} class="shrink-0" />
            <span class="min-w-0 flex-1 truncate">{entry.name}</span>
            {#if entry.projectId}<span class="text-xs text-fg-faint">{t('Sudah terdaftar')}</span>{/if}
          </button>
        {/each}
        {#if listing.truncated}<p class="px-2.5 py-2 text-xs text-fg-faint">{t('Hanya 1000 folder pertama yang ditampilkan.')}</p>{/if}
      {/if}
    </div>
  </div>
  {#snippet footer()}
    <Button size="sm" variant="ghost" onclick={oncancel}>{t('Batal')}</Button>
    <Button size="sm" variant="primary" disabled={loading || !!error || !listing} onclick={() => listing && onselect(listing)}>{t('Pilih folder ini')}</Button>
  {/snippet}
</Modal>
