<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import ProfileCard from './ProfileCard.svelte';
  import NotificationCenter from './NotificationCenter.svelte';
  import { ChevronRight, Menu } from '@lucide/svelte';
  import { router } from '$lib/stores/router.svelte';
  import { ui } from '$lib/stores/ui.svelte';
</script>

<header class="flex h-12 shrink-0 items-center justify-between gap-3 bg-canvas px-3 sm:px-4">
  <div class="flex min-w-0 items-center gap-2">
    <button
      type="button"
      class="-ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-surface-hover hover:text-fg md:hidden"
      aria-label={t('Buka navigasi')}
      aria-expanded={ui.mobileNavOpen}
      onclick={() => (ui.mobileNavOpen = true)}
    ><Menu size={18} /></button>
    <nav aria-label={t('Breadcrumb')} class="flex min-w-0 items-center gap-1.5 text-md">
      {#if router.inWorkspace}
        <span class="text-fg-subtle">{t('Workspace')}</span>
        <ChevronRight size={14} class="shrink-0 text-fg-faint" />
      {/if}
      <h1 class="truncate font-semibold tracking-[-0.01em] text-fg">{t(router.title)}</h1>
    </nav>
  </div>
  <div class="flex shrink-0 items-center gap-2">
    <NotificationCenter />
    <ProfileCard compact placement="bottom" />
  </div>
</header>
