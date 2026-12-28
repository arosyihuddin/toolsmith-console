<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { History } from '@lucide/svelte';
  import { errorMessage, serverApi, type ServerActionRecord } from '$lib/api';
  import { EmptyState, ListSkeleton, Modal, StatusDot } from '$lib/components/ui';
  import { formatDateTime } from '$lib/utils/format';

  interface Props { open: boolean; onclose: () => void }
  let { open, onclose }: Props = $props();

  let history = $state<ServerActionRecord[] | null>(null);
  let error = $state('');
  const LABEL: Record<string, string> = { start: 'Start', stop: 'Stop', restart: 'Restart', reload: 'Reload', 'compose-restart': 'Restart project Compose', 'nginx-test': 'Tes config', 'nginx-reload': 'Reload nginx', 'docker-prune': 'Bersihkan', terminate: 'Hentikan proses', kill: 'Paksa berhenti' };

  $effect(() => {
    if (!open) return;
    history = null; error = '';
    serverApi.actionHistory().then((list) => (history = list)).catch((err) => { error = errorMessage(err, 'Riwayat aksi tidak bisa dimuat'); history = []; });
  });

  function duration(ms: number) { return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`; }
</script>

<Modal {open} title={t('Riwayat aksi')} description={t('100 aksi terakhir di instance ini, termasuk yang gagal.')} width="max-w-2xl" {onclose}>
  {#if error}<p class="px-5 py-3 text-sm text-danger" role="alert">{t(error)}</p>{/if}
  {#if history === null}
    <ListSkeleton rows={5} leading={false} label={t('Memuat riwayat')} />
  {:else if history.length === 0}
    <EmptyState icon={History} title={t('Belum ada aksi')} description={t('Aksi yang dijalankan dari detail service akan tercatat di sini.')} />
  {:else}
    <ul class="divide-y divide-line">
      {#each history as item (item.id)}
        <li class="flex items-start gap-3 px-5 py-3">
          <StatusDot tone={item.ok ? 'success' : 'danger'} class="mt-1.5" />
          <div class="min-w-0 flex-1">
            <p class="text-sm text-fg"><span class="font-medium">{t(LABEL[item.action] ?? item.action)}</span> <span class="text-fg-muted">{item.serviceName}</span></p>
            <p class={['mt-0.5 break-words text-xs', item.ok ? 'text-fg-subtle' : 'text-danger']}>{t(item.message)}</p>
          </div>
          <div class="shrink-0 text-right text-xs text-fg-faint">
            <p>{formatDateTime(item.at)}</p>
            <p class="mt-0.5">{item.actor}, {duration(item.durationMs)}</p>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</Modal>
