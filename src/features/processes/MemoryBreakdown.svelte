<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import { watchTopic } from '$lib/api/events';
  import { RefreshCw, Square, LoaderCircle, CircleAlert } from '@lucide/svelte';
  import { errorMessage, processesApi, type CgroupProcess, type MemoryBreakdown } from '$lib/api';
  import { Button, ConfirmDialog, Panel } from '$lib/components/ui';
  import { formatDateTime, formatSize } from '$lib/utils/format';

  let data = $state<MemoryBreakdown | null>(null);
  let loading = $state(true);
  let error = $state('');
  let stopping = $state('');
  let pending = $state<{ kind: 'pid'; item: CgroupProcess } | { kind: 'scope'; unit: string; label: string; bytes: number } | null>(null);

  // Leftovers: processes that outlived the command that started them.
  const leftovers = $derived((data?.service?.processes ?? []).filter((item) => item.relation === 'detached'));
  const scopes = $derived((data?.scopes ?? []).filter((scope) => !scope.processes.some((item) => item.managed)));

  const segments = $derived.by(() => {
    const totals = data?.totals;
    if (!totals || totals.all <= 0) return [];
    return [
      { key: 'runtime', label: t('Toolsmith'), hint: t('Proses runtime itu sendiri'), bytes: totals.runtime, class: 'bg-fg' },
      { key: 'attached', label: t('Proses anak'), hint: t('Server MCP upstream dan perintah yang sedang berjalan'), bytes: totals.attached, class: 'bg-fg-muted' },
      { key: 'detached', label: t('Proses lepas'), hint: t('Tertinggal setelah perintahnya selesai, misalnya daemon build'), bytes: totals.detached, class: 'bg-warning' },
      { key: 'cache', label: t('Cache file'), hint: t('Bisa diambil kembali oleh sistem kapan saja'), bytes: totals.cache, class: 'bg-line-strong' },
      { key: 'other', label: t('Lainnya'), hint: t('Memori kernel dan halaman bersama'), bytes: totals.other, class: 'bg-line' },
    ];
  });

  async function load() {
    loading = true;
    try { data = await processesApi.memory(); error = ''; }
    catch (err) { error = errorMessage(err, 'Rincian memori tidak bisa dimuat'); }
    finally { loading = false; }
  }

  async function confirmStop() {
    const target = pending;
    pending = null;
    if (!target) return;
    stopping = target.kind === 'pid' ? String(target.item.pid) : target.unit;
    try {
      await processesApi.stopLeftover(target.kind === 'pid' ? { pid: target.item.pid } : { scope: target.unit });
      await load();
    } catch (err) { error = errorMessage(err, 'Proses tidak bisa dihentikan'); }
    finally { stopping = ''; }
  }

  function percent(bytes: number) {
    const all = data?.totals?.all ?? 0;
    return all > 0 ? (bytes / all) * 100 : 0;
  }

  onMount(() => watchTopic<MemoryBreakdown>('/api/processes/memory', {
    onData: (next) => { data = next; error = ''; loading = false; },
    onError: (err) => { error = err.message || 'Rincian memori tidak bisa dimuat'; loading = false; },
    fallback: () => processesApi.memory(),
    every: 15_000,
  }));
</script>

