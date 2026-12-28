<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import { KeyRound, Power, ShieldCheck, X } from '@lucide/svelte';
  import { errorMessage, serverApi, type ServerActionSettings } from '$lib/api';
  import { Button, Input, ListSkeleton, Switch } from '$lib/components/ui';
  import { instanceRegistry } from '$lib/stores/instances.svelte';

  interface Props { onsudo: () => void }
  let { onsudo }: Props = $props();

  let settings = $state<ServerActionSettings | null>(null);
  let loading = $state(true);
  let saving = $state(false);
  let error = $state('');
  let draft = $state('');

  async function load() {
    loading = true;
    try { settings = await serverApi.actionSettings(); error = ''; }
    catch (err) { error = errorMessage(err, 'Pengaturan aksi server tidak bisa dimuat'); }
    finally { loading = false; }
  }

  async function save(patch: Partial<Pick<ServerActionSettings, 'enabled' | 'protected'>>) {
    if (!settings || saving) return;
    saving = true;
    try { settings = { ...settings, ...(await serverApi.saveActionSettings(patch)) }; error = ''; }
    catch (err) { error = errorMessage(err, 'Pengaturan aksi server tidak bisa disimpan'); }
    finally { saving = false; }
  }

  function addProtected() {
    const name = draft.trim();
    if (!name || !settings || settings.protected.includes(name)) { draft = ''; return; }
    draft = '';
    void save({ protected: [...settings.protected, name] });
  }

  onMount(() => { void load(); });
</script>

<div class="mb-5">
  <h4 class="text-sm font-semibold">{t('Server')}</h4>
  <p class="mt-1 text-xs text-fg-subtle">{t('Aksi yang boleh dijalankan console di Server Mode. Berlaku untuk instance {v0}.', { v0: instanceRegistry.active?.name ?? 'ini' })}</p>
</div>

{#if loading && !settings}
  <ListSkeleton class="rounded-lg border border-line" rows={2} leading={false} actions={1} label={t('Memuat pengaturan server')} />
{:else if settings}
  <div class="border-t border-line pt-4">
    <div class="flex items-start gap-3">
      <Power size={17} class="mt-0.5 shrink-0 text-fg-subtle" />
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium">{t('Izinkan aksi server')}</p>
        <p class="mt-0.5 text-xs leading-5 text-fg-subtle">{t('Start, stop dan restart service Docker, systemd dan PM2, tes dan reload nginx, serta membersihkan image dan cache build Docker. Setiap aksi tetap minta konfirmasi dan dicatat di riwayat.')}</p>
      </div>
      <Switch checked={settings.enabled} label="Izinkan aksi server" disabled={saving} onchange={(value) => void save({ enabled: value })} />
    </div>

    <div class="mt-4 flex items-start gap-3 border-t border-line pt-4">
      <KeyRound size={17} class="mt-0.5 shrink-0 text-fg-subtle" />
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium">{t('Unit systemd sistem')}</p>
        <p class="mt-0.5 text-xs leading-5 text-fg-subtle">
          {settings.sudoConfigured ? t('Memakai password sudo yang tersimpan untuk instance ini.') : t('Butuh password sudo. Tanpa itu, hanya service user, Docker dan PM2 yang bisa diubah.')}
        </p>
      </div>
      <Button size="sm" variant="secondary" onclick={onsudo}>{settings.sudoConfigured ? t('Ubah') : t('Atur password')}</Button>
    </div>

    <div class="mt-4 flex items-start gap-3 border-t border-line pt-4">
      <ShieldCheck size={17} class="mt-0.5 shrink-0 text-fg-subtle" />
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium">{t('Service dilindungi')}</p>
        <p class="mt-0.5 text-xs leading-5 text-fg-subtle">{t('Untuk stop atau restart service ini, namanya harus diketik ulang. Database, Docker dan nginx sudah dilindungi tanpa perlu ditambahkan. Service inti sistem dan Toolsmith sendiri tidak bisa diubah sama sekali.')}</p>
        {#if settings.protected.length}
          <ul class="mt-3 flex flex-wrap gap-1.5">
            {#each settings.protected as name (name)}
              <li class="inline-flex items-center gap-1 rounded-md border border-line bg-surface py-0.5 pl-2 pr-0.5 font-mono text-xs text-fg-muted">
                {name}
                <button type="button" class="rounded p-0.5 text-fg-faint hover:bg-surface-hover hover:text-fg" aria-label={t('Hapus {v0}', { v0: name })} disabled={saving} onclick={() => void save({ protected: settings!.protected.filter((item) => item !== name) })}><X size={12} /></button>
              </li>
            {/each}
          </ul>
        {/if}
        <form class="mt-3 flex gap-2" onsubmit={(event) => { event.preventDefault(); addProtected(); }}>
          <Input bind:value={draft} placeholder={t('Nama service, mis. api atau myapp.service')} aria-label={t('Nama service dilindungi')} class="font-mono text-sm placeholder:font-sans" />
          <Button type="submit" disabled={!draft.trim() || saving}>{t('Tambah')}</Button>
        </form>
      </div>
    </div>
  </div>
{/if}
{#if error}<p class="mt-3 text-sm text-danger" role="alert">{t(error)}</p>{/if}
