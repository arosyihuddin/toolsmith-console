<script lang="ts">
  import { shortDuration, t } from '$lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import { ArrowRight, Check, FolderGit2, ShieldCheck, X } from '@lucide/svelte';
  import { logsApi, projectsApi } from '$lib/api';
  import { onServerEvents } from '$lib/api/events';
  import { Badge } from '$lib/components/ui';
  import { dashboard } from '$lib/stores/dashboard.svelte';
  import { router } from '$lib/stores/router.svelte';
  import { approvals } from '$features/approvals/approvals.svelte';
  import AgentAvatar from '$features/projects/AgentAvatar.svelte';
  import { timeAgo } from '$features/projects/agents';
  import OverviewSkeleton from '$features/overview/OverviewSkeleton.svelte';
  import RiskPanel from '$features/overview/RiskPanel.svelte';
  import RuntimePanel from '$features/overview/RuntimePanel.svelte';
  import StoragePanel from '$features/overview/StoragePanel.svelte';
  import SystemPanel from '$features/overview/SystemPanel.svelte';
  import ResourceCharts from '$features/overview/ResourceCharts.svelte';
  import type { Project, ToolCallLog } from '$lib/types';

  const system = $derived(dashboard.host.system ?? {});
  const service = $derived(dashboard.host.service ?? {});
  const memoryUsedGiB = $derived(system.memory?.used_bytes == null ? null : system.memory.used_bytes / 1024 ** 3);
  const memoryTotalGiB = $derived(system.memory?.total_bytes == null ? null : system.memory.total_bytes / 1024 ** 3);
  const gpu = $derived(system.gpu?.devices?.[0]);
  const pct = (value: number | null | undefined) => (value == null || !Number.isFinite(value) ? '—' : Math.max(0, Math.min(100, value)).toFixed(0) + '%');
  const formatUptime = (seconds?: number) => (seconds == null || !Number.isFinite(seconds) || seconds < 0 ? '—' : shortDuration(seconds));


  // What agents did lately and which projects they touched.
  let recent = $state<ToolCallLog[] | null>(null);
  let projects = $state<Project[] | null>(null);
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  async function loadRecent() {
    try { recent = (await logsApi.page({ page: 1, pageSize: 6 })).logs.slice(0, 6); } catch { recent = []; }
  }
  async function loadProjects() {
    try {
      projects = (await projectsApi.list())
        .sort((a, b) => (b.lastActiveAt ?? b.updatedAt).localeCompare(a.lastActiveAt ?? a.updatedAt))
        .slice(0, 4);
    } catch { projects = []; }
  }
  onMount(() => {
    void loadRecent();
    void loadProjects();
    const stop = onServerEvents(['tool_call.created', 'tool_call.updated'], () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => void loadRecent(), 800);
    });
    const onInstanceChange = () => { recent = null; projects = null; void loadRecent(); void loadProjects(); };
    window.addEventListener('toolsmith-console:instance-change', onInstanceChange);
    return () => { stop(); clearTimeout(refreshTimer); window.removeEventListener('toolsmith-console:instance-change', onInstanceChange); };
  });

  let deciding = $state<string | null>(null);
  async function decide(id: string, decision: 'approve' | 'deny') {
    deciding = id;
    try { await approvals.decide(id, decision); } finally { deciding = null; }
  }
  const argSummary = (args: Record<string, unknown>) => {
    const text = Object.entries(args ?? {}).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`).join('  ');
    return text.length > 140 ? text.slice(0, 140) + '…' : text;
  };
  const statusTone = (status: string) => (status === 'success' ? 'success' : status === 'error' ? 'danger' : 'warning');
  const nf = new Intl.NumberFormat();
</script>

{#if dashboard.loading}
  <OverviewSkeleton />
{:else}
  <div class="space-y-8">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div class="min-w-0">
        <h1 class="text-2xl font-semibold tracking-[-0.025em] sm:text-3xl">{system.os?.hostname ?? t('Toolsmith server')}</h1>
        <p class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-base text-fg-subtle">
          <span class="inline-flex items-center gap-1.5"><span class={['h-2 w-2 rounded-full', dashboard.connected ? 'bg-success' : 'bg-fg-faint']}></span>{dashboard.connected ? t('Terhubung') : t('Tidak terhubung')}</span>
          <span aria-hidden="true">·</span><span>{system.os?.pretty_name ?? system.os?.platform ?? t('Host')}</span>
          <span aria-hidden="true">·</span><span>{t('nyala {v0}', { v0: formatUptime(system.uptime_seconds) })}</span>
          {#if service.version}<span aria-hidden="true">·</span><span title={t('Versi Toolsmith MCP di server ini')}>{t('Toolsmith MCP v{v0}', { v0: service.version })}</span>{/if}
        </p>
      </div>
    </header>

    <!-- Needs attention first -->
    {#if approvals.pending.length}
      <section aria-label={t('Menunggu persetujuan')} class="overflow-hidden rounded-2xl border border-warning/30 bg-warning/[0.05]">
        <div class="flex items-center justify-between gap-3 border-b border-warning/20 px-4 py-3">
          <h2 class="flex items-center gap-2 text-md font-semibold text-warning"><ShieldCheck size={17} /> {t('{v0} permintaan menunggu persetujuan', { v0: approvals.pending.length })}</h2>
          <button type="button" class="inline-flex items-center gap-1 text-sm text-fg-subtle hover:text-fg" onclick={() => router.navigate('approvals')}>{t('Semua')} <ArrowRight size={14} /></button>
        </div>
        <ul class="divide-y divide-warning/15">
          {#each approvals.pending.slice(0, 3) as item (item.id)}
            <li class="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
              <div class="min-w-0 flex-1">
                <p class="flex items-center gap-2"><span class="font-mono text-base text-fg">{item.tool}</span><Badge tone={item.risk === 'high' ? 'danger' : 'warning'}>{item.risk}</Badge><span class="text-xs text-fg-faint">{timeAgo(item.createdAt)}</span></p>
                <p class="mt-0.5 truncate font-mono text-xs text-fg-subtle" title={argSummary(item.args)}>{argSummary(item.args)}</p>
              </div>
              <div class="flex shrink-0 gap-2">
                <button type="button" disabled={deciding === item.id} class="inline-flex h-8 items-center gap-1.5 rounded-lg bg-button px-3 text-sm font-medium ring-1 ring-line hover:bg-surface-hover disabled:opacity-50 dark:ring-transparent" onclick={() => void decide(item.id, 'deny')}><X size={14} /> {t('Tolak')}</button>
                <button type="button" disabled={deciding === item.id} class="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg hover:bg-accent-hover disabled:opacity-50" onclick={() => void decide(item.id, 'approve')}><Check size={14} /> {t('Izinkan')}</button>
              </div>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <!-- Numbers in one quiet row -->
    <section aria-label={t('Angka utama')} class="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
      {#each [
        { label: 'Panggilan hari ini', value: nf.format(dashboard.toolCallsToday), go: 'logs' as const },
        { label: 'Menunggu approval', value: String(approvals.pending.length), go: 'approvals' as const },
        { label: 'Tool terdaftar', value: String(dashboard.toolCount), go: 'tools' as const },
        { label: 'CPU', value: pct(system.cpu?.usage_percent) },
        { label: 'RAM', value: memoryUsedGiB == null ? '—' : `${memoryUsedGiB.toFixed(1)} / ${memoryTotalGiB?.toFixed(0)} GiB` },
        { label: 'GPU', value: pct(gpu?.utilization_gpu_percent) },
      ] as stat (stat.label)}
        {#if stat.go}
          <button type="button" class="bg-surface-raised px-4 py-3.5 text-left transition-colors hover:bg-surface-hover" onclick={() => router.navigate(stat.go!)}>
            <span class="block text-sm text-fg-subtle">{t(stat.label)}</span><span class="mt-1 block text-xl font-semibold tabular-nums">{stat.value}</span>
          </button>
        {:else}
          <div class="bg-surface-raised px-4 py-3.5"><span class="block text-sm text-fg-subtle">{t(stat.label)}</span><span class="mt-1 block text-xl font-semibold tabular-nums">{stat.value}</span></div>
        {/if}
      {/each}
    </section>

    <div class="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <section aria-label={t('Aktivitas terakhir')}>
        <div class="mb-3 flex items-center justify-between">
          <h2 class="text-md font-semibold">{t('Aktivitas terakhir')}</h2>
          <button type="button" class="inline-flex items-center gap-1 text-sm text-fg-subtle hover:text-fg" onclick={() => router.navigate('logs')}>{t('Semua log')} <ArrowRight size={14} /></button>
        </div>
        <ul class="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface-raised">
          {#if recent === null}
            {#each [1, 2, 3] as n (n)}<li class="flex items-center gap-3 px-4 py-3"><div class="h-3 w-40 animate-pulse rounded bg-field"></div><div class="ml-auto h-4 w-14 animate-pulse rounded bg-field"></div></li>{/each}
          {:else if !recent.length}
            <li class="px-4 py-8 text-center text-base text-fg-subtle">{t('Belum ada tool yang dipanggil agent.')}</li>
          {:else}
            {#each recent as log (log.id)}
              <li class="flex items-center gap-3 px-4 py-2.5">
                <span class="min-w-0 flex-1 truncate font-mono text-base">{log.toolName}</span>
                <span class="shrink-0 text-xs tabular-nums text-fg-faint">{timeAgo(log.timestamp)}</span>
                <Badge tone={statusTone(log.status)}>{log.status === 'waiting_approval' ? 'approval' : log.status}</Badge>
              </li>
            {/each}
          {/if}
        </ul>
      </section>

      <section aria-label={t('Proyek')}>
        <div class="mb-3 flex items-center justify-between">
          <h2 class="text-md font-semibold">{t('Proyek')}</h2>
          <button type="button" class="inline-flex items-center gap-1 text-sm text-fg-subtle hover:text-fg" onclick={() => router.navigate('projects')}>{t('Semua proyek')} <ArrowRight size={14} /></button>
        </div>
        <ul class="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface-raised">
          {#if projects === null}
            {#each [1, 2] as n (n)}<li class="px-4 py-3"><div class="h-3 w-32 animate-pulse rounded bg-field"></div></li>{/each}
          {:else if !projects.length}
            <li class="flex flex-col items-center px-4 py-8 text-center"><FolderGit2 size={18} class="text-fg-faint" /><p class="mt-2 text-base text-fg-subtle">{t('Proyek muncul saat agent memanggil')} <code class="font-mono">project_context</code>.</p></li>
          {:else}
            {#each projects as project (project.id)}
              <li>
                <button type="button" class="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover" onclick={() => router.navigate('projects')}>
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-base font-medium">{project.name}</span>
                    <span class="block truncate font-mono text-xs text-fg-faint">{project.root}</span>
                  </span>
                  {#if project.openTodos}<Badge tone="accent">{t('{v0} todo', { v0: project.openTodos })}</Badge>{/if}
                  {#if project.lastAgent}<span class="flex shrink-0 items-center gap-1.5 text-xs text-fg-subtle"><AgentAvatar name={project.lastAgent} size={16} />{timeAgo(project.lastActiveAt ?? project.updatedAt)}</span>{/if}
                </button>
              </li>
            {/each}
          {/if}
        </ul>
      </section>
    </div>

    <!-- Host resources, compact -->
    <section aria-label={t('Resource host')}>
      <h2 class="mb-3 text-md font-semibold">{t('Resource host')}</h2>
      <ResourceCharts {system} />
    </section>

    <section aria-label={t('Detail host')} class="space-y-3">
      <h2 class="text-md font-semibold">{t('Detail host')}</h2>
      <div class="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
        <SystemPanel {system} {service} />
        <StoragePanel {system} />
      </div>
      <div class="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1.4fr)_minmax(300px,1fr)]">
        <RuntimePanel {system} />
        <RiskPanel counts={dashboard.toolRiskCounts} total={dashboard.toolCount} />
      </div>
    </section>
  </div>
{/if}
