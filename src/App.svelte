<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolveRoute, routeInMode } from '$lib/routes';
  import { consoleMode } from '$lib/stores/mode.svelte';
  import AppShell from '$lib/components/layout/AppShell.svelte';
  import InstancePicker from '$lib/components/layout/InstancePicker.svelte';
  import Sidebar from '$lib/components/layout/Sidebar.svelte';
  import Topbar from '$lib/components/layout/Topbar.svelte';
  import { dashboard } from '$lib/stores/dashboard.svelte';
  import { instanceRegistry } from '$lib/stores/instances.svelte';
  import { profile } from '$lib/stores/profile.svelte';
  import { authUser, type AuthStatus } from '$lib/stores/auth.svelte';
  import { toast } from '$lib/stores/toast.svelte';
  import { router } from '$lib/stores/router.svelte';
  import { theme } from '$lib/stores/theme.svelte';
  import { ui } from '$lib/stores/ui.svelte';
  import Overview from './pages/Overview.svelte';
  import InstallGuide from './pages/InstallGuide.svelte';
  import Logs from './pages/Logs.svelte';
  import Tunnels from './pages/Tunnels.svelte';
  import Processes from './pages/Processes.svelte';
  import { browser } from './features/workspace/browser.svelte';
  import FavoritesView from './features/workspace/FavoritesView.svelte';
  import FilesView from './features/workspace/FilesView.svelte';
  import { prefs } from './features/workspace/preferences.svelte';
  import EditorView from './features/workspace/EditorView.svelte';
  import TerminalPage from './pages/Terminal.svelte';
  import Tools from './pages/Tools.svelte';
  import Upstream from './pages/Upstream.svelte';
  import Approvals from './pages/Approvals.svelte';
  import Credentials from './pages/Credentials.svelte';
  import RemoteDesktop from './pages/RemoteDesktop.svelte';
  import Projects from './pages/Projects.svelte';
  import Skills from './pages/Skills.svelte';
  import Shortcuts from './pages/Shortcuts.svelte';
  import ServerServices from './pages/ServerServices.svelte';
  import ServerLogs from './pages/ServerLogs.svelte';
  import ServerResources from './pages/ServerResources.svelte';
  import ServerPorts from './pages/ServerPorts.svelte';
  import ServerSchedule from './pages/ServerSchedule.svelte';
  import ServerDisk from './pages/ServerDisk.svelte';
  import ServerSecurity from './pages/ServerSecurity.svelte';
  import GlobalApprovalNotifications from './features/approvals/GlobalApprovalNotifications.svelte';
  import ToastViewport from '$lib/components/ui/ToastViewport.svelte';
  import WorkspaceOverlays from './features/workspace/WorkspaceOverlays.svelte';


  import AuthPage from './pages/AuthPage.svelte';
  import Landing from './pages/Landing.svelte';
  let appReady = $state(false);
  let authenticated = $state(false);
  // Paths: "/" is only the landing page, "/login" the sign-in page, everything
  // else (/overview, /tools, …) the console. Signed-out visitors to the console
  // go to /login?next=<path> and come back there after signing in.
  type Screen = 'landing' | 'login' | 'app';
  const screenFor = (path: string): Screen => {
    const normalized = path.replace(/\/+$/, '') || '/';
    return normalized === '/' || normalized === '/welcome' ? 'landing' : normalized === '/login' ? 'login' : 'app';
  };
  let screen = $state<Screen>(typeof location !== 'undefined' ? screenFor(location.pathname) : 'landing');
  function setPath(path: string, replace = false) {
    const target = new URL(path, location.origin);
    screen = screenFor(target.pathname);
    if (screen === 'app') router.current = resolveRoute(target.pathname);
    void goto(target.pathname + target.search, { replaceState: replace, keepFocus: true, noScroll: replace });
  }
  // Only same-site console paths are accepted as ?next=.
  function nextPath() {
    const next = new URLSearchParams(location.search).get('next') ?? '';
    return next.startsWith('/') && !next.startsWith('//') && screenFor(next.split('?')[0]) === 'app' ? next : '/overview';
  }
  $effect(() => {
    if (!appReady) return;
    if (!authenticated && screen === 'app') setPath('/login?next=' + encodeURIComponent(location.pathname + location.search), true);
    else if (authenticated && screen === 'login') setPath(nextPath(), true);
  });
  let showInstancePicker = $state(false);
  let stopDashboardEvents: (() => void) | undefined;
  let loadingInstanceData = false;

  onMount(() => {
    ui.init();
    // Result of linking a Google account from Settings (see /control/v1/auth/google/callback).
    const params = new URLSearchParams(location.search);
    const linkError = params.get('google_link_error');
    if (params.get('google') === 'linked') toast.success('Akun Google ditautkan', 'Sekarang Anda bisa masuk dengan Google.');
    else if (linkError) toast.error('Akun Google tidak ditautkan', linkError === 'google_in_use' ? 'Akun Google itu sudah dipakai oleh akun Toolsmith lain.' : linkError === 'cancelled' ? 'Penautan dibatalkan.' : 'Coba lagi dari Pengaturan.');
    if (params.has('google') || linkError) {
      params.delete('google');
      params.delete('google_link_error');
      history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : ''));
    }
    const stopRouter = router.init();
    const onPopState = () => (screen = screenFor(location.pathname));
    window.addEventListener('popstate', onPopState);
    theme.init();
    const onLogout = async () => {
      try {
        await fetch('/control/v1/auth/logout', { method: 'POST' });
      } catch (error) {
        console.error('Logout request failed:', error);
      }
      authenticated = false;
      authUser.clear();
      showInstancePicker = false;
      stopDashboardEvents?.();
      stopDashboardEvents = undefined;
      setPath('/login', true);
    };
    const onAuthRequired = () => {
      authenticated = false;
      authUser.clear();
      showInstancePicker = false;
      stopDashboardEvents?.();
      stopDashboardEvents = undefined;
    };
    const onShowInstancePicker = () => { showInstancePicker = true; };
    const onInstanceChange = () => {
      if (loadingInstanceData) return;
      if (router.current === 'overview' || router.current === 'server-resources') void dashboard.refresh();
      if (router.inWorkspace) void prefs.reload();
      void profile.load();
    };
    window.addEventListener('toolsmith-console:instance-change', onInstanceChange);
    window.addEventListener('toolsmith-console:show-instance-picker', onShowInstancePicker);
    window.addEventListener('toolsmith-console:auth-required', onAuthRequired);
    window.addEventListener('toolsmith-console:logout', onLogout);
    void fetch('/control/v1/auth/status')
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('Unable to check login status')))
      .then(async (status: AuthStatus) => {
        authenticated = status.authenticated;
        authUser.setStatus(status);
        if (authenticated) {
          loadingInstanceData = true;
          await instanceRegistry.load();
          void consoleMode.migrateLegacy();
          loadingInstanceData = false;
          if (!instanceRegistry.active) showInstancePicker = true;
          await profile.load();
        }
      })
      .catch((error) => console.error('Authentication status check failed:', error))
      .finally(() => { appReady = true; });
    return () => {
      stopRouter();
      stopDashboardEvents?.();
      window.removeEventListener('toolsmith-console:instance-change', onInstanceChange);
      window.removeEventListener('toolsmith-console:show-instance-picker', onShowInstancePicker);
      window.removeEventListener('toolsmith-console:logout', onLogout);
      window.removeEventListener('toolsmith-console:auth-required', onAuthRequired);
      window.removeEventListener('popstate', onPopState);
    };
  });

  // Each mode has its own pages: a route from the other mode (an old link, a
  // bookmark, switching instance) goes to the home page of the current mode.
  $effect(() => {
    if (!authenticated || !instanceRegistry.active || screen !== 'app') return;
    const mode = consoleMode.current;
    if (!routeInMode(router.current, mode)) router.navigate(mode === 'server' ? 'server-services' : 'overview');
  });

  // Overview and Server Resources consume live dashboard events; other pages avoid a background SSE stream.
  $effect(() => {
    const activeInstance = instanceRegistry.active;
    if (!authenticated || !activeInstance || (router.current !== 'overview' && router.current !== 'server-resources')) return;
    const stop = dashboard.connect();
    stopDashboardEvents = stop;
    void dashboard.refresh();
    return () => {
      stop();
      if (stopDashboardEvents === stop) stopDashboardEvents = undefined;
    };
  });

  // Keep the selected runtime's health current whenever the user enters or changes pages.
  // The registry is the single source of truth for instance status across the UI.
  $effect(() => {
    const activeId = instanceRegistry.activeId;
    const currentRoute = router.current;
    if (!authenticated || !activeId || !currentRoute) return;
    void instanceRegistry.checkHealth(activeId).catch(() => {});
  });

  // Workspace preferences are loaded only when entering a workspace route.
  $effect(() => {
    if (authenticated && instanceRegistry.active && router.inWorkspace) void prefs.init();
  });

  // The Files view owns its listing (browser store); reload whenever it is shown.
  $effect(() => {
    if (router.current === 'workspace-files') void browser.refresh();
  });

  async function handleAuthenticated() {
    const response = await fetch('/control/v1/auth/status');
    if (response.ok) {
      authUser.setStatus(await response.json() as AuthStatus);
    }
    authenticated = true;
    if (screen !== 'app') setPath(nextPath(), true);
    loadingInstanceData = true;
    await instanceRegistry.load();
    void consoleMode.migrateLegacy();
    loadingInstanceData = false;
    if (!instanceRegistry.active) showInstancePicker = true;
    await profile.load();
  }
