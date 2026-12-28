<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import { watchTopic } from '$lib/api/events';
  import { CalendarClock, RefreshCw, ScrollText } from '@lucide/svelte';
  import { errorMessage, serverApi, type CronJob, type ScheduleResult, type TimerJob } from '$lib/api';
  import { EmptyState, IconButton, Panel, SearchInput, SegmentedControl, Skeleton, StatusDot } from '$lib/components/ui';
  import { router } from '$lib/stores/router.svelte';
  import { formatDateTime } from '$lib/utils/format';
  import { logSelection, relativeTime } from '$features/server/shared.svelte';

  let result = $state<ScheduleResult | null>(null);
  let loading = $state(true);
  let error = $state('');
  let query = $state('');
  let kind = $state<'all' | 'timer' | 'cron'>('all');
  let now = $state(Date.now());

  type Job = TimerJob | CronJob;
  const jobs = $derived.by<Job[]>(() => {
    const q = query.trim().toLowerCase();
    const list: Job[] = [...(kind !== 'cron' ? result?.timers ?? [] : []), ...(kind !== 'timer' ? result?.cron ?? [] : [])];
    return list
      .filter((job) => !q || (job.kind === 'timer' ? [job.unit, job.description, job.activates, ...job.schedule] : [job.command, job.schedule, job.source, job.user]).some((v) => v?.toLowerCase().includes(q)))
      .sort((a, b) => (a.nextAt ?? '9').localeCompare(b.nextAt ?? '9'));
  });

  async function load() {
    try { result = await serverApi.schedule(); error = ''; now = Date.now(); }
    catch (err) { error = errorMessage(err, 'Jadwal tidak bisa dimuat'); }
    finally { loading = false; }
  }
  onMount(() => {
    const stop = watchTopic<ScheduleResult>('/api/server/schedule', {
      onData: (data) => { result = data; error = ''; now = Date.now(); loading = false; },
      onError: (err) => { error = err.message || 'Jadwal tidak bisa dimuat'; loading = false; },
      fallback: () => serverApi.schedule(),
      every: 30_000,
    });
    // Only redraws the relative times; no request.
    const tick = window.setInterval(() => (now = Date.now()), 15_000);
    return () => { stop(); window.clearInterval(tick); };
  });

  function openLogs(job: TimerJob) {
    if (!job.activates) return;
    logSelection.open([`systemd:${job.scope}:${job.activates}`]);
    router.navigate('server-logs');
  }
  /** OnCalendar=*-*-* 00:00:00 reads better without its key; monotonic rules keep theirs. */
  const rule = (text: string) => text.replace(/^OnCalendar=/, '');
  const failed = (job: Job) => job.kind === 'timer' && !!job.result && job.result !== 'success';
  const COLS = 'grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_128px_128px_36px] items-center gap-3';
</script>

