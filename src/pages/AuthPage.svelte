<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount, type Snippet } from 'svelte';
  import type { FullAutoFill } from 'svelte/elements';
  import { ArrowLeft, Eye, EyeOff } from '@lucide/svelte';
  import Logo from '$lib/components/layout/Logo.svelte';

  interface Props {
    onAuthenticated: () => void | Promise<void>;
    /** Back to the landing page, when there is one. */
    onback?: () => void;
  }

  let { onAuthenticated, onback }: Props = $props();
  type Mode = 'loading' | 'setup' | 'login' | 'recovery-token' | 'recovery-password' | 'error';
  let mode = $state<Mode>('loading');
  let googleEnabled = $state(false);
  let username = $state('');
  let password = $state('');
  let confirmPassword = $state('');
  let recoveryToken = $state('');
  let recoveryChallenge = $state('');
  let reveal = $state<Record<string, boolean>>({});
  let busy = $state(false);
  let usernameInput: HTMLInputElement | undefined = $state();
  let error = $state('');
  let notice = $state('');

  // Errors the Google callback sends back in ?auth_error=.
  const googleErrors: Record<string, string> = {
    google_unavailable: 'Login dengan Google belum diaktifkan di server ini.',
    invalid_state: 'Sesi login Google kedaluwarsa atau tidak cocok. Coba lagi.',
    cancelled: 'Login dengan Google dibatalkan.',
    email_not_verified: 'Email akun Google ini belum terverifikasi.',
    token_exchange_failed: 'Google menolak permintaan login. Periksa Client ID, secret, dan redirect URI di server.',
    invalid_token: 'Jawaban dari Google tidak valid. Coba lagi.',
    session_expired: 'Sesi Anda sudah berakhir. Masuk lagi untuk menautkan akun Google.',
    invalid_request: 'Permintaan login Google tidak lengkap. Coba lagi.',
  };

  onMount(() => {
    const params = new URLSearchParams(location.search);
    const authError = params.get('auth_error');
    if (authError) {
      error = googleErrors[authError] ?? 'Login dengan Google gagal. Coba lagi.';
      params.delete('auth_error');
      history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : ''));
    }
    void fetch('/control/v1/auth/status')
      .then(async (response) => {
        if (!response.ok) throw new Error('Tidak dapat memeriksa status autentikasi server.');
        return response.json();
      })
      .then((status: { configured: boolean; authenticated: boolean; google?: boolean }) => {
        googleEnabled = Boolean(status.google);
        if (status.authenticated) void onAuthenticated();
        else mode = status.configured ? 'login' : 'setup';
      })
      .catch((reason) => {
        error = reason instanceof Error ? reason.message : 'Server autentikasi tidak tersedia.';
        mode = 'error';
      });
  });

  $effect(() => {
    if (mode === 'login' || mode === 'setup') usernameInput?.focus();
  });

  function go(next: Mode) {
    mode = next;
    error = '';
    notice = '';
    password = '';
    confirmPassword = '';
    recoveryToken = '';
    if (next !== 'recovery-password') recoveryChallenge = '';
  }

  function signInWithGoogle() {
    busy = true;
    location.href = '/control/v1/auth/google/start';
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy || !['login', 'setup', 'recovery-token', 'recovery-password'].includes(mode)) return;
    error = '';
    notice = '';
    if ((mode === 'setup' || mode === 'recovery-password') && password !== confirmPassword) {
      error = 'Konfirmasi password tidak cocok.';
      return;
    }
    busy = true;
    try {
      let endpoint = '/control/v1/auth/' + mode;
      let payload: Record<string, string> = { username, password };
      if (mode === 'recovery-token') {
        endpoint = '/control/v1/auth/recovery/verify';
        payload = { token: recoveryToken };
      } else if (mode === 'recovery-password') {
        endpoint = '/control/v1/auth/recovery/reset';
        payload = { challenge: recoveryChallenge, password };
      }
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error?.message ?? 'Autentikasi gagal.');
      if (mode === 'recovery-token') {
        const challenge = result.challenge as string;
        go('recovery-password');
        recoveryChallenge = challenge;
        return;
      }
      if (mode === 'recovery-password') {
        go('login');
        notice = 'Password berhasil diubah. Silakan masuk kembali.';
        return;
      }
      await onAuthenticated();
    } catch (reason) {
      error = reason instanceof Error ? reason.message : 'Terjadi kesalahan saat autentikasi.';
    } finally {
      busy = false;
    }
  }

  const heading = $derived(
    mode === 'setup' ? 'Buat akun pertama'
      : mode === 'recovery-token' ? 'Pulihkan password'
      : mode === 'recovery-password' ? 'Buat password baru'
      : 'Masuk ke Toolsmith',
  );
  const subheading = $derived(
    mode === 'setup' ? 'Akun pertama menjadi pemilik console ini.'
      : mode === 'recovery-token' ? 'Masukkan recovery token yang diatur di server (TOOLSMITH_ADMIN_RECOVERY_TOKEN).'
      : mode === 'recovery-password' ? 'Token terverifikasi. Sesi ini berlaku 5 menit.'
      : 'Kelola server MCP dan agent Anda dari satu tempat.',
  );
  const fieldClass = 'h-11 w-full rounded-xl border border-line-field bg-field px-3.5 text-md text-fg outline-none transition placeholder:text-fg-faint hover:border-line-strong focus:border-accent/60 focus:ring-2 focus:ring-accent-link/15';