</script>

{#if !appReady}
  <div class="flex h-full min-h-screen items-center justify-center bg-canvas p-6"><div class="w-full max-w-3xl space-y-4" aria-label={t('Loading application')} aria-busy="true"><div class="h-8 w-48 animate-pulse rounded bg-surface-active/70"></div><div class="grid grid-cols-1 gap-3 sm:grid-cols-3"><div class="h-24 animate-pulse rounded-xl bg-surface-active/70"></div><div class="h-24 animate-pulse rounded-xl bg-surface-active/70"></div><div class="h-24 animate-pulse rounded-xl bg-surface-active/70"></div></div><div class="h-56 animate-pulse rounded-xl bg-surface-active/70"></div></div></div>
{:else if screen === 'landing'}
  <Landing signedIn={authenticated} onlogin={() => setPath(authenticated ? '/overview' : '/login')} />
{:else if !authenticated || screen === 'login'}
  <AuthPage onAuthenticated={handleAuthenticated} onback={() => setPath('/')} />
{:else if showInstancePicker || !instanceRegistry.active}
  <InstancePicker onback={() => { showInstancePicker = false; }} onenter={() => { showInstancePicker = false; if (router.current === 'overview') void dashboard.refresh(); if (router.inWorkspace) void prefs.reload(); void profile.load(); }} />
{:else}
{#snippet sidebar()}
  <Sidebar />
{/snippet}

{#snippet header()}
  <Topbar />
{/snippet}

<AppShell
    fill={router.current === 'terminal' || router.current === 'workspace-files' || router.current === 'workspace-editor' || router.current === 'skills' || router.current === 'projects' || router.current === 'server-logs'}
    compactFill={router.current === 'terminal' || router.current === 'skills' || router.current === 'projects' || router.current === 'server-logs'}
    {sidebar}
    {header}
  >
    {#if router.current === 'overview'}
      <Overview />
    {:else if router.current === 'install'}
      <InstallGuide />
    {:else if router.current === 'tools'}
      <Tools />
    {:else if router.current === 'upstream'}
      <Upstream />
    {:else if router.current === 'approvals'}
      <Approvals />
    {:else if router.current === 'credentials'}
      <Credentials />
    {:else if router.current === 'projects'}
      <Projects />
    {:else if router.current === 'skills'}
      <Skills />
    {:else if router.current === 'shortcuts'}
      <Shortcuts />
    {:else if router.current === 'remote-desktop'}
      <RemoteDesktop />
  {:else if router.current === 'terminal'}
    <TerminalPage />
  {:else if router.current === 'logs'}
    <Logs />
  {:else if router.current === 'tunnels'}
    <Tunnels />
  {:else if router.current === 'processes'}
    <Processes />
  {:else if router.current === 'server-services'}
    <ServerServices />
  {:else if router.current === 'server-logs'}
    <ServerLogs />
  {:else if router.current === 'server-resources'}
    <ServerResources />
  {:else if router.current === 'server-ports'}
    <ServerPorts />
  {:else if router.current === 'server-schedule'}
    <ServerSchedule />
  {:else if router.current === 'server-disk'}
    <ServerDisk />
  {:else if router.current === 'server-security'}
    <ServerSecurity />
  {:else if router.current === 'workspace-files'}
    <FilesView />
  {:else if router.current === 'workspace-favorites'}
    <FavoritesView />
  {:else if router.inWorkspace}
    <EditorView />
    {/if}
  </AppShell>
{/if}
{#if authenticated && instanceRegistry.active}
  <GlobalApprovalNotifications />
{/if}
<ToastViewport />
<WorkspaceOverlays />
