<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { Check, Code2, Info, Keyboard, Languages, LayoutDashboard, LockKeyhole, Moon, Network, Server, Settings2, Sun, UserRound, KeyRound, Eye, EyeOff, Pencil } from '@lucide/svelte';
  import { consoleMode, type ConsoleMode } from '$lib/stores/mode.svelte';
  import { i18n, type LangPref } from '$lib/i18n/index.svelte';
  import { router } from '$lib/stores/router.svelte';
  import { instanceRegistry } from '$lib/stores/instances.svelte';
  import { Avatar, Button, Modal, ListSkeleton, OptionDropdown } from '$lib/components/ui';
  import { profile } from '$lib/stores/profile.svelte';
  import { authUser } from '$lib/stores/auth.svelte';
  import { theme } from '$lib/stores/theme.svelte';
  import { accountApi, rootCommandsApi, type RootCommandConfig } from '$lib/api';
  import InstancesManager from './InstancesManager.svelte';
  import AboutSection from './AboutSection.svelte';
  import ServerActionsSettings from '../../../features/server/ServerActionsSettings.svelte';

  interface Props { open: boolean; onclose: () => void; initialSection?: 'profile' | 'general' | 'editor' | 'instances' | 'sudo' | 'server' | 'about'; }
  let { open, onclose, initialSection = 'profile' }: Props = $props();
  type Section = 'profile' | 'general' | 'editor' | 'instances' | 'sudo' | 'server' | 'about';
  let section = $state<Section>('profile');
  let editNameOpen = $state(false);
  let displayNameDraft = $state('');
  let displayNameError = $state('');
  let saving = $state(false);
  let sudoConfig = $state<RootCommandConfig | null>(null);
  let sudoPassword = $state('');
  let sudoLoading = $state(false);
  let sudoSaving = $state(false);
  let sudoError = $state('');
  let sudoSaved = $state(false);
  let showSudoPassword = $state(false);
  let currentPassword = $state('');
  let newPassword = $state('');
  let confirmNewPassword = $state('');
  let passwordModalOpen = $state(false);
  let passwordStep = $state<'token' | 'password'>('token');
  let recoveryToken = $state('');
  let recoveryChallenge = $state('');
  let passwordSaving = $state(false);
  let showRecoveryToken = $state(false);
  let passwordError = $state('');
  let passwordSaved = $state(false);
  let googleBusy = $state(false);
  let googleError = $state('');
  function setMode(mode: ConsoleMode) {
    if (consoleMode.current === mode) return;
    void consoleMode.set(mode);
    // Land on the home page of the new mode; App keeps other routes in their mode.
    router.navigate(mode === 'server' ? 'server-services' : 'overview');
  }
  async function unlinkGoogle() {
    googleBusy = true; googleError = '';
    try { await accountApi.unlinkGoogle(); await authUser.refresh(); }
    catch (cause) { googleError = cause instanceof Error ? cause.message : 'Gagal memutus akun Google.'; }
    finally { googleBusy = false; }
  }
  async function loadSudoConfig() {
    sudoLoading = true; sudoError = '';
    try { sudoConfig = await rootCommandsApi.get(); }
    catch (cause) { sudoError = cause instanceof Error ? cause.message : 'Gagal memuat konfigurasi sudo.'; }
    finally { sudoLoading = false; }
  }
  async function saveSudoPassword() {
    if (!sudoPassword || sudoSaving) return;
    sudoSaving = true; sudoError = ''; sudoSaved = false;
    try { sudoConfig = await rootCommandsApi.savePassword({ password: sudoPassword }); sudoPassword = ''; sudoSaved = true; }
    catch (cause) { sudoError = cause instanceof Error ? cause.message : 'Gagal menyimpan password sudo.'; }
    finally { sudoSaving = false; }
  }
  async function clearSudoPassword() {
    if (sudoSaving || !sudoConfig?.passwordConfigured) return;
    sudoSaving = true; sudoError = ''; sudoSaved = false;
    try { sudoConfig = await rootCommandsApi.savePassword({ clearPassword: true }); sudoPassword = ''; sudoSaved = true; }
    catch (cause) { sudoError = cause instanceof Error ? cause.message : 'Gagal menghapus password sudo.'; }
    finally { sudoSaving = false; }
  }
  async function verifyPasswordRecovery() {
    if (passwordSaving || !recoveryToken.trim()) return;
    passwordSaving = true; passwordError = '';
    try {
      const response = await fetch('/control/v1/auth/recovery/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ token: recoveryToken.trim() }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error?.message ?? 'Recovery token tidak valid.');
      recoveryChallenge = result.challenge; recoveryToken = ''; passwordStep = 'password';
      currentPassword = ''; newPassword = ''; confirmNewPassword = '';
    } catch (cause) { passwordError = cause instanceof Error ? cause.message : 'Recovery token tidak valid.'; }
    finally { passwordSaving = false; }
  }
  // Each user changes their own password with the current one. Accounts created
  // with Google have no password yet and set a first one without it.
  const hasPassword = $derived(authUser.account?.hasPassword ?? true);
  async function changePassword() {
    if (passwordSaving) return;
    passwordError = ''; passwordSaved = false;
    if (newPassword.length < 8) { passwordError = 'Password baru minimal 8 karakter.'; return; }
    if (newPassword !== confirmNewPassword) { passwordError = 'Konfirmasi password baru tidak cocok.'; return; }
    if (hasPassword && currentPassword === newPassword) { passwordError = 'Password baru harus berbeda dari password saat ini.'; return; }
    passwordSaving = true;
    try {
      await accountApi.changePassword({ currentPassword: hasPassword ? currentPassword : '', newPassword });
      void authUser.refresh();
      currentPassword = ''; newPassword = ''; confirmNewPassword = ''; recoveryChallenge = '';
      passwordModalOpen = false; passwordStep = 'token'; passwordSaved = true;
    } catch (cause) { passwordError = cause instanceof Error ? cause.message : 'Gagal mengubah password.'; }
    finally { passwordSaving = false; }
  }
  function openPasswordModal() {
    passwordError = ''; passwordSaved = false; recoveryToken = ''; recoveryChallenge = '';
    currentPassword = ''; newPassword = ''; confirmNewPassword = ''; passwordStep = 'password'; passwordModalOpen = true;
  }
  $effect(() => {
    if (!open) return;
    section = initialSection;
  });
  function openDisplayNameEditor() {
    displayNameDraft = profile.data?.displayName ?? 'User';
    displayNameError = '';
    editNameOpen = true;
  }
  async function saveDisplayName() {
    const displayName = displayNameDraft.trim();
    if (!displayName) {
      displayNameError = 'Nama tampilan tidak boleh kosong.';
      return;
    }
    if (saving) return;
    saving = true;
    displayNameError = '';
    const message = await profile.save({ displayName });
    saving = false;
    if (message) displayNameError = message;
    else editNameOpen = false;
  }
  const sections = [
    { id: 'profile' as const, label: 'Profile', icon: UserRound },
    { id: 'general' as const, label: 'Umum', icon: Settings2 },
    { id: 'editor' as const, label: 'Editor', icon: Code2 },
    { id: 'instances' as const, label: 'Instances', icon: Network },
    { id: 'sudo' as const, label: 'Sudo', icon: KeyRound },
    { id: 'server' as const, label: 'Server', icon: Server },
    { id: 'about' as const, label: 'Tentang', icon: Info },
  ];
  $effect(() => { if (open && section === 'sudo') void loadSudoConfig(); });
  const shortcuts = [
    { action: 'Save file', keys: ['Ctrl / ⌘', 'S'] },
    { action: 'Save all files', keys: ['Ctrl / ⌘', 'Shift', 'S'] },
    { action: 'Close active tab', keys: ['Ctrl / ⌘', 'W'] },
    { action: 'Next / previous tab', keys: ['Ctrl / ⌘', 'Tab / Shift+Tab'] },
    { action: 'Search files / commands', keys: ['Ctrl / ⌘', 'P'] },
    { action: 'Rename selected item', keys: ['F2'] },
    { action: 'Delete selected item', keys: ['Delete'] },
    { action: 'Close dialog / picker', keys: ['Esc'] },
  ];
</script>

<Modal {open} title={t('Settings')} width="max-w-3xl" height="h-[min(70vh,600px)]" {onclose}>
  <div class="flex h-full min-h-0 flex-col sm:flex-row">
    <aside class="w-full shrink-0 border-b border-line sm:w-44 sm:border-b-0 sm:border-r">
      <nav class="flex gap-1 overflow-x-auto p-2 sm:flex-col sm:p-2.5" aria-label={t('Settings sections')}>
        {#each sections as item (item.id)}
          <button type="button" class={['flex min-w-0 flex-1 items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors sm:flex-none', section === item.id ? 'bg-surface-active text-fg font-medium' : 'text-fg-subtle hover:bg-surface-hover hover:text-fg']} aria-current={section === item.id ? 'page' : undefined} onclick={() => (section = item.id)}>
            <item.icon size={15} class="shrink-0" />{t(item.label)}
          </button>
        {/each}
      </nav>
    </aside>

    <section class="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
      {#if section === 'profile'}
        <div class="mb-5"><h4 class="text-sm font-semibold">{t('Profile')}</h4><p class="mt-1 text-xs text-fg-subtle">{t('Informasi profil akun yang sedang login.')}</p></div>
        <div class="flex items-center gap-3 py-2">
          <Avatar name={profile.data?.displayName ?? 'User'} color={profile.data?.avatarColor} size="lg" />
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium text-fg">{profile.data?.displayName ?? t('User')}</p>
            <p class="mt-0.5 truncate text-xs text-fg-subtle">@{authUser.username ?? t('User')}</p>
          </div>
          <button type="button" class="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-surface-hover hover:text-fg" aria-label={t('Edit display name')} title={t('Edit display name')} onclick={openDisplayNameEditor}><Pencil size={15}/></button>
        </div>
        <div class="mt-5 border-t border-line pt-4">
          <div class="flex items-center gap-3"><LockKeyhole size={17} class="text-fg-subtle"/><div class="min-w-0 flex-1"><p class="text-sm font-medium">{t('Password')}</p><p class="mt-0.5 text-xs text-fg-subtle">{hasPassword ? t('Masuk dengan username dan password.') : t('Akun ini dibuat dengan Google. Buat password supaya bisa masuk tanpa Google.')}</p></div><Button size="sm" variant="secondary" onclick={openPasswordModal}>{hasPassword ? t('Ganti') : t('Buat password')}</Button></div>
          {#if passwordSaved}<p class="mt-3 text-sm text-success" role="status">{t('Password berhasil disimpan.')}</p>{/if}
        </div>
        {#if authUser.googleEnabled || authUser.account?.googleLinked}
          <div class="mt-4 border-t border-line pt-4">
            <div class="flex items-center gap-3">
              <svg viewBox="0 0 48 48" width="17" height="17" aria-hidden="true" class="shrink-0"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
              <div class="min-w-0 flex-1">
                <p class="text-sm font-medium">{t('Akun Google')}</p>
                <p class="mt-0.5 truncate text-xs text-fg-subtle">{authUser.account?.googleLinked ? (authUser.account.email ?? t('Tertaut')) : t('Tautkan supaya bisa masuk dengan Google.')}</p>
              </div>
              {#if authUser.account?.googleLinked}
                <Button size="sm" variant="secondary" disabled={googleBusy || !hasPassword} title={hasPassword ? undefined : t('Buat password dulu supaya akun tetap bisa dimasuki.')} onclick={() => void unlinkGoogle()}>{t('Putuskan')}</Button>
              {:else}
                <Button size="sm" variant="secondary" disabled={googleBusy} onclick={() => { googleBusy = true; location.href = '/control/v1/auth/google/start?mode=link'; }}>{t('Tautkan')}</Button>
              {/if}
            </div>
            {#if googleError}<p class="mt-3 text-sm text-danger" role="alert">{t(googleError)}</p>{/if}
          </div>
        {/if}
      {:else if section === 'general'}
        <div class="mb-5"><h4 class="text-sm font-semibold">{t('Umum')}</h4><p class="mt-1 text-xs text-fg-subtle">{t('Pengaturan umum aplikasi.')}</p></div>
        <div class="border-t border-line pt-4">
          <div class="flex items-center gap-3">
            <Sun size={17} class="shrink-0 text-fg-subtle"/>
            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium">{t('Tema aplikasi')}</p>
              <p class="mt-0.5 text-xs text-fg-subtle">{t('Pilih tampilan terang atau gelap untuk Toolsmith Console.')}</p>
            </div>
            <div class="flex shrink-0 gap-1 rounded-lg border border-line p-1">
              <button type="button" aria-pressed={theme.current === 'light'} class={['inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs transition-colors', theme.current === 'light' ? 'bg-surface-hover text-fg font-medium' : 'text-fg-subtle hover:text-fg']} onclick={(event) => theme.set('light', event.currentTarget)}><Sun size={13}/> {t('Light')} {#if theme.current === 'light'}<Check size={12}/>{/if}</button>
              <button type="button" aria-pressed={theme.current === 'dark'} class={['inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs transition-colors', theme.current === 'dark' ? 'bg-surface-hover text-fg font-medium' : 'text-fg-subtle hover:text-fg']} onclick={(event) => theme.set('dark', event.currentTarget)}><Moon size={13}/> {t('Dark')} {#if theme.current === 'dark'}<Check size={12}/>{/if}</button>
            </div>
          </div>
          <div class="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4 sm:flex-nowrap">
            <Languages size={17} class="shrink-0 text-fg-subtle"/>
            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium">{t('Bahasa')}</p>
              <p class="mt-0.5 text-xs text-fg-subtle">{t('Pilih bahasa tampilan Toolsmith Console. Berlaku juga untuk halaman depan.')}</p>
            </div>
            <OptionDropdown label={t('Bahasa')} width="w-52" class="w-44 shrink-0" value={i18n.pref} options={[{ value: 'system' as LangPref, label: t('Ikuti browser') }, { value: 'id' as LangPref, label: 'Bahasa Indonesia' }, { value: 'en' as LangPref, label: 'English' }]} onchange={(value) => i18n.setPref(value)} />
          </div>
          <div class="mt-4 flex flex-wrap items-start gap-3 border-t border-line pt-4 sm:flex-nowrap">
            <Server size={17} class="mt-0.5 shrink-0 text-fg-subtle"/>
            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium">{t('Mode console')}</p>
              <p class="mt-0.5 text-xs leading-5 text-fg-subtle">{t('Full menampilkan semua fitur, termasuk grup Server. Server hanya menampilkan halaman untuk mengelola server: services, log, resource, port, terminal, dan file. Berlaku untuk instance {v0}.', { v0: instanceRegistry.active?.name ?? 'ini' })}</p>
            </div>
            <div class="flex shrink-0 gap-1 rounded-lg border border-line p-1">
              <button type="button" aria-pressed={consoleMode.current === 'full'} class={['inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs transition-colors', consoleMode.current === 'full' ? 'bg-surface-hover text-fg font-medium' : 'text-fg-subtle hover:text-fg']} onclick={() => setMode('full')}><LayoutDashboard size={13}/> {t('Full')} {#if consoleMode.current === 'full'}<Check size={12}/>{/if}</button>
              <button type="button" aria-pressed={consoleMode.current === 'server'} class={['inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs transition-colors', consoleMode.current === 'server' ? 'bg-surface-hover text-fg font-medium' : 'text-fg-subtle hover:text-fg']} onclick={() => setMode('server')}><Server size={13}/> {t('Server')} {#if consoleMode.current === 'server'}<Check size={12}/>{/if}</button>
            </div>
          </div>
        </div>
      {:else if section === 'editor'}
        <div class="mb-5"><h4 class="text-sm font-semibold">{t('Editor')}</h4><p class="mt-1 text-xs text-fg-subtle">{t('Pintasan keyboard editor.')}</p></div>
        <div>
          <div class="mb-2 flex items-center gap-2"><Keyboard size={15} class="text-fg-subtle"/><h5 class="text-xs font-medium">{t('Keyboard shortcuts')}</h5></div>
          <div class="divide-y divide-line border-y border-line">
            {#each shortcuts as shortcut (shortcut.action)}
              <div class="flex items-center justify-between gap-3 py-2.5"><span class="text-sm text-fg-subtle">{t(shortcut.action)}</span><span class="flex flex-wrap justify-end gap-1">{#each shortcut.keys as key, i (`${shortcut.action}-${key}-${i}`)}<kbd class="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-fg-muted">{key}</kbd>{/each}</span></div>
            {/each}
          </div>
          <p class="mt-2 text-xs text-fg-faint">{t('Some shortcuts work only when the editor or a file item has focus.')}</p>
        </div>
      {:else if section === 'sudo'}
        <div class="mb-5"><h4 class="text-sm font-semibold">{t('Sudo & akses root')}</h4><p class="mt-1 text-xs text-fg-subtle">{t('Password disimpan terenkripsi oleh instance Toolsmith yang sedang dipilih. Password tidak pernah ditampilkan kembali.')}</p></div>
        <div class="space-y-4 border-t border-line pt-4">
          <div class="flex items-start gap-3"><LockKeyhole size={17} class="mt-0.5 shrink-0 text-fg-subtle"/><div class="min-w-0 flex-1"><p class="text-sm font-medium">{t('Password sudo instance')}</p><p class="mt-1 text-xs leading-5 text-fg-subtle">{t('Konfigurasi ini khusus untuk')} <strong>{t('instance yang sedang aktif')}</strong>{t('. Ganti instance untuk mengelola password server lain.')}</p></div></div>
          {#if sudoLoading}<ListSkeleton class="rounded-lg border border-line" rows={1} leading={false} actions={1} label={t('Memuat status sudo')} />{:else if sudoConfig}
            <div class="rounded-lg border border-line bg-surface px-3 py-3"><div class="flex items-center justify-between gap-3"><span class="text-sm text-fg-muted">{t('Password tersimpan')}</span><span class={['rounded-md border px-2 py-1 text-xs', sudoConfig.passwordConfigured ? 'border-success/30 bg-success/10 text-success' : 'border-line text-fg-subtle']}>{sudoConfig.passwordConfigured ? t('Terkonfigurasi') : t('Belum diatur')}</span></div><div class="mt-2 flex items-center justify-between gap-3"><span class="text-sm text-fg-muted">{t('Kunci enkripsi backend')}</span><span class={['rounded-md border px-2 py-1 text-xs', sudoConfig.encryptionConfigured ? 'border-success/30 bg-success/10 text-success' : 'border-warning/30 bg-warning/10 text-warning']}>{sudoConfig.encryptionConfigured ? t('Siap') : t('Belum dikonfigurasi')}</span></div></div>
            {#if !sudoConfig.encryptionConfigured}<p class="text-sm text-warning">{t('Atur')} <code>security.encryption_key</code> {t('(minimal 32 karakter) di config instance Toolsmith dan restart servicenya sebelum menyimpan password.')}</p>{/if}
          {/if}
          <label class="block space-y-1.5 text-sm text-fg"><span class="font-medium">{sudoConfig?.passwordConfigured ? t('Password sudo baru') : t('Password sudo')}</span><div class="relative"><input type={showSudoPassword ? 'text' : 'password'} bind:value={sudoPassword} autocomplete="new-password" placeholder={t('Masukkan password sudo')} class="w-full rounded-lg border border-line-field bg-field px-3 py-2 pr-10 text-sm text-fg outline-none focus:border-accent/60" onkeydown={(event) => event.key === 'Enter' && void saveSudoPassword()} /><button type="button" class="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-fg-subtle hover:text-fg" aria-label={showSudoPassword ? t('Sembunyikan password') : t('Tampilkan password')} onclick={() => showSudoPassword = !showSudoPassword}>{#if showSudoPassword}<EyeOff size={15}/>{:else}<Eye size={15}/>{/if}</button></div></label>
          {#if sudoError}<p class="text-sm text-danger" role="alert">{t(sudoError)}</p>{/if}{#if sudoSaved}<p class="text-sm text-success" role="status">{t('Konfigurasi password sudo berhasil diperbarui.')}</p>{/if}
          <div class="flex flex-wrap gap-2"><Button size="sm" variant="primary" disabled={!sudoPassword || sudoSaving || sudoLoading || !sudoConfig?.encryptionConfigured} onclick={() => void saveSudoPassword()}>{sudoSaving ? t('Menyimpan…') : t('Simpan password')}</Button>{#if sudoConfig?.passwordConfigured}<Button size="sm" variant="secondary" disabled={sudoSaving} onclick={() => void clearSudoPassword()}>{t('Hapus password')}</Button>{/if}<Button size="sm" variant="secondary" disabled={sudoLoading || sudoSaving} onclick={() => void loadSudoConfig()}>{t('Muat ulang')}</Button></div>
        </div>
      {:else if section === 'server'}
        <ServerActionsSettings onsudo={() => (section = 'sudo')} />
      {:else if section === 'about'}
        <AboutSection />
      {:else}
        <InstancesManager onenter={onclose} />
      {/if}
    </section>
  </div>
</Modal>
<Modal open={editNameOpen} title={t('Edit display name')} description={t('Profile')} width="max-w-md" onclose={() => (editNameOpen = false)} autofocus>
  <form class="space-y-4 p-4" onsubmit={(event) => { event.preventDefault(); void saveDisplayName(); }}>
    <label class="block space-y-1.5 text-sm text-fg">
      <span class="font-medium">{t('Display name')}</span>
      <input bind:value={displayNameDraft} maxlength="80" required autocomplete="nickname" placeholder={t('Masukkan nama tampilan')} class="w-full rounded-lg border border-line-field bg-field px-3 py-2 text-sm text-fg outline-none focus:border-accent/60" />
    </label>
    {#if displayNameError}<p class="text-sm text-danger" role="alert">{t(displayNameError)}</p>{/if}
    <div class="flex justify-end gap-2">
      <Button size="sm" variant="secondary" disabled={saving} onclick={() => (editNameOpen = false)}>{t('Batal')}</Button>
      <Button size="sm" variant="primary" disabled={saving || !displayNameDraft.trim()} onclick={() => void saveDisplayName()}>{saving ? t('Menyimpan…') : t('Simpan')}</Button>
    </div>
  </form>
</Modal>
<Modal open={passwordModalOpen} title={hasPassword ? t('Ganti password') : t('Buat password')} description={hasPassword ? t('Masukkan password saat ini dan password baru.') : t('Setelah ini Anda bisa masuk dengan username dan password juga.')} width="max-w-md" onclose={() => { if (!passwordSaving) passwordModalOpen = false; }} autofocus>
  <form class="space-y-4 p-4" onsubmit={(event) => { event.preventDefault(); if (passwordStep === 'token') void verifyPasswordRecovery(); else void changePassword(); }}>
    {#if passwordStep === 'token'}
      <label class="block space-y-1.5 text-sm"><span class="font-medium">{t('Recovery token')}</span><div class="relative"><input type={showRecoveryToken ? 'text' : 'password'} bind:value={recoveryToken} required minlength="32" maxlength="4096" autocomplete="off" placeholder={t('Masukkan recovery token')} class="w-full rounded-lg border border-line-field bg-field px-3 py-2 pr-10 text-sm text-fg outline-none focus:border-accent/60"/><button type="button" class="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-fg-subtle hover:text-fg" aria-label={showRecoveryToken ? t('Sembunyikan token') : t('Tampilkan token')} onclick={() => showRecoveryToken = !showRecoveryToken}>{#if showRecoveryToken}<EyeOff size={16}/>{:else}<Eye size={16}/>{/if}</button></div></label>
    {:else}
      {#if hasPassword}<label class="block space-y-1.5 text-sm"><span class="font-medium">{t('Password saat ini')}</span><input type="password" bind:value={currentPassword} required autocomplete="current-password" class="w-full rounded-lg border border-line-field bg-field px-3 py-2 text-sm text-fg outline-none focus:border-accent/60" /></label>{/if}
      <label class="block space-y-1.5 text-sm"><span class="font-medium">{t('Password baru')}</span><input type="password" bind:value={newPassword} required minlength="8" maxlength="1024" autocomplete="new-password" class="w-full rounded-lg border border-line-field bg-field px-3 py-2 text-sm text-fg outline-none focus:border-accent/60" /></label>
      <label class="block space-y-1.5 text-sm"><span class="font-medium">{t('Konfirmasi password baru')}</span><input type="password" bind:value={confirmNewPassword} required minlength="8" maxlength="1024" autocomplete="new-password" class="w-full rounded-lg border border-line-field bg-field px-3 py-2 text-sm text-fg outline-none focus:border-accent/60" /></label>
    {/if}
    {#if passwordError}<p class="text-sm text-danger" role="alert">{t(passwordError)}</p>{/if}
    <div class="flex justify-end gap-2"><Button size="sm" variant="secondary" disabled={passwordSaving} onclick={() => passwordModalOpen = false}>{t('Batal')}</Button><Button type="submit" size="sm" variant="primary" disabled={passwordSaving || (passwordStep === 'token' ? !recoveryToken.trim() : (hasPassword && !currentPassword) || !newPassword || !confirmNewPassword)}>{passwordSaving ? t('Memproses…') : passwordStep === 'token' ? t('Verifikasi token') : t('Simpan password')}</Button></div>
  </form>
</Modal>
