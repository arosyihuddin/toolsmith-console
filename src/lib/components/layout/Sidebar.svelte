<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { ChevronDown, Folder, PanelLeft, Server } from '@lucide/svelte';
  import { isServerRoute, mainNav, routes, serverNav, serverPages, workspaceNav } from '$lib/routes';
  import { consoleMode } from '$lib/stores/mode.svelte';
  import { approvals } from '$features/approvals/approvals.svelte';
  import { router } from '$lib/stores/router.svelte';
  import { ui } from '$lib/stores/ui.svelte';
  import SidebarItem from './SidebarItem.svelte';
  import Logo from './Logo.svelte';

  let workspaceOpen = $state(false);
  let serverOpen = $state(false);
  const inServerPage = $derived(isServerRoute(router.current));
  const collapsed = $derived(ui.sidebarCollapsed);
  const nav = $derived(consoleMode.isServer ? serverNav : mainNav);

  // Keep the Workspace section expanded when the current route is one of its submenus,
  // including after a full page refresh restores the route from the URL.
  $effect(() => {
    if (router.inWorkspace) workspaceOpen = true;
  });
  $effect(() => {
    if (inServerPage) serverOpen = true;
  });

  // On small screens the sidebar is a drawer: close it after navigating.
  $effect(() => {
    void router.current;
    ui.mobileNavOpen = false;
  });

  function onServerClick() {
    if (collapsed && window.matchMedia('(min-width: 768px)').matches) router.navigate('server-services');
    else serverOpen = !serverOpen;
  }

  function onWorkspaceClick() {
    if (collapsed && window.matchMedia('(min-width: 768px)').matches) router.navigate('workspace-files');
    else workspaceOpen = !workspaceOpen;
  }
</script>

<svelte:window onkeydown={(event) => { if (event.key === 'Escape' && ui.mobileNavOpen) ui.mobileNavOpen = false; }} />

{#if ui.mobileNavOpen}
  <button
    type="button"
    class="fixed inset-0 z-30 bg-black/50 backdrop-blur-[1px] md:hidden"
    aria-label={t('Close navigation')}
    onclick={() => (ui.mobileNavOpen = false)}
  ></button>
{/if}

<aside
  class={[
    'fixed inset-y-0 left-0 z-40 flex w-[min(84vw,256px)] shrink-0 flex-col bg-canvas transition-transform duration-200 ease-out md:relative md:z-auto md:translate-x-0 md:transition-[width]',
    ui.mobileNavOpen ? 'translate-x-0 shadow-pop' : '-translate-x-full',
    collapsed ? 'md:w-14' : 'md:w-56',
  ]}
>
  <div class="flex h-12 shrink-0 items-center justify-between px-3">
    {#if collapsed}
      <div class="mx-auto hidden h-7 w-7 items-center justify-center overflow-hidden md:flex" aria-hidden="true">
        <Logo size={28} />
      </div>
    {/if}
    <div class={['flex min-w-0 items-center gap-2.5', collapsed && 'md:hidden']}>
      <Logo size={24} full />
      <span class="shrink-0 rounded bg-surface-active px-1.5 py-0.5 font-mono text-[10px] leading-none text-fg-subtle" title={t("Toolsmith Console v") + __CONSOLE_VERSION__}>{t('v{v0}', { v0: __CONSOLE_VERSION__ })}</span>
    </div>
  </div>

  <nav class="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pt-2" aria-label={t('Main')}>
    {#each nav as id (id)}
      {@const route = routes[id]}
      <SidebarItem
        href={route.path}
        icon={route.icon}
        label={t(route.title)}
        active={router.current === id}
        {collapsed}
        badge={id === 'approvals' ? approvals.pending.length : 0}
        onclick={(event) => router.link(event, id)}
      />
    {/each}

    {#if !consoleMode.isServer}
      <div class="pt-1">
        <button
          type="button"
          class={[
            'flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-base transition-colors',
            collapsed && 'md:justify-center md:px-0',
            inServerPage && (collapsed || !serverOpen) ? 'bg-surface-active font-medium text-fg' : 'text-fg-muted hover:bg-surface-hover hover:text-fg',
          ]}
          onclick={onServerClick}
          aria-expanded={serverOpen}
          title={collapsed ? t('Server') : undefined}
        >
          <Server size={16} strokeWidth={1.8} class="shrink-0" />
          <span class={['truncate', collapsed && 'md:hidden']}>{t('Server')}</span>
          <ChevronDown size={13} strokeWidth={1.8} class={['ml-auto transition-transform', !serverOpen && '-rotate-90', collapsed && 'md:hidden']} />
        </button>
        {#if serverOpen}
          <div class={['ml-[17px] mt-0.5 space-y-0.5 border-l border-line pl-2', collapsed && 'md:hidden']}>
            {#each serverPages as id (id)}
              {@const route = routes[id]}
              <SidebarItem nested href={route.path} icon={route.icon} label={t(route.title)} active={router.current === id} onclick={(event) => router.link(event, id)} />
            {/each}
          </div>
        {/if}
      </div>
    {/if}

    <div class="pt-1">
      <button
        type="button"
        class={[
          'flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-base transition-colors',
          collapsed && 'md:justify-center md:px-0',
          router.inWorkspace && (collapsed || !workspaceOpen) ? 'bg-surface-active font-medium text-fg' : 'text-fg-muted hover:bg-surface-hover hover:text-fg',
        ]}
        onclick={onWorkspaceClick}
        aria-expanded={workspaceOpen}
        title={collapsed ? t('Workspace') : undefined}
      >
        <Folder size={16} strokeWidth={1.8} class="shrink-0" />
        <span class={['truncate', collapsed && 'md:hidden']}>{t('Workspace')}</span>
        <ChevronDown size={13} strokeWidth={1.8} class={['ml-auto transition-transform', !workspaceOpen && '-rotate-90', collapsed && 'md:hidden']} />
      </button>
      {#if workspaceOpen}
        <div class={['ml-[17px] mt-0.5 space-y-0.5 border-l border-line pl-2', collapsed && 'md:hidden']}>
          {#each workspaceNav as id (id)}
            {@const route = routes[id]}
            <SidebarItem
              nested
              href={route.path}
              icon={route.icon}
              label={t(route.title)}
              active={router.current === id}
              onclick={(event) => router.link(event, id)}
            />
          {/each}
        </div>
      {/if}
    </div>
  </nav>

  <div class="shrink-0 border-t border-line p-2">
    <button type="button" class="flex h-9 w-full items-center justify-center gap-2 rounded-md text-fg-faint transition-colors hover:bg-surface hover:text-fg" onclick={() => ui.toggleSidebar()} aria-label={collapsed ? t('Expand sidebar') : t('Collapse sidebar')} title={collapsed ? t('Expand sidebar') : t('Collapse sidebar')}>
      <PanelLeft size={16} strokeWidth={1.8} />
      {#if !collapsed}<span class="text-xs font-medium">{t('Collapse sidebar')}</span>{/if}
    </button>
  </div>
</aside>
