<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import { Activity, ArrowLeft, ArrowRight, Check, CircleAlert, Copy, EllipsisVertical, LogOut, Pencil, Plus, RefreshCw, Server, Settings2, Trash2 } from '@lucide/svelte';
  import { Avatar, ConfirmDialog, Menu, MenuItem, MenuSeparator } from '$lib/components/ui';
  import { profile } from '$lib/stores/profile.svelte';
  import { authUser } from '$lib/stores/auth.svelte';
  import ProfileModal from './ProfileModal.svelte';
  import InstanceDialog from './InstanceDialog.svelte';
  import Logo from './Logo.svelte';
  import { instanceRegistry } from '$lib/stores/instances.svelte';
  import { instancesApi } from '$lib/api/instances';
  import type { Instance } from '$lib/api/instances';
  import { toast } from '$lib/stores/toast.svelte';

  interface Props { onenter: () => void; onback?: () => void; }
  let { onenter, onback }: Props = $props();
  let settingsOpen = $state(false);
  let dialogOpen = $state(false);
  let editing = $state<Instance | null>(null);
  let refreshing = $state(false);
  let checkingHealth = $state<string | null>(null);
  let pendingDelete = $state<Instance | null>(null);
  let error = $state('');
  let copied = $state(false);
  const INSTALL = 'curl -fsSL https://raw.githubusercontent.com/arosyihuddin/toolsmith-mcp/main/install.sh | bash';

  onMount(async () => {
    refreshing = true;
    await instanceRegistry.load();
    error = instanceRegistry.error;
    refreshing = false;
    await instanceRegistry.checkAllHealth();
  });

  function select(instance: Instance) {
    instanceRegistry.setActive(instance.id);
    onenter();
  }

  function openCreate() { editing = null; dialogOpen = true; }
  function openEdit(instance: Instance) { editing = instance; dialogOpen = true; }

  async function saved(instance: Instance, created: boolean) {
    const hadActive = Boolean(instanceRegistry.activeId);
    dialogOpen = false;
    await instanceRegistry.load();
    toast.success(created ? 'Server terhubung' : 'Server disimpan', instance.name);
    if (created && !hadActive && instanceRegistry.active) onenter();
  }

  async function confirmRemove() {
    const instance = pendingDelete;
    if (!instance) return;
    pendingDelete = null;
    try {
      await instancesApi.remove(instance.id);
      await instanceRegistry.load();
      toast.success('Server dihapus', instance.name + ' tidak lagi terhubung ke console ini.');
    } catch (cause) {
      toast.error('Server tidak bisa dihapus', cause instanceof Error ? cause.message : 'Coba lagi.');
    }
  }

  async function checkHealth(instance: Instance) {
    checkingHealth = instance.id;
    try {
      const result = await instanceRegistry.checkHealth(instance.id);
      if (result.status === 'online') toast.success(instance.name + ' online', result.latencyMs + ' ms');
      else toast.info(instance.name + ' tidak merespons', result.error ?? 'Status: ' + result.status);
    } catch (cause) {
      toast.error('Cek koneksi gagal', cause instanceof Error ? cause.message : '');
    } finally {
      checkingHealth = null;
    }
  }

  async function copyInstall() {
    try { await navigator.clipboard.writeText(INSTALL); copied = true; setTimeout(() => (copied = false), 1600); } catch { /* ignore */ }
  }

  const statusLabel = (status: string) => (status === 'online' ? 'Online' : status === 'offline' ? 'Offline' : 'Belum dicek');
  const statusDot = (status: string) => (status === 'online' ? 'bg-success' : status === 'offline' ? 'bg-danger' : 'bg-fg-faint');
  const firstRun = $derived(!refreshing && instanceRegistry.items.length === 0);
</script>