{#if data && !data.supported}
  <!-- Not a systemd service (dev run, macOS, Windows): the process list below says it all. -->
{:else}
  <Panel title="Pemakaian memori" description="Yang dihitung systemd untuk service Toolsmith, dirinci per bagian.">
    {#snippet actions()}
      <Button size="sm" onclick={() => void load()} disabled={loading}>
        <RefreshCw size={14} class={loading ? 'animate-spin' : ''} /> {t('Refresh')}
      </Button>
    {/snippet}
    {#if error}
      <div class="m-4 flex items-start gap-2 rounded-lg border border-danger/20 bg-danger/5 p-3 text-sm text-danger"><CircleAlert size={16} class="mt-0.5 shrink-0" />{t(error)}</div>
    {/if}
    {#if data?.totals}
      <div class="space-y-4 px-4 py-4 sm:px-5">
        <div class="flex items-baseline justify-between gap-3">
          <p class="text-sm text-fg-muted">{t('Total di {v0}', { v0: data.service?.unit ?? 'toolsmith.service' })}</p>
          <p class="text-lg font-semibold tabular-nums text-fg">{formatSize(data.totals.all)}</p>
        </div>
        <div class="flex h-2 w-full overflow-hidden rounded-full bg-surface" role="img" aria-label={t('Pembagian memori')}>
          {#each segments as segment (segment.key)}
            {#if segment.bytes > 0}<div class={segment.class} style="width: {percent(segment.bytes)}%" title={segment.label}></div>{/if}
          {/each}
        </div>
        <ul class="divide-y divide-line">
          {#each segments.filter((segment) => segment.key !== 'other' || segment.bytes > 0) as segment (segment.key)}
            <li class="flex items-center gap-3 py-2">
              <span class={['size-2.5 shrink-0 rounded-sm', segment.class]}></span>
              <div class="min-w-0 flex-1">
                <p class="text-sm text-fg">{segment.label}</p>
                <p class="truncate text-xs text-fg-subtle">{segment.hint}</p>
              </div>
              <span class="text-sm tabular-nums text-fg-muted">{formatSize(segment.bytes)}</span>
            </li>
          {/each}
        </ul>
      </div>

      {#if leftovers.length || scopes.length}
        <div class="border-t border-line">
          <div class="px-4 pt-4 sm:px-5">
            <h3 class="text-sm font-semibold text-fg">{t('Proses lepas')}</h3>
            <p class="mt-0.5 text-xs text-fg-subtle">{t('Dimulai lewat Toolsmith lalu lepas dari perintahnya, jadi tidak muncul di daftar proses. Menghentikannya aman jika Anda tidak sedang memakainya.')}</p>
          </div>
          <ul class="mt-2 divide-y divide-line">
            {#each leftovers as item (item.pid)}
              <li class="flex items-center gap-3 px-4 py-3 sm:px-5">
                <div class="min-w-0 flex-1">
                  <p class="text-sm text-fg"><span class="font-medium">{item.name}</span> <span class="text-fg-faint">{t('PID {v0}', { v0: item.pid })}</span></p>
                  <p class="truncate font-mono text-xs text-fg-subtle" title={item.command}>{item.command}</p>
                  {#if item.startedAt}<p class="text-xs text-fg-faint">{t('Mulai {v0}', { v0: formatDateTime(item.startedAt) })}</p>{/if}
                </div>
                <span class="text-sm tabular-nums text-fg-muted">{formatSize(item.memoryRssBytes)}</span>
                <Button variant="danger" size="sm" disabled={!!stopping} onclick={() => (pending = { kind: 'pid', item })}>
                  {#if stopping === String(item.pid)}<LoaderCircle size={14} class="animate-spin" />{:else}<Square size={13} />{/if} {t('Hentikan')}
                </Button>
              </li>
            {/each}
            {#each scopes as scope (scope.unit)}
              <li class="flex items-center gap-3 px-4 py-3 sm:px-5">
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-medium text-fg" title={scope.description}>{scope.description ?? scope.unit}</p>
                  <p class="truncate font-mono text-xs text-fg-subtle">{scope.processes.map((item) => item.name).join(', ') || scope.unit}</p>
                </div>
                <span class="text-sm tabular-nums text-fg-muted">{formatSize(scope.totalBytes)}</span>
                <Button variant="danger" size="sm" disabled={!!stopping} onclick={() => (pending = { kind: 'scope', unit: scope.unit, label: scope.description ?? scope.unit, bytes: scope.totalBytes })}>
                  {#if stopping === scope.unit}<LoaderCircle size={14} class="animate-spin" />{:else}<Square size={13} />{/if} {t('Hentikan')}
                </Button>
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    {/if}
  </Panel>
{/if}

<ConfirmDialog
  open={pending !== null}
  title="Hentikan proses lepas?"
  description={pending?.kind === 'pid'
    ? t('{name} (PID {pid}) akan dihentikan dan memorinya, sekitar {size}, dilepas. Proses yang sedang dipakai, misalnya build yang berjalan, ikut berhenti.', { name: pending.item.name, pid: pending.item.pid, size: formatSize(pending.item.memoryRssBytes) })
    : pending
      ? t('Semua proses di "{name}" akan dihentikan dan memorinya, sekitar {size}, dilepas.', { name: pending.label, size: formatSize(pending.bytes) })
      : ''}
  confirmLabel="Hentikan"
  destructive
  onconfirm={() => void confirmStop()}
  oncancel={() => (pending = null)}
/>
