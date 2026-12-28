<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import {
    Copy,
    CopyPlus,
    Download,
    ExternalLink,
    FilePlus,
    FolderInput,
    FolderOpen,
    FolderPlus,
    Info,
    Link,
    Pencil,
    Pin,
    PinOff,
    Square,
    Star,
    Trash2,
  } from '@lucide/svelte';
  import { MenuItem, MenuSeparator } from '$lib/components/ui';
  import type { WorkspaceItem } from '$lib/types';
  import type { FileActions } from './actions';
  import { prefs } from './preferences.svelte';

  interface Props {
    item: WorkspaceItem;
    path: string;
    actions: FileActions;
    close: () => void;
  }

  let { item, path, actions, close }: Props = $props();

  const isDir = $derived(item.type === 'directory');
  const favorite = $derived(prefs.isFavorite(path));
  const pinned = $derived(prefs.isPinned(path));

  /** Run the action before closing so reactive item/path props remain available. */
  const run = (fn: () => void) => () => {
    fn();
    close();
  };
</script>

<MenuItem onclick={run(() => actions.open(item, path))}>
  {#if isDir}<FolderOpen size={15} /> {t('Open')}{:else}<ExternalLink size={15} /> {t('Open')}{/if}
</MenuItem>
{#if actions.openInEditor}
  <MenuItem onclick={run(() => actions.openInEditor?.(item, path))}>
    <Square size={15} class="opacity-0" />
    {isDir ? t('Open as project in Editor') : t('Open in Editor')}
  </MenuItem>
{/if}

{#if isDir && actions.newIn}
  <MenuSeparator />
  <MenuItem onclick={run(() => actions.newIn?.(item, path, 'file'))}><FilePlus size={15} /> {t('New file here')}</MenuItem>
  <MenuItem onclick={run(() => actions.newIn?.(item, path, 'directory'))}><FolderPlus size={15} /> {t('New folder here')}</MenuItem>
{/if}

{#if actions.rename || actions.duplicate || actions.move}
  <MenuSeparator />
  {#if actions.rename}
    <MenuItem shortcut="F2" onclick={run(() => actions.rename?.(item, path))}>
      <Pencil size={15} /> {t('Rename')}
    </MenuItem>
  {/if}
  {#if actions.duplicate}<MenuItem onclick={run(() => actions.duplicate?.(item, path))}><CopyPlus size={15} /> {t('Duplicate')}</MenuItem>{/if}
  {#if actions.move}<MenuItem onclick={run(() => actions.move?.(item, path))}><FolderInput size={15} /> {t('Move to…')}</MenuItem>{/if}
{/if}

<MenuSeparator />
{#if isDir}
  <MenuItem onclick={run(() => void prefs.togglePin(path, item.name))}>
    {#if pinned}<PinOff size={15} /> {t('Unpin from sidebar')}{:else}<Pin size={15} /> {t('Pin to sidebar')}{/if}
  </MenuItem>
{/if}
<MenuItem onclick={run(() => void prefs.toggleFavorite(path, item.name, item.type))}>
  <Star size={15} class={favorite ? 'fill-current text-warning' : ''} />
  {favorite ? t('Remove from favorites') : t('Add to favorites')}
</MenuItem>

{#if actions.copyPath || (!isDir && actions.download)}
  <MenuSeparator />
  {#if actions.copyPath}
    <MenuItem onclick={run(() => actions.copyPath?.(item, path, false))}><Copy size={15} /> {t('Copy path')}</MenuItem>
    <MenuItem onclick={run(() => actions.copyPath?.(item, path, true))}><Link size={15} /> {t('Copy relative path')}</MenuItem>
  {/if}
  {#if !isDir && actions.download}
    <MenuItem onclick={run(() => actions.download?.(item, path))}><Download size={15} /> {t('Download')}</MenuItem>
  {/if}
{/if}

{#if actions.properties || actions.remove}
  <MenuSeparator />
  {#if actions.properties}<MenuItem onclick={run(() => actions.properties?.(item, path))}><Info size={15} /> {t('Properties')}</MenuItem>{/if}
  {#if actions.remove}
    <MenuItem tone="danger" shortcut="Del" onclick={run(() => actions.remove?.(item, path))}>
      <Trash2 size={15} /> {t('Delete')}
    </MenuItem>
  {/if}
{/if}
