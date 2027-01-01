<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import { Boxes, History, RefreshCw, Trash2 } from '@lucide/svelte';
  import { errorMessage, serverApi, type ServerOverview, type ServerService, type ServiceSource } from '$lib/api';
  import { watchTopic } from '$lib/api/events';
  import { EmptyState, IconButton, OptionDropdown, Panel, SearchInput, SegmentedControl, Skeleton, StatusDot, Switch } from '$lib/components/ui';
  import ServiceDetail from '$features/server/ServiceDetail.svelte';
  import { uniqueKeys } from '$features/server/keys';
  import ActionHistory from '$features/server/ActionHistory.svelte';
  import DockerCleanup from '$features/server/DockerCleanup.svelte';
  import { formatBytes, formatPorts, formatUptime, isProblem, serviceOrder, sourceMeta, statusMeta } from '$features/server/shared.svelte';

  const SOURCES: ServiceSource[] = ['docker', 'pm2', 'nginx', 'systemd'];
  type StatusFilter = 'all' | 'running' | 'problem' | 'stopped';

  let overview = $state<ServerOverview | null>(null);
  let loading = $state(true);
  let error = $state('');
  let source = $state<ServiceSource | 'all'>('all');
  let statusFilter = $state<StatusFilter>('all');
  let query = $state('');
  let allUnits = $state(false);
  let selected = $state<ServerService | null>(null);
  let historyOpen = $state(false);
  let cleanupOpen = $state(false);

  /** After an action: reload the list and keep the open detail in step with it. */
  async function refreshAfterAction() {
    await load(true);
    if (selected) selected = services.find((item) => item.id === selected?.id) ?? selected;
  }
  let now = $state(Date.now());

  const services = $derived(overview?.services ?? []);
  const isStopped = (s: ServerService) => s.status === 'stopped' || s.status === 'exited';
  const statusOptions = $derived.by(() => {
    const count = (test: (s: ServerService) => boolean) => services.filter(test).length;
    return [
      { value: 'all' as const, label: t('Semua {v0}', { v0: services.length }) },
      { value: 'running' as const, label: t('Running {v0}', { v0: count((s) => s.status === 'running') }) },
      { value: 'problem' as const, label: t('Bermasalah {v0}', { v0: count(isProblem) }) },
      { value: 'stopped' as const, label: t('Berhenti {v0}', { v0: count(isStopped) }) },
    ];
  });
  const sourceOptions = $derived([
    { value: 'all' as const, label: 'Semua sumber' },
    ...SOURCES.map((src) => {
      const status = overview?.sources[src];
      return { value: src, label: sourceMeta[src].label, description: status?.available ? `${status.count} service` : status?.error ?? 'Tidak tersedia' };
    }),
  ]);
  // Sources that are installed but could not be read completely.
  const sourceWarnings = $derived(overview ? SOURCES.filter((src) => overview!.sources[src].available && overview!.sources[src].error).map((src) => `${sourceMeta[src].label}: ${overview!.sources[src].error}`) : []);
  const missing = $derived(overview ? SOURCES.filter((src) => !overview!.sources[src].available).map((src) => sourceMeta[src].label) : []);

  const visible = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return services
      .filter((s) => source === 'all' || s.source === source)
      .filter((s) => statusFilter === 'all' || (statusFilter === 'running' ? s.status === 'running' : statusFilter === 'problem' ? isProblem(s) : isStopped(s)))
      .filter((s) => !q || [s.name, s.description, s.group, s.state, formatPorts(s)].some((v) => v?.toLowerCase().includes(q)))
      .sort(serviceOrder);
  });

  /** One group per source; inside it, rows of one compose project / namespace stay together. */
  const groups = $derived(
    SOURCES.map((src) => ({
      source: src,
      items: visible.filter((s) => s.source === src).sort((a, b) => (a.group ?? '\uffff').localeCompare(b.group ?? '\uffff') || serviceOrder(a, b)),
    })).filter((g) => g.items.length),
  );

  /** The one detail that tells rows apart: compose project, scope, namespace or upstream. */
  function secondary(s: ServerService): string {
    if (s.source === 'docker') return s.group ?? s.description ?? '';
    if (s.source === 'systemd') return (s.group === 'user' ? 'user, ' : '') + (s.description ?? '');
    return [s.group, s.description].filter(Boolean).join(', ');
  }

  let inFlight = false;
  async function load(force = false) {
    if (inFlight && !force) return;
    inFlight = true;
    try {
      overview = await serverApi.overview(allUnits);
      error = '';
      now = Date.now();
    }
    catch (err) { error = errorMessage(err, 'Daftar service tidak bisa dimuat'); }
    finally { loading = false; inFlight = false; }
  }

  // Pushed by the runtime while this page is open; re-subscribes when the unit filter changes.
  $effect(() => {
    const all = allUnits;
    return watchTopic<ServerOverview>('/api/server/overview' + (all ? '?all=1' : ''), {
      onData: (data) => {
        // Ignore malformed payloads; they must not erase a valid result.
        if (!data || !Array.isArray(data.services) || !data.sources) return;
        overview = data;
        error = '';
        now = Date.now();
        loading = false;
      },
      onError: (err) => { error = err.message || 'Daftar service tidak bisa dimuat'; loading = false; },
      fallback: () => serverApi.overview(all),
      every: 5_000,
    });
  });

  onMount(() => {
    const onInstanceChange = () => { overview = null; loading = true; error = ''; void load(true); };
    window.addEventListener('toolsmith-console:instance-change', onInstanceChange);
    return () => window.removeEventListener('toolsmith-console:instance-change', onInstanceChange);
  });

  const cpu = (s: ServerService) => (s.cpuPercent === undefined ? '' : s.cpuPercent.toFixed(1) + '%');