<Panel title={t('Jadwal')} description={t('Timer systemd dan cron di server ini, diurutkan dari yang paling dekat berjalan.')}>
  {#snippet actions()}
    <IconButton label={t('Muat ulang')} onclick={() => { loading = true; void load(); }} disabled={loading}><RefreshCw size={15} class={loading ? 'animate-spin' : ''} /></IconButton>
  {/snippet}
  <div class="flex flex-col gap-2 border-b border-line p-3 lg:flex-row lg:items-center">
    <SearchInput class="flex-1" bind:value={query} placeholder={t('Cari nama, perintah atau jadwal…')} label={t('Cari jadwal')} />
    <SegmentedControl label={t('Jenis jadwal')} options={[{ value: 'all' as const, label: 'Semua' }, { value: 'timer' as const, label: 'Timer systemd' }, { value: 'cron' as const, label: 'Cron' }]} value={kind} onchange={(value) => (kind = value)} />
  </div>

  {#if error}<p class="border-b border-line bg-danger/5 px-4 py-2.5 text-sm text-danger" role="alert">{t(error)}</p>{/if}
  {#each result?.warnings ?? [] as warning (warning)}<p class="border-b border-line bg-warning/5 px-4 py-2 text-sm text-warning">{t(warning)}</p>{/each}

  {#if loading && !result}
    <div class="divide-y divide-line" aria-busy="true" aria-label={t('Memuat jadwal')}>
      {#each Array(6) as _, index (index)}<div class="flex items-center gap-3 px-4 py-3"><Skeleton class="h-3 w-48" /><Skeleton class="ml-auto h-3 w-24" /></div>{/each}
    </div>
  {:else if jobs.length === 0}
    <EmptyState icon={CalendarClock} title={(result?.timers.length || result?.cron.length) ? t('Tidak ada jadwal yang cocok') : t('Belum ada jadwal')} description={(result?.timers.length || result?.cron.length) ? t('Ubah filter atau kata pencarian.') : t('Tidak ada timer systemd atau cron yang terbaca di server ini.')} />
  {:else}
    <div class="overflow-x-auto">
      <div class="min-w-[760px]">
        <div class="{COLS} border-b border-line px-4 py-2 text-xs text-fg-faint"><span>{t('Nama')}</span><span>{t('Jadwal')}</span><span>{t('Berikutnya')}</span><span>{t('Terakhir')}</span><span></span></div>
        <div class="divide-y divide-line">
          {#each jobs as job (job.id)}
            <div class="{COLS} px-4 py-2.5">
              <div class="min-w-0">
                {#if job.kind === 'timer'}
                  <p class="flex items-baseline gap-2 truncate text-sm text-fg">{job.unit.replace(/\.timer$/, '')}{#if job.scope === 'user'}<span class="text-xs text-fg-faint">{t('user')}</span>{/if}</p>
                  {#if job.description}<p class="truncate text-xs text-fg-subtle" title={job.description}>{job.description}</p>{/if}
                {:else}
                  <p class="truncate font-mono text-xs text-fg" title={job.command}>{job.command}</p>
                  <p class="truncate text-xs text-fg-subtle">{t('Cron')}, {job.source}{job.user ? `, ${job.user}` : ''}</p>
                {/if}
              </div>
              <div class="min-w-0 font-mono text-xs text-fg-subtle">
                {#if job.kind === 'timer'}
                  {#each job.schedule as item (item)}<p class="truncate" title={item}>{rule(item)}</p>{:else}<p class="text-fg-faint">—</p>{/each}
                {:else}
                  <p class="truncate">{job.schedule}</p>
                {/if}
              </div>
              <span class="text-sm tabular-nums text-fg-muted" title={job.nextAt ? formatDateTime(job.nextAt) : ''}>{job.nextAt ? relativeTime(job.nextAt, now) : job.kind === 'cron' && job.schedule === '@reboot' ? t('saat boot') : '—'}</span>
              <span class="flex items-center gap-2 text-sm tabular-nums text-fg-subtle" title={job.kind === 'timer' && job.lastAt ? formatDateTime(job.lastAt) + (job.result ? ', ' + job.result : '') : ''}>
                {#if job.kind === 'timer' && job.lastAt}<StatusDot tone={failed(job) ? 'danger' : 'success'} />{relativeTime(job.lastAt, now)}{:else}<span class="text-fg-faint">—</span>{/if}
              </span>
              <span class="flex justify-end">
                {#if job.kind === 'timer' && job.activates}<IconButton label={t('Lihat log {v0}', { v0: job.activates })} size="sm" onclick={() => openLogs(job)}><ScrollText size={14} /></IconButton>{/if}
              </span>
            </div>
          {/each}
        </div>
      </div>
    </div>
  {/if}

  {#if result?.cronFolders.length}
    <div class="border-t border-line px-4 py-3">
      <h3 class="text-sm font-medium text-fg">{t('Folder cron')}</h3>
      <dl class="mt-2 space-y-1.5">
        {#each result.cronFolders as folder (folder.path)}
          <div class="flex gap-3 text-sm"><dt class="w-40 shrink-0 font-mono text-xs leading-5 text-fg-subtle">{folder.path}</dt><dd class="min-w-0 font-mono text-xs leading-5 text-fg-muted">{folder.scripts.join(', ')}</dd></div>
        {/each}
      </dl>
    </div>
  {/if}
  <footer class="border-t border-line px-4 py-2.5 text-sm tabular-nums text-fg-subtle">{t('{v0} timer, {v1} cron', { v0: result?.timers.length ?? 0, v1: result?.cron.length ?? 0 })}</footer>
</Panel>
