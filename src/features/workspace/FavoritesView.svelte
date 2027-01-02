<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { ArrowRight, Clock, FolderOpen, Home, Star } from '@lucide/svelte';
  import { Button, IconButton } from '$lib/components/ui';
  import { router } from '$lib/stores/router.svelte';
  import { openPath } from './actions';
  import FileIcon from '$lib/components/workspace/FileIcon.svelte';
  import { displayPath } from '$lib/utils/workspace';
  import { prefs } from './preferences.svelte';

  function ago(iso: string | undefined) {
    if (!iso) return '';
    const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (seconds < 60) return 'just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
    return `${Math.floor(seconds / 86400)} d ago`;
  }
</script>

<div class="space-y-10">
  <header class="flex flex-wrap items-end justify-between gap-4">
    <div>
      <h2 class="text-xl font-semibold tracking-[-0.02em] text-fg">{t('Favorites')}</h2>
      <p class="mt-1 text-base text-fg-subtle">{t('Folders and files you open often, one click away.')}</p>
    </div>
    <Button variant="secondary" onclick={() => router.navigate('workspace-files')}><FolderOpen size={15} /> {t('Browse files')}</Button>
  </header>

  <section aria-label={t('Favorites')}>
    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <button
        type="button"
        class="group flex items-center gap-3.5 rounded-2xl border border-line bg-surface-raised p-4 text-left transition-colors hover:border-line-strong hover:bg-surface-hover"
        onclick={() => openPath('.', 'Home', 'directory')}
      >
        <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent-link"><Home size={18} /></span>
        <span class="min-w-0 flex-1">
          <span class="block text-md font-medium text-fg">{t('Home')}</span>
          <span class="block truncate font-mono text-xs text-fg-faint">{displayPath('.')}</span>
        </span>
        <ArrowRight size={15} class="shrink-0 text-fg-faint opacity-0 transition-opacity group-hover:opacity-100" />
      </button>

      {#each prefs.favorites as favorite (favorite.path)}
        <div class="group relative">
          <button
            type="button"
            class="flex w-full items-center gap-3.5 rounded-2xl border border-line bg-surface-raised p-4 pr-12 text-left transition-colors hover:border-line-strong hover:bg-surface-hover"
            onclick={() => openPath(favorite.path, favorite.name, favorite.type ?? 'directory')}
          >
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-field"><FileIcon item={{ name: favorite.name, type: favorite.type ?? 'directory' }} size={18} /></span>
            <span class="min-w-0">
              <span class="block truncate text-md font-medium text-fg">{favorite.name}</span>
              <span class="block truncate font-mono text-xs text-fg-faint" title={displayPath(favorite.path)}>{displayPath(favorite.path)}</span>
            </span>
          </button>
          <IconButton
            size="sm"
            label="Remove {favorite.name} from favorites"
            class="absolute right-3 top-1/2 -translate-y-1/2 text-warning hover:text-warning"
            onclick={() => prefs.toggleFavorite(favorite.path)}
          >
            <Star size={14} class="fill-current" />
          </IconButton>
        </div>
      {/each}

      {#if prefs.favorites.length === 0}
        <div class="flex items-center gap-3.5 rounded-2xl border border-dashed border-line-strong p-4 text-left sm:col-span-1 lg:col-span-2">
          <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-field text-fg-faint"><Star size={17} /></span>
          <span class="min-w-0 text-base text-fg-subtle">
            {t('No favorites yet. In')} <button type="button" class="font-medium text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg" onclick={() => router.navigate('workspace-files')}>{t('Files')}</button>{t(', right-click a file or folder and choose')} <span class="text-fg">{t('Add to favorites')}</span>.
          </span>
        </div>
      {/if}
    </div>
  </section>

  {#if prefs.recents.length}
    <section aria-label={t('Recent')}>
      <h3 class="mb-3 flex items-center gap-2 text-sm font-medium text-fg-subtle"><Clock size={14} /> {t('Recently opened')}</h3>
      <ul class="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface-raised">
        {#each prefs.recents.slice(0, 10) as recent (recent.path)}
          <li>
            <button
              type="button"
              class="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-hover"
              onclick={() => openPath(recent.path, recent.name, 'directory')}
            >
              <FileIcon item={{ name: recent.name, type: 'directory' }} />
              <span class="min-w-0 flex-1">
                <span class="block truncate text-base text-fg">{recent.name}</span>
                <span class="block truncate font-mono text-xs text-fg-faint">{displayPath(recent.path)}</span>
              </span>
              <span class="shrink-0 text-xs text-fg-faint">{ago(recent.openedAt)}</span>
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</div>
