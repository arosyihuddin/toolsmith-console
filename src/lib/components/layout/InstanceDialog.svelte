<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { CircleAlert, Eye, EyeOff, LoaderCircle } from '@lucide/svelte';
  import { Modal } from '$lib/components/ui';
  import { instancesApi, type Instance } from '$lib/api/instances';

  /**
   * Connect a Toolsmith MCP server, or change one. Used by the server picker
   * and by Settings → Instances so both forms behave the same.
   */
  interface Props {
    open: boolean;
    /** Set to edit an existing server; null to add a new one. */
    instance?: Instance | null;
    onclose: () => void;
    onsaved: (instance: Instance, created: boolean) => void | Promise<void>;
  }
  let { open, instance = null, onclose, onsaved }: Props = $props();

  const DEFAULT_URL = 'http://127.0.0.1:48765';
  let name = $state('');
  let baseUrl = $state(DEFAULT_URL);
  let token = $state('');
  let showToken = $state(false);
  let saving = $state(false);
  let error = $state('');

  $effect(() => {
    if (!open) return;
    name = instance?.name ?? '';
    baseUrl = instance?.baseUrl ?? DEFAULT_URL;
    token = '';
    showToken = false;
    error = '';
  });

  // Plain-language hints for what usually goes wrong.
  function explain(message: string) {
    if (/HTTP 401|HTTP 403/.test(message)) return 'Server menolak token ini. Salin ulang API token dari UI Toolsmith MCP (Ringkasan → API token).';
    if (/HTTPS is required/i.test(message)) return 'Alamat selain localhost harus memakai HTTPS.';
    if (/fetch failed|ECONNREFUSED|Unable to connect|timed out|timeout|network/i.test(message)) return 'Server tidak bisa dihubungi di alamat ini. Pastikan Toolsmith MCP berjalan (toolsmith status) dan alamatnya benar.';
    if (/HTTP 404/.test(message)) return 'Alamat ini bukan server Toolsmith MCP. Pakai alamat dasarnya saja, tanpa /mcp.';
    return message;
  }

  const editing = $derived(Boolean(instance));
  const canSave = $derived(Boolean(name.trim() && baseUrl.trim() && (editing || token.trim())));

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (saving || !canSave) return;
    saving = true;
    error = '';
    try {
      const url = baseUrl.trim().replace(/\/+$/, '').replace(/\/mcp$/, '');
      const result = instance
        ? await instancesApi.update(instance.id, { name: name.trim(), baseUrl: url, ...(token.trim() ? { credential: token.trim() } : {}) })
        : await instancesApi.create({ name: name.trim(), baseUrl: url, credential: token.trim() });
      await onsaved(result.instance, !instance);
    } catch (cause) {
      error = explain(cause instanceof Error ? cause.message : 'Server tidak bisa ditambahkan.');
    } finally {
      saving = false;
    }
  }

  const field = 'h-10 w-full rounded-xl border border-line-field bg-field px-3 text-md text-fg outline-none transition placeholder:text-fg-faint hover:border-line-strong focus:border-accent/60 focus:ring-2 focus:ring-accent-link/15';
</script>

<Modal {open} title={editing ? t('Ubah server') : t('Hubungkan server MCP')} description={editing ? instance?.baseUrl : t('Toolsmith MCP yang berjalan di komputer atau server Anda.')} width="max-w-lg" onclose={() => { if (!saving) onclose(); }} autofocus>
  <form id="instance-dialog-form" class="space-y-5 px-5 py-5" onsubmit={submit}>
    <label class="block">
      <span class="mb-1.5 block text-sm font-medium text-fg-muted">{t('Nama')}</span>
      <input required maxlength="80" bind:value={name} placeholder={t('mis. Server saya')} class={field} />
    </label>
    <label class="block">
      <span class="mb-1.5 block text-sm font-medium text-fg-muted">{t('Alamat server')}</span>
      <input required type="url" bind:value={baseUrl} placeholder={DEFAULT_URL} spellcheck="false" autocapitalize="none" class={[field, 'font-mono text-base']} />
      <span class="mt-1.5 block text-sm leading-5 text-fg-subtle">{t('Alamat dasar Toolsmith MCP, tanpa')} <code class="font-mono">/mcp</code>{t('. Di komputer yang sama biasanya')} <code class="font-mono">{DEFAULT_URL}</code>{t('. Selain localhost wajib HTTPS.')}</span>
    </label>
    <label class="block">
      <span class="mb-1.5 block text-sm font-medium text-fg-muted">{t('API token')}</span>
      <div class="relative">
        <input type={showToken ? 'text' : 'password'} autocomplete="off" required={!editing} bind:value={token} spellcheck="false"
          placeholder={editing ? t('Kosongkan kalau tidak diganti') : t('Tempel API token')} class={[field, 'pr-11 font-mono text-base']} />
        <button type="button" class="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-fg-subtle transition hover:bg-surface-hover hover:text-fg"
          aria-label={showToken ? t('Sembunyikan token') : t('Tampilkan token')} onclick={() => (showToken = !showToken)}>
          {#if showToken}<EyeOff size={16} />{:else}<Eye size={16} />{/if}
        </button>
      </div>
      <span class="mt-1.5 block text-sm leading-5 text-fg-subtle">{t('Buka UI Toolsmith MCP di komputer itu, lalu')} <span class="text-fg">{t('Ringkasan → API token → Tampilkan')}</span>{t('. Token disimpan di server console dan tidak ditampilkan lagi.')}</span>
    </label>
    {#if error}
      <div role="alert" class="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger/5 px-3.5 py-3 text-sm text-danger"><CircleAlert size={16} class="mt-0.5 shrink-0" /><span>{t(error)}</span></div>
    {/if}
  </form>
  {#snippet footer()}
    <button type="button" class="h-9 rounded-lg px-3 text-base text-fg-subtle transition hover:bg-surface-hover hover:text-fg disabled:opacity-50" disabled={saving} onclick={onclose}>{t('Batal')}</button>
    <button type="submit" form="instance-dialog-form" disabled={saving || !canSave} class="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-base font-medium text-accent-fg transition hover:bg-accent-hover disabled:opacity-50">
      {#if saving}<LoaderCircle size={15} class="animate-spin" />{editing ? t('Menyimpan…') : t('Menguji koneksi…')}{:else}{editing ? t('Simpan') : t('Hubungkan')}{/if}
    </button>
  {/snippet}
</Modal>
