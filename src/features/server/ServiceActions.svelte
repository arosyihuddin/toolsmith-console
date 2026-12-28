<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { LoaderCircle, Play, RotateCw, Square, FlaskConical, RefreshCcw, Settings2 } from '@lucide/svelte';
  import { errorMessage, serverApi, type ServerActionInfo, type ServerService } from '$lib/api';
  import { Button, ConfirmDialog, Input, Modal } from '$lib/components/ui';
  import { toast } from '$lib/stores/toast.svelte';
  import { openSettings } from '$lib/stores/settings-dialog';

  interface Props { service: ServerService; ondone: () => void }
  let { service, ondone }: Props = $props();

  let actions = $state<ServerActionInfo[] | null>(null);
  let blocked = $state('');
  let running = $state('');
  let pending = $state<ServerActionInfo | null>(null);
  let typed = $state('');
  let output = $state<{ ok: boolean; text: string } | null>(null);
  let loadedFor = '';

  const ICONS = { start: Play, stop: Square, restart: RotateCw, reload: RefreshCcw, 'compose-restart': RotateCw, 'nginx-test': FlaskConical, 'nginx-reload': RefreshCcw, 'docker-prune': Square, terminate: Square, kill: Square } as const;
  // Every action is off until the instance allows it: one line says so instead of a row of dead buttons.
  const notAllowed = $derived(!!actions?.length && actions.every((item) => item.disabledReason?.startsWith('Aksi server belum diizinkan')));

  async function load(id: string) {
    try {
      const result = await serverApi.availableActions(id);
      actions = result.actions;
      blocked = result.blockedReason ?? '';
    } catch { actions = []; blocked = ''; }
  }

  $effect(() => {
    if (service.id === loadedFor) return;
    loadedFor = service.id;
    actions = null; output = null;
    void load(service.id);
  });

  function describe(item: ServerActionInfo): string {
    const name = service.name;
    switch (item.action) {
      case 'stop': return t('{name} akan dihentikan dan tidak melayani permintaan sampai dijalankan lagi.', { name });
      case 'restart': return t('{name} akan dihentikan lalu dijalankan lagi. Permintaan yang sedang berjalan bisa terputus.', { name });
      case 'reload': return t('{name} memuat ulang aplikasinya tanpa jeda layanan.', { name });
      case 'compose-restart': return t('Semua container di project Compose "{name}" akan di-restart satu per satu.', { name: service.group ?? name });
      case 'nginx-reload': return t('Config nginx dites dulu. Reload hanya dijalankan kalau tesnya lolos.');
      case 'nginx-test': return t('Menjalankan nginx -t untuk memeriksa config tanpa mengubah apa pun.');
      default: return t('{name} akan dijalankan.', { name });
    }
  }

  async function run(item: ServerActionInfo, confirm?: string) {
    pending = null; typed = '';
    running = item.action;
    try {
      const result = await serverApi.runAction(service.id, item.action, confirm);
      output = result.output ? { ok: result.record.ok, text: result.output } : null;
      if (result.record.ok) toast.success(t('{action}: {name}', { action: t(item.label), name: service.name }), t(result.record.message));
      else toast.error(t('{action} gagal: {name}', { action: t(item.label), name: service.name }), result.record.message);
      ondone();
    } catch (err) {
      toast.error(t('{action} ditolak', { action: t(item.label) }), errorMessage(err, 'Aksi tidak bisa dijalankan'));
    } finally {
      running = '';
      await load(service.id);
    }
  }

  function ask(item: ServerActionInfo) {
    // Read-only checks run straight away; everything else is confirmed first.
    if (item.action === 'nginx-test') { void run(item); return; }
    typed = '';
    pending = item;
  }
</script>

{#if blocked}
  <p class="border-b border-line px-5 py-2.5 text-xs text-fg-subtle">{t(blocked)}</p>
{:else if actions && actions.length}
  <div class="flex flex-wrap items-center gap-2 border-b border-line px-5 py-2.5">
    {#if notAllowed}
      <p class="min-w-0 flex-1 text-xs text-fg-subtle">{t('Aksi server belum diizinkan untuk instance ini.')}</p>
      <Button size="sm" variant="ghost" onclick={() => openSettings('server')}><Settings2 size={14} /> {t('Buka pengaturan')}</Button>
    {:else}
      {#each actions as item (item.action)}
        {@const Icon = ICONS[item.action]}
        <Button size="sm" variant={item.danger ? 'danger' : 'secondary'} disabled={!!running || !!item.disabledReason} title={item.disabledReason ? t(item.disabledReason) : undefined} onclick={() => ask(item)}>
          {#if running === item.action}<LoaderCircle size={14} class="animate-spin" />{:else}<Icon size={14} />{/if} {t(item.label)}
        </Button>
      {/each}
      {#if actions.some((item) => item.disabledReason?.includes('sudo'))}
        <button type="button" class="text-xs text-fg-subtle underline-offset-2 hover:text-fg hover:underline" onclick={() => openSettings('sudo')}>{t('Atur password sudo')}</button>
      {/if}
    {/if}
  </div>
{/if}
{#if output}
  <pre class={['max-h-40 overflow-auto border-b border-line px-5 py-3 font-mono text-xs whitespace-pre-wrap', output.ok ? 'text-fg-subtle' : 'bg-danger/5 text-danger']}>{output.text}</pre>
{/if}

<ConfirmDialog
  open={pending !== null && pending.confirm === 'simple'}
  title={pending ? t('{action} {name}?', { action: t(pending.label), name: service.name }) : ''}
  description={pending ? describe(pending) : ''}
  confirmLabel={pending?.label ?? 'Confirm'}
  destructive={pending?.danger}
  onconfirm={() => pending && void run(pending)}
  oncancel={() => (pending = null)}
/>

<Modal open={pending !== null && pending.confirm === 'typed'} title={pending ? t('{action} {name}?', { action: t(pending.label), name: service.name }) : ''} width="max-w-md" onclose={() => (pending = null)}>
  {#if pending}
    <form id="typed-confirm" class="space-y-3 px-4 py-4" onsubmit={(event) => { event.preventDefault(); if (pending && typed.trim() === service.name) void run(pending, typed.trim()); }}>
      <p class="text-base text-fg-muted">{describe(pending)}</p>
      <p class="text-sm text-fg-muted">{t('Service ini dilindungi. Ketik')} <span class="font-mono text-fg">{service.name}</span> {t('untuk melanjutkan.')}</p>
      <Input bind:value={typed} autofocus autocomplete="off" spellcheck="false" aria-label={t('Nama service')} class="font-mono" />
    </form>
  {/if}
  {#snippet footer()}
    <Button size="sm" onclick={() => (pending = null)}>{t('Cancel')}</Button>
    <Button size="sm" variant="danger" type="submit" form="typed-confirm" disabled={typed.trim() !== service.name}>{t(pending?.label ?? 'Confirm')}</Button>
  {/snippet}
</Modal>