</script>

{#snippet secret(id: string, label: string, value: string, set: (v: string) => void, autocomplete: FullAutoFill, placeholder: string, minlength: number | undefined, aside?: Snippet)}
  <div>
    <div class="mb-1.5 flex items-center justify-between">
      <label class="text-sm font-medium text-fg-muted" for={id}>{t(label)}</label>
      {@render aside?.()}
    </div>
    <div class="relative">
      <input {id} value={value} oninput={(e) => set(e.currentTarget.value)} required {minlength} maxlength="4096"
        type={reveal[id] ? 'text' : 'password'} {autocomplete} placeholder={t(placeholder)} class={[fieldClass, 'pr-11']} />
      <button type="button" class="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-fg-subtle transition hover:bg-surface-hover hover:text-fg"
        aria-label={(reveal[id] ? t('Sembunyikan ') : t('Tampilkan ')) + label.toLowerCase()} aria-pressed={!!reveal[id]}
        onclick={() => (reveal = { ...reveal, [id]: !reveal[id] })}>
        {#if reveal[id]}<EyeOff size={16} />{:else}<Eye size={16} />{/if}
      </button>
    </div>
  </div>
{/snippet}

<div class="relative flex min-h-screen flex-col bg-surface text-fg">
  <header class="flex h-16 items-center justify-between px-4 sm:px-6">
    {#if onback}
      <button type="button" class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-base text-fg-subtle transition-colors hover:bg-surface-hover hover:text-fg" onclick={onback}>
        <ArrowLeft size={16} /> {t('Beranda')}
      </button>
    {:else}<span></span>{/if}
  </header>

  <main class="flex flex-1 items-start justify-center px-5 pb-16 pt-4 sm:items-center sm:pt-0">
    <div class="w-full max-w-[380px]">
      <div class="mb-8 flex flex-col items-center text-center">
        <Logo size={44} />
        <h1 class="mt-6 text-2xl font-semibold tracking-[-0.025em]">{heading}</h1>
        <p class="mt-2 max-w-[34ch] text-base leading-6 text-fg-subtle">{subheading}</p>
      </div>

      {#if notice}
        <p class="mb-4 rounded-xl border border-success/25 bg-success/5 px-3.5 py-2.5 text-sm text-success" role="status">{t(notice)}</p>
      {/if}

      {#if mode === 'loading'}
        <div class="space-y-3" aria-busy="true" aria-label={t('Memeriksa konfigurasi')}>
          <div class="h-11 animate-pulse rounded-xl bg-field"></div>
          <div class="h-11 animate-pulse rounded-xl bg-field"></div>
          <div class="h-11 animate-pulse rounded-xl bg-field"></div>
        </div>
      {:else if mode === 'error'}
        <div class="rounded-2xl border border-line bg-surface-raised p-5 text-center">
          <p class="text-base text-danger" role="alert">{t(error)}</p>
          <button class="mt-4 h-10 w-full rounded-xl bg-button text-base font-medium text-fg ring-1 ring-line transition hover:bg-surface-hover dark:ring-transparent" onclick={() => location.reload()}>{t('Coba lagi')}</button>
        </div>
      {:else if mode === 'recovery-token' || mode === 'recovery-password'}
        <form onsubmit={submit} class="space-y-4">
          {#if mode === 'recovery-token'}
            {@render secret('recovery-token', 'Recovery token', recoveryToken, (v) => (recoveryToken = v), 'off', 'Tempel recovery token', 32)}
          {:else}
            {@render secret('recovery-new', 'Password baru', password, (v) => (password = v), 'new-password', 'Minimal 8 karakter', 8)}
            {@render secret('recovery-confirm', 'Ulangi password', confirmPassword, (v) => (confirmPassword = v), 'new-password', 'Ketik ulang password baru', 8)}
          {/if}
          {#if error}<p class="rounded-xl border border-danger/25 bg-danger/5 px-3.5 py-2.5 text-sm text-danger" role="alert">{t(error)}</p>{/if}
          <button type="submit" disabled={busy} class="h-11 w-full rounded-xl bg-accent text-md font-medium text-accent-fg transition hover:bg-accent-hover disabled:cursor-wait disabled:opacity-60">
            {busy ? t('Memproses…') : mode === 'recovery-token' ? t('Verifikasi token') : t('Simpan password baru')}
          </button>
          <button type="button" class="h-10 w-full rounded-xl text-base text-fg-subtle transition hover:bg-surface-hover hover:text-fg" onclick={() => go('login')}>{t('Kembali ke halaman masuk')}</button>
        </form>
      {:else}
        {#if googleEnabled}
          <button type="button" onclick={signInWithGoogle} disabled={busy}
            class="flex h-11 w-full items-center justify-center gap-3 rounded-xl bg-button text-md font-medium text-fg ring-1 ring-line transition hover:bg-surface-hover disabled:opacity-60 dark:ring-transparent dark:hover:bg-surface-active">
            <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
            </svg>
            {t('Lanjutkan dengan Google')}
          </button>
          <div class="my-5 flex items-center gap-3 text-sm text-fg-faint" role="separator">
            <span class="h-px flex-1 bg-line"></span>{t('atau')}<span class="h-px flex-1 bg-line"></span>
          </div>
        {/if}

        <form onsubmit={submit} class="space-y-4">
          <div>
            <label class="mb-1.5 block text-sm font-medium text-fg-muted" for="auth-username">{t('Username')}</label>
            <input id="auth-username" bind:this={usernameInput} bind:value={username} required minlength="3" maxlength="64" autocomplete="username" autocapitalize="none" spellcheck="false" class={fieldClass} placeholder={mode === 'setup' ? t('Huruf kecil, angka, titik, atau garis') : t('Username Anda')} />
          </div>
          {#snippet forgot()}
            {#if mode === 'login'}<button type="button" class="text-sm text-fg-subtle transition hover:text-fg" onclick={() => go('recovery-token')}>{t('Lupa password?')}</button>{/if}
          {/snippet}
          {@render secret('auth-password', 'Password', password, (v) => (password = v), mode === 'setup' ? 'new-password' : 'current-password', mode === 'setup' ? 'Minimal 8 karakter' : 'Password Anda', mode === 'setup' ? 8 : undefined, forgot)}
          {#if mode === 'setup'}
            {@render secret('auth-confirm', 'Ulangi password', confirmPassword, (v) => (confirmPassword = v), 'new-password', 'Ketik ulang password', 8)}
          {/if}
          {#if error}<p class="rounded-xl border border-danger/25 bg-danger/5 px-3.5 py-2.5 text-sm text-danger" role="alert">{t(error)}</p>{/if}
          <button type="submit" disabled={busy} class="h-11 w-full rounded-xl bg-accent text-md font-medium text-accent-fg transition hover:bg-accent-hover disabled:cursor-wait disabled:opacity-60">
            {busy ? t('Memproses…') : mode === 'setup' ? t('Buat akun') : t('Masuk')}
          </button>
        </form>
      {/if}

      {#if mode === 'login' && googleEnabled}
        <p class="mt-6 text-center text-sm leading-5 text-fg-faint">{t('Belum punya akun? Masuk dengan Google dan akun Anda dibuat otomatis.')}</p>
      {/if}
    </div>
  </main>
</div>
