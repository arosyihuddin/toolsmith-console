<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { CircleAlert } from '@lucide/svelte';
  import { errorMessage, serverApi, type AccessSummary } from '$lib/api';
  import { Skeleton } from '$lib/components/ui';
  import { formatDateTime } from '$lib/utils/format';
  import { formatBytes } from './shared.svelte';

  interface Props { id: string }
  let { id }: Props = $props();
  let summary = $state<AccessSummary | null>(null);
  let error = $state('');

  $effect(() => {
    const current = id;
    summary = null; error = '';
    serverApi.nginxSummary(current).then((value) => { if (current === id) summary = value; }, (err) => { if (current === id) error = errorMessage(err, 'Gagal membaca access log'); });
  });

  const pct = (value: number) => (summary && summary.requests ? Math.round((value / summary.requests) * 100) : 0);
</script>

<div class="border-b border-line px-4 py-3 text-sm">
  {#if error}
    <p class="flex items-start gap-2 text-danger"><CircleAlert size={15} class="mt-0.5 shrink-0" />{t(error)}</p>
  {:else if !summary}
    <Skeleton class="h-16 w-full" />
  {:else}
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <p class="font-medium text-fg">{t('{v0} request', { v0: summary.requests.toLocaleString() })} <span class="font-normal text-fg-subtle">{t('dalam {v0} baris terakhir access log', { v0: summary.lines.toLocaleString() })}</span></p>
      {#if summary.from}<p class="text-xs text-fg-faint">{formatDateTime(summary.from)} – {formatDateTime(summary.to)}</p>{/if}
    </div>
    <div class="mt-2 flex h-2 overflow-hidden rounded-full bg-surface-active" aria-hidden="true">
      <div class="bg-success" style:width="{pct(summary.status['2xx'])}%"></div>
      <div class="bg-info" style:width="{pct(summary.status['3xx'])}%"></div>
      <div class="bg-warning" style:width="{pct(summary.status['4xx'])}%"></div>
      <div class="bg-danger" style:width="{pct(summary.status['5xx'])}%"></div>
    </div>
    <p class="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-fg-muted">
      {#each [['2xx', 'bg-success'], ['3xx', 'bg-info'], ['4xx', 'bg-warning'], ['5xx', 'bg-danger']] as [key, colour] (key)}
        <span class="inline-flex items-center gap-1.5"><span class={['h-1.5 w-1.5 rounded-full', colour]}></span>{key} {summary.status[key as '2xx']}</span>
      {/each}
      <span>{t('Transfer {v0}', { v0: formatBytes(summary.bytes) })}</span>
    </p>
    <div class="mt-3 grid gap-3 text-xs sm:grid-cols-3">
      {#each [
        { title: 'Endpoint paling sering error', rows: summary.topErrorPaths.map((r) => ({ key: r.status + ' ' + r.path, label: r.path, tag: String(r.status), count: r.count, tone: r.status >= 500 ? 'text-danger' : 'text-warning' })) },
        { title: 'Endpoint teratas', rows: summary.topPaths.map((r) => ({ key: r.path, label: r.path, tag: '', count: r.count, tone: '' })) },
        { title: 'IP teratas', rows: summary.topIps.map((r) => ({ key: r.ip, label: r.ip, tag: '', count: r.count, tone: '' })) },
      ] as block (block.title)}
        <div class="min-w-0">
          <p class="mb-1 text-fg-subtle">{t(block.title)}</p>
          {#if block.rows.length === 0}<p class="text-fg-subtle">{t('Tidak ada')}</p>{/if}
          {#each block.rows.slice(0, 5) as row (row.key)}
            <p class="flex items-center gap-2 font-mono"><span class={['w-8 shrink-0', row.tone]}>{t(row.tag)}</span><span class="min-w-0 flex-1 truncate" title={t(row.label)}>{t(row.label)}</span><span class="tabular-nums text-fg-subtle">{row.count}</span></p>
          {/each}
        </div>
      {/each}
    </div>
  {/if}
</div>