<div class="flex h-full min-h-screen flex-col overflow-y-auto bg-surface text-fg">
  <header class="flex h-16 shrink-0 items-center justify-between gap-3 px-4 sm:px-6">
    <div class="flex items-center gap-2">
      {#if onback && instanceRegistry.active}
        <button type="button" class="flex h-9 w-9 items-center justify-center rounded-lg text-fg-subtle transition-colors hover:bg-surface-hover hover:text-fg" aria-label={t('Kembali')} title={t('Kembali')} onclick={onback}><ArrowLeft size={17} /></button>
      {/if}
      <Logo size={26} full />
    </div>
    <Menu align="right" width="w-52">
      {#snippet trigger({ toggle, open })}
        <button type="button" class="flex h-9 items-center gap-2 rounded-lg px-1.5 transition-colors hover:bg-surface-hover" aria-label={t('Akun')} aria-haspopup="menu" aria-expanded={open} onclick={toggle}>
          <Avatar name={authUser.account?.displayName ?? authUser.username ?? 'User'} color={profile.data?.avatarColor} />
          <span class="hidden max-w-40 truncate text-base text-fg-muted sm:inline">{authUser.account?.displayName ?? authUser.username}</span>
        </button>
      {/snippet}
      {#snippet children({ close })}
        <MenuItem onclick={() => { close(); settingsOpen = true; }}><Settings2 size={15} /> {t('Pengaturan')}</MenuItem>
        <MenuSeparator />
        <MenuItem tone="danger" onclick={() => { close(); window.dispatchEvent(new CustomEvent('toolsmith-console:logout')); }}><LogOut size={15} /> {t('Keluar')}</MenuItem>
      {/snippet}
    </Menu>
  </header>

  <main class="mx-auto w-full max-w-3xl flex-1 px-5 pb-16 pt-8 sm:pt-14">
    {#if firstRun}
      <!-- First visit (e.g. a new Google sign-up): explain how to connect a server. -->
      <h1 class="text-2xl font-semibold tracking-[-0.025em] sm:text-3xl">{t('Hubungkan server MCP pertama Anda')}</h1>
      <p class="mt-3 max-w-[60ch] text-md leading-7 text-fg-muted">{t('Console ini mengelola Toolsmith MCP yang berjalan di komputer Anda. Setelah terhubung, Anda bisa mengatur izin tool, menyetujui permintaan agent, dan membuka file serta terminal dari sini.')}</p>
      {#if error}<p role="alert" class="mt-6 flex items-center gap-2 rounded-xl border border-danger/25 bg-danger/5 px-3.5 py-2.5 text-sm text-danger"><CircleAlert size={15} />{t(error)}</p>{/if}
      <ol class="mt-10 space-y-8">
        <li class="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4">
          <span class="flex h-8 w-8 items-center justify-center rounded-full bg-field text-base font-semibold">1</span>
          <div>
            <h2 class="text-md font-semibold">{t('Pasang Toolsmith MCP di komputer Anda')}</h2>
            <p class="mt-1 text-base leading-6 text-fg-subtle">{t('Linux dengan systemd. Berjalan sebagai service milik user Anda, tanpa root.')}</p>
            <div class="mt-3 flex items-center gap-2 rounded-xl border border-line bg-surface-raised p-1.5 pl-3">
              <code class="min-w-0 flex-1 overflow-x-auto whitespace-nowrap py-1.5 font-mono text-sm text-fg">{INSTALL}</code>
              <button type="button" class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-button px-2.5 text-sm font-medium ring-1 ring-line transition hover:bg-surface-hover dark:ring-transparent" onclick={copyInstall}>
                {#if copied}<Check size={14} class="text-success" />{t('Tersalin')}{:else}<Copy size={14} />{t('Salin')}{/if}
              </button>
            </div>
          </div>
        </li>
        <li class="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4">
          <span class="flex h-8 w-8 items-center justify-center rounded-full bg-field text-base font-semibold">2</span>
          <div>
            <h2 class="text-md font-semibold">{t('Ambil alamat dan API token')}</h2>
            <p class="mt-1 text-base leading-6 text-fg-subtle">{t('Buka UI Toolsmith MCP yang dicetak installer (biasanya')} <code class="font-mono text-fg-muted">http://127.0.0.1:48765</code>{t('), selesaikan setup, lalu buka')} <span class="text-fg">{t('Ringkasan → API token → Tampilkan')}</span>.</p>
          </div>
        </li>
        <li class="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4">
          <span class="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-base font-semibold text-accent-fg">3</span>
          <div>
            <h2 class="text-md font-semibold">{t('Hubungkan di sini')}</h2>
            <p class="mt-1 text-base leading-6 text-fg-subtle">{t('Console menguji koneksinya sebelum menyimpan.')}</p>
            <button type="button" class="mt-3 inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-md font-medium text-accent-fg transition hover:bg-accent-hover" onclick={openCreate}><Plus size={16} /> {t('Hubungkan server')}</button>
          </div>
        </li>
      </ol>
    {:else}
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold tracking-[-0.025em] sm:text-3xl">{t('Pilih server')}</h1>
          <p class="mt-2 text-md text-fg-muted">{t('Server Toolsmith MCP yang terhubung ke akun Anda.')}</p>
        </div>
        <button type="button" class="inline-flex h-9 items-center gap-2 rounded-lg bg-button px-3 text-base font-medium ring-1 ring-line transition hover:bg-surface-hover dark:ring-transparent" onclick={openCreate}><Plus size={15} /> {t('Tambah server')}</button>
      </div>
      {#if error}<p role="alert" class="mt-6 flex items-center gap-2 rounded-xl border border-danger/25 bg-danger/5 px-3.5 py-2.5 text-sm text-danger"><CircleAlert size={15} />{t(error)}<button class="ml-auto inline-flex items-center gap-1 underline" onclick={async () => { await instanceRegistry.load(); error = instanceRegistry.error; }}><RefreshCw size={13} />{t('Coba lagi')}</button></p>{/if}

      <ul class="mt-8 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface-raised">
        {#if refreshing && !instanceRegistry.items.length}
          {#each [1, 2] as n (n)}<li class="flex items-center gap-4 px-4 py-4"><div class="h-10 w-10 animate-pulse rounded-xl bg-field"></div><div class="flex-1 space-y-2"><div class="h-3.5 w-40 animate-pulse rounded bg-field"></div><div class="h-3 w-56 animate-pulse rounded bg-field"></div></div></li>{/each}
        {/if}
        {#each instanceRegistry.items as instance (instance.id)}
          {@const active = instanceRegistry.activeId === instance.id}
          <li class="group flex items-center gap-3 px-3 py-3 transition-colors hover:bg-surface-hover sm:gap-4 sm:px-4">
            <button type="button" class="flex min-w-0 flex-1 items-center gap-3 text-left sm:gap-4" onclick={() => select(instance)}>
              <span class="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-field text-fg-muted">
                <Server size={18} />
                <span class={['absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-surface-raised', statusDot(instance.status)]}></span>
              </span>
              <span class="min-w-0 flex-1">
                <span class="flex items-center gap-2">
                  <span class="truncate text-md font-medium">{instance.name}</span>
                  {#if active}<span class="rounded-md bg-accent/10 px-1.5 py-0.5 text-xs font-medium text-accent-link">{t('Dipakai')}</span>{/if}
                </span>
                <span class="mt-0.5 flex min-w-0 items-center gap-2 text-sm text-fg-subtle">
                  <span class="truncate font-mono">{instance.baseUrl}</span>
                  <span class="hidden shrink-0 text-fg-faint sm:inline">{statusLabel(instance.status)}{instance.version ? t(' · v') + instance.version : ''}</span>
                </span>
              </span>
              <ArrowRight size={16} class="shrink-0 text-fg-faint opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
            <Menu align="right" width="w-48">
              {#snippet trigger({ toggle, open })}
                <button type="button" class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-subtle transition hover:bg-surface-active hover:text-fg" aria-label={t('Aksi untuk ') + instance.name} aria-haspopup="menu" aria-expanded={open} onclick={toggle}><EllipsisVertical size={16} /></button>
              {/snippet}
              {#snippet children({ close })}
                <MenuItem disabled={checkingHealth === instance.id} onclick={() => { close(); void checkHealth(instance); }}><Activity size={15} />{checkingHealth === instance.id ? t('Mengecek…') : t('Cek koneksi')}</MenuItem>
                <MenuItem onclick={() => { close(); openEdit(instance); }}><Pencil size={15} /> {t('Ubah')}</MenuItem>
                <MenuSeparator />
                <MenuItem tone="danger" onclick={() => { close(); pendingDelete = instance; }}><Trash2 size={15} /> {t('Hapus')}</MenuItem>
              {/snippet}
            </Menu>
          </li>
        {/each}
      </ul>
      <p class="mt-4 text-sm leading-5 text-fg-faint">{t('Token server disimpan di console dan tidak ditampilkan kembali. Menghapus server di sini tidak mengubah server itu sendiri.')}</p>
    {/if}
  </main>
</div>

<ProfileModal open={settingsOpen} initialSection="profile" onclose={() => (settingsOpen = false)} />
<InstanceDialog open={dialogOpen} instance={editing} onclose={() => (dialogOpen = false)} onsaved={saved} />
<ConfirmDialog open={Boolean(pendingDelete)} title={t('Hapus server?')} description={pendingDelete ? t('"{name}" tidak lagi terhubung ke console ini. Server-nya sendiri tidak berubah.', { name: pendingDelete.name }) : ''} confirmLabel={t('Hapus')} destructive onconfirm={confirmRemove} oncancel={() => (pendingDelete = null)} />
