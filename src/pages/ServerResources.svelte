<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import { watchTopic } from '$lib/api/events';
  import { serverApi, type ServerOverview, type ServerService } from '$lib/api';
  import { Panel, StatusDot } from '$lib/components/ui';
  import { dashboard } from '$lib/stores/dashboard.svelte';
  import OverviewSkeleton from '$features/overview/OverviewSkeleton.svelte';
  import ResourceCharts from '$features/overview/ResourceCharts.svelte';
  import RuntimePanel from '$features/overview/RuntimePanel.svelte';
  import StoragePanel from '$features/overview/StoragePanel.svelte';
  import SystemPanel from '$features/overview/SystemPanel.svelte';
  import ProcessTable from '$features/server/ProcessTable.svelte';
  import { formatBytes, sourceMeta, statusMeta } from '$features/server/shared.svelte';

  const system = $derived(dashboard.host.system ?? {});
  const service = $derived(dashboard.host.service ?? {});

  // Which services use the most memory and CPU right now.
  let services = $state<ServerService[]>([]);
  // user@<uid> is the container of a whole login session: counting it would count its services twice.
  const leaves = $derived(services.filter((s) => !(s.source === 'systemd' && /^user@\d+$/.test(s.name))));
  const byMemory = $derived(leaves.filter((s) => s.memoryBytes).sort((a, b) => (b.memoryBytes ?? 0) - (a.memoryBytes ?? 0)).slice(0, 8));
  const byCpu = $derived(leaves.filter((s) => (s.cpuPercent ?? 0) > 0).sort((a, b) => (b.cpuPercent ?? 0) - (a.cpuPercent ?? 0)).slice(0, 8));
  const totalMemory = $derived(system.memory?.total_bytes ?? 0);

  // Same topic as the Services page: one collection serves both.
  onMount(() => watchTopic<ServerOverview>('/api/server/overview', {
    onData: (data) => { services = data.services; },
    // The host panels still work without it.
    fallback: () => serverApi.overview(),
    every: 5_000,
  }));
</script>

{#if dashboard.loading}
  <OverviewSkeleton />
{:else}
  <div class="flex w-full min-w-0 flex-col gap-4">
    <section aria-label={t('Resource host')}>
      <div class="mb-3 flex items-center justify-between gap-2">
        <h2 class="text-md font-semibold">{t('Resource server')}</h2>
        <span class="inline-flex items-center gap-1.5 text-xs text-fg-subtle"><span class={['h-2 w-2 rounded-full', dashboard.connected ? 'bg-success' : 'bg-fg-faint']}></span>{dashboard.connected ? t('Live') : t('Tidak terhubung')}</span>
      </div>
      <ResourceCharts {system} />
    </section>

    <div class="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
      {#each [{ title: 'Memori terbesar', rows: byMemory, value: (s: ServerService) => formatBytes(s.memoryBytes), bar: (s: ServerService) => (totalMemory ? ((s.memoryBytes ?? 0) / totalMemory) * 100 : 0) }, { title: 'CPU terbesar', rows: byCpu, value: (s: ServerService) => (s.cpuPercent ?? 0).toFixed(1) + '%', bar: (s: ServerService) => Math.min(100, (s.cpuPercent ?? 0) / Math.max(1, system.cpu?.logical_cores ?? 1)) }] as block (block.title)}
        <Panel title={t(block.title)} description={t('Per service Docker, PM2 dan systemd.')}>
          {#if block.rows.length === 0}
            <p class="px-4 py-6 text-sm text-fg-subtle">{t('Belum ada angka. CPU baru terlihat setelah dua kali pengukuran, sekitar lima detik.')}</p>
          {:else}
            <ul class="divide-y divide-line">
              {#each block.rows as row (row.id)}
                {@const Icon = sourceMeta[row.source].icon}
                <li class="flex items-center gap-3 px-4 py-2 text-sm">
                  <StatusDot tone={statusMeta[row.status].dot} />
                  <Icon size={13} class="shrink-0 text-fg-faint" />
                  <span class="min-w-0 flex-1 truncate">{row.name}</span>
                  <span class="hidden h-1.5 w-24 overflow-hidden rounded-full bg-surface-active sm:block" aria-hidden="true"><span class="block h-full bg-accent" style:width="{Math.max(2, block.bar(row))}%"></span></span>
                  <span class="w-16 text-right tabular-nums text-fg-muted">{block.value(row)}</span>
                </li>
              {/each}
            </ul>
          {/if}
        </Panel>
      {/each}
    </div>

    <section aria-label={t('Detail host')} class="space-y-3">
      <h2 class="text-md font-semibold">{t('Detail host')}</h2>
      <div class="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
        <SystemPanel {system} {service} />
        <StoragePanel {system} />
      </div>
      <RuntimePanel {system} />
    </section>

    <ProcessTable />
  </div>
{/if}