</script>

<Panel title={t('Services')} description={t('Yang berjalan di server ini, dari Docker, PM2, Nginx dan systemd.')}>
  {#snippet actions()}
    {#if overview?.sources.docker.available}<IconButton label={t('Bersihkan Docker')} onclick={() => (cleanupOpen = true)}><Trash2 size={15} /></IconButton>{/if}
    <IconButton label={t('Riwayat aksi')} onclick={() => (historyOpen = true)}><History size={15} /></IconButton>
    <IconButton label={t('Muat ulang')} onclick={() => { loading = true; void load(); }} disabled={loading}><RefreshCw size={15} class={loading ? 'animate-spin' : ''} /></IconButton>
  {/snippet}

  <div class="flex flex-col gap-2 border-b border-line p-3 lg:flex-row lg:items-center">
    <SearchInput class="flex-1" bind:value={query} placeholder={t('Cari nama, image atau port…')} label={t('Cari service')} />
    <div class="flex flex-wrap items-center gap-2">
      <SegmentedControl label={t('Filter status')} options={statusOptions} value={statusFilter} onchange={(value) => (statusFilter = value)} />
      <OptionDropdown label={t('Filter sumber')} options={sourceOptions} value={source} width="w-56" class="w-40" onchange={(value) => (source = value)} />
    </div>
  </div>

  {#if error}
    <p class="border-b border-line bg-danger/5 px-4 py-2.5 text-sm text-danger" role="alert">{t(error)}</p>
  {/if}
  {#each sourceWarnings as warning (warning)}
    <p class="border-b border-line bg-warning/5 px-4 py-2 text-sm text-warning">{t(warning)}</p>
  {/each}

  {#if loading && !overview}
    <div class="divide-y divide-line" aria-busy="true" aria-label={t('Memuat service')}>
      {#each Array(8) as _, index (index)}<div class="flex items-center gap-3 px-4 py-3"><Skeleton class="h-2 w-2 rounded-full" /><Skeleton class="h-3 w-48" /><Skeleton class="ml-auto h-3 w-24" /></div>{/each}
    </div>
  {:else if visible.length === 0}
    <EmptyState icon={Boxes} title={services.length ? t('Tidak ada service yang cocok') : t('Belum ada service')} description={services.length ? t('Ubah filter atau kata pencarian.') : t('Docker, PM2, Nginx dan systemd tidak menemukan apa pun di server ini.')} />
  {:else}
    <div class="overflow-x-auto lg:overflow-visible">
      <div class="min-w-[760px] lg:min-w-0">
        <div class="grid grid-cols-[minmax(0,1fr)_112px_88px_64px_72px_56px_minmax(0,160px)] items-center gap-3 border-b border-line px-4 py-2 text-xs text-fg-faint">
          <span>{t('Nama')}</span><span>{t('Status')}</span><span>{t('Uptime')}</span><span class="text-right">{t('CPU')}</span><span class="text-right">{t('Memori')}</span><span class="text-right">{t('Restart')}</span><span>{t('Port')}</span>
        </div>
        {#each groups as group (group.source)}
          <section aria-label={t(sourceMeta[group.source].label)}>
            <div class="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-surface-raised/95 px-4 py-2 backdrop-blur">
              <span class="text-xs font-semibold text-fg">{t(sourceMeta[group.source].label)}</span>
              <span class="ml-auto text-xs tabular-nums text-fg-faint">{group.items.length}</span>
            </div>
            <div class="divide-y divide-line">
              {#each uniqueKeys(group.items, (item) => item.id) as { key, item: service } (key)}
                <button type="button" class="grid w-full grid-cols-[minmax(0,1fr)_112px_88px_64px_72px_56px_minmax(0,160px)] items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-hover/60 focus-visible:bg-surface-hover/60 focus-visible:outline-none" onclick={() => (selected = service)}>
                  <span class="flex min-w-0 items-baseline gap-2">
                    <span class="truncate text-sm text-fg">{service.name}</span>
                    {#if secondary(service)}<span class="min-w-0 truncate text-xs text-fg-faint" title={service.description ?? ''}>{secondary(service)}</span>{/if}
                  </span>
                  <span class="flex items-center gap-2 text-sm" title={service.state}>
                    <StatusDot tone={statusMeta[service.status].dot} pulse={service.status === 'restarting'} />
                    <span class={service.status === 'failed' ? 'text-danger' : service.status === 'restarting' ? 'text-warning' : 'text-fg-muted'}>{t(statusMeta[service.status].label)}</span>
                  </span>
                  <span class="text-sm tabular-nums text-fg-subtle">{service.startedAt ? formatUptime(service.startedAt, now) : ''}</span>
                  <span class="text-right font-mono text-xs tabular-nums text-fg-subtle">{cpu(service)}</span>
                  <span class="text-right font-mono text-xs tabular-nums text-fg-subtle">{service.memoryBytes ? formatBytes(service.memoryBytes) : ''}</span>
                  <span class={['text-right font-mono text-xs tabular-nums', (service.restarts ?? 0) > 5 ? 'text-warning' : 'text-fg-subtle']}>{service.restarts || ''}</span>
                  <span class="truncate font-mono text-xs text-fg-subtle" title={formatPorts(service)}>{formatPorts(service)}</span>
                </button>
              {/each}
            </div>
          </section>
        {/each}
      </div>
    </div>
  {/if}

  <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-sm text-fg-subtle">
    <span class="tabular-nums">{t('{v0} dari {v1} service', { v0: visible.length, v1: services.length })}{#if missing.length}<span class="text-fg-faint">{t('. Tidak terpasang: {v0}', { v0: missing.join(', ') })}</span>{/if}</span>
    {#if overview?.sources.systemd.available}
      <label class="flex items-center gap-2" title={t('Tampilkan juga unit yang tidak aktif dan unit sekali jalan yang sudah selesai')}>
        <Switch checked={allUnits} label={t('Semua unit systemd')} onchange={(value) => (allUnits = value)} /> {t('Semua unit systemd')}
      </label>
    {/if}
  </footer>
</Panel>

<ServiceDetail service={selected} onclose={() => (selected = null)} onchanged={() => void refreshAfterAction()} />
<ActionHistory open={historyOpen} onclose={() => (historyOpen = false)} />
<DockerCleanup open={cleanupOpen} onclose={() => (cleanupOpen = false)} ondone={() => void refreshAfterAction()} />
