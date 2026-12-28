<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { ExternalLink, RefreshCw } from '@lucide/svelte';
  import { errorMessage, serverApi, type LogLine, type ServerService } from '$lib/api';
  import { Button, CodeSkeleton, IconButton, KeyValue, ListSkeleton, Modal, SegmentedControl, StatusDot } from '$lib/components/ui';
  import { router } from '$lib/stores/router.svelte';
  import { formatDateTime } from '$lib/utils/format';
  import ServiceActions from './ServiceActions.svelte';
  import { formatBytes, formatPorts, formatUptime, levelClass, logSelection, sourceMeta, statusMeta } from './shared.svelte';

  interface Props { service: ServerService | null; onclose: () => void; onchanged?: () => void }
  let { service, onclose, onchanged }: Props = $props();

  let detail = $state<Record<string, unknown> | null>(null);
  let detailError = $state('');
  let lines = $state<LogLine[] | null>(null);
  let logError = $state('');
  let tab = $state<'info' | 'logs'>('info');
  let loadedFor = '';

  async function loadDetail(id: string) {
    detail = null; detailError = '';
    try { detail = (await serverApi.detail(id)).detail; }
    catch (error) { detailError = errorMessage(error, 'Detail tidak bisa dimuat'); }
  }
  async function loadLogs(id: string) {
    lines = null; logError = '';
    try { lines = (await serverApi.logs(id, { lines: 200 })).lines; }
    catch (error) { logError = errorMessage(error, 'Log tidak bisa dimuat'); lines = []; }
  }

  $effect(() => {
    const id = service?.id;
    if (!id || id === loadedFor) return;
    loadedFor = id;
    tab = 'info';
    lines = null;
    void loadDetail(id);
  });
  $effect(() => {
    if (tab === 'logs' && service && lines === null) void loadLogs(service.id);
  });

  function close() { loadedFor = ''; onclose(); }
  function openInLogs() {
    if (!service) return;
    logSelection.open([service.id]);
    close();
    router.navigate('server-logs');
  }

  const LABELS: Record<string, string> = {
    containerId: 'Container ID', image: 'Image', command: 'Perintah', workingDir: 'Folder kerja', createdAt: 'Dibuat', startedAt: 'Mulai',
    finishedAt: 'Terakhir berhenti', stoppedAt: 'Berhenti', exitCode: 'Exit code', exitStatus: 'Exit status', error: 'Error', restarts: 'Restart',
    restartPolicy: 'Kebijakan restart', unit: 'Unit', scope: 'Scope', type: 'Tipe', user: 'User', group: 'Group', unitFile: 'File unit',
    unitFileState: 'Status enable', result: 'Hasil', tasks: 'Task', memoryPeakBytes: 'Memori puncak', pmId: 'PM2 ID', script: 'Script',
    cwd: 'Folder', interpreter: 'Interpreter', mode: 'Mode', instances: 'Instance', version: 'Versi aplikasi', nodeVersion: 'Versi Node',
    autorestart: 'Restart otomatis', watch: 'Watch', unstableRestarts: 'Restart tidak stabil', outLog: 'Log stdout', errLog: 'Log stderr',
    configPath: 'Config', sites: 'Jumlah site', accessLog: 'Access log', errorLog: 'Error log', root: 'Root', file: 'File config', line: 'Baris',
    tty: 'TTY',
  };
  const MONO = new Set(['command', 'image', 'script', 'unitFile', 'file', 'configPath', 'workingDir', 'cwd', 'outLog', 'errLog', 'accessLog', 'errorLog', 'containerId', 'root']);
  const SKIP = new Set(['envKeys', 'mounts', 'networks', 'health', 'compose', 'listen', 'serverNames', 'upstreams', 'certificate', 'errors', 'key', 'memory', 'processes', 'processCount']);

  function show(value: unknown, key: string): string {
    if (typeof value === 'boolean') return value ? 'Ya' : 'Tidak';
    if (typeof value === 'number' && key.endsWith('Bytes')) return formatBytes(value);
    if (typeof value === 'string' && /At$/.test(key)) return formatDateTime(value);
    return String(value);
  }
  const entries = $derived(detail ? Object.entries(detail).filter(([key, value]) => !SKIP.has(key) && value !== undefined && value !== null && value !== '') : []);
  const list = (key: string) => (Array.isArray(detail?.[key]) ? (detail![key] as unknown[]) : []);
  const obj = (key: string) => (detail?.[key] && typeof detail[key] === 'object' && !Array.isArray(detail[key]) ? (detail[key] as Record<string, unknown>) : null);
  const daysLeft = (iso: unknown) => (typeof iso === 'string' ? Math.floor((new Date(iso).getTime() - Date.now()) / 86_400_000) : null);
  const subtitle = $derived(service ? [sourceMeta[service.source].label, service.group].filter(Boolean).join(', ') : '');
</script>

{#snippet section(title: string)}
  <h4 class="mb-2 text-sm font-medium text-fg">{t(title)}</h4>
{/snippet}

<Modal open={service !== null} title={service?.name ?? ''} description={subtitle} onclose={close} width="max-w-3xl">
  {#if service}
    <div class="grid grid-cols-2 gap-x-6 gap-y-3 border-b border-line px-5 py-4 sm:grid-cols-5">
      <div class="min-w-0">
        <p class="text-xs text-fg-faint">{t('Status')}</p>
        <p class="mt-0.5 flex items-center gap-2 text-sm text-fg" title={service.state}><StatusDot tone={statusMeta[service.status].dot} />{t(statusMeta[service.status].label)}</p>
      </div>
      <KeyValue label={t('Uptime')} value={service.startedAt ? formatUptime(service.startedAt) : '—'} />
      <KeyValue label={t('CPU')} value={service.cpuPercent === undefined ? '—' : service.cpuPercent.toFixed(1) + '%'} />
      <KeyValue label={t('Memori')} value={formatBytes(service.memoryBytes)} />
      <KeyValue label={t('Port')} value={formatPorts(service) || '—'} mono />
    </div>

    <ServiceActions {service} ondone={() => { onchanged?.(); if (service) void loadDetail(service.id); }} />

    <div class="flex items-center justify-between gap-2 border-b border-line px-5 py-2.5">
      <SegmentedControl label={t('Tampilan detail')} options={[{ value: 'info' as const, label: 'Info' }, ...(service.hasLogs ? [{ value: 'logs' as const, label: 'Log' }] : [])]} value={tab} onchange={(value) => (tab = value)} />
      <div class="flex items-center gap-1">
        {#if tab === 'logs'}<IconButton label={t('Muat ulang log')} size="sm" onclick={() => service && loadLogs(service.id)}><RefreshCw size={14} /></IconButton>{/if}
        {#if service.hasLogs}<Button size="sm" variant="ghost" onclick={openInLogs}><ExternalLink size={14} /> {t('Buka di Log server')}</Button>{/if}
      </div>
    </div>

    {#if tab === 'info'}
      {#if detailError}
        <p class="bg-danger/5 px-5 py-3 text-sm text-danger" role="alert">{t(detailError)}</p>
      {:else if !detail}
        <ListSkeleton rows={4} leading={false} label={t('Memuat detail')} />
      {:else}
        <div class="divide-y divide-line">
          <dl class="grid grid-cols-1 gap-x-6 gap-y-3 px-5 py-4 sm:grid-cols-2">
            {#each entries as [key, value] (key)}
              <KeyValue label={LABELS[key] ?? key} value={show(value, key)} mono={MONO.has(key)} />
            {/each}
          </dl>

          {#if obj('memory')}
            {@const memory = obj('memory')!}
            {@const procs = list('processes') as { pid: number; name: string; command: string; memoryRssBytes: number }[]}
            <div class="px-5 py-4">
              {@render section('Memori')}
              <dl class="grid grid-cols-3 gap-x-6 gap-y-3">
                <KeyValue label={t('Total')} value={formatBytes(Number(memory.totalBytes))} />
                <KeyValue label={t('Proses')} value={formatBytes(Number(memory.processBytes))} />
                <KeyValue label={t('Cache file')} value={formatBytes(Number(memory.cacheBytes))} />
              </dl>
              <p class="mt-2 text-xs text-fg-subtle">{t('Total dari systemd ikut menghitung cache file, yang bisa diambil kembali oleh sistem kapan saja.')}</p>
              {#if procs.length}
                <ul class="mt-3 divide-y divide-line rounded-lg border border-line">
                  {#each procs as proc (proc.pid)}
                    <li class="flex items-center gap-3 px-3 py-2">
                      <div class="min-w-0 flex-1">
                        <p class="text-sm text-fg">{proc.name} <span class="text-fg-faint">{t('PID {v0}', { v0: proc.pid })}</span></p>
                        <p class="truncate font-mono text-xs text-fg-subtle" title={proc.command}>{proc.command}</p>
                      </div>
                      <span class="text-sm tabular-nums text-fg-muted">{formatBytes(proc.memoryRssBytes)}</span>
                    </li>
                  {/each}
                </ul>
                {#if Number(detail.processCount) > procs.length}<p class="mt-2 text-xs text-fg-faint">{t('{v0} proses lain tidak ditampilkan', { v0: Number(detail.processCount) - procs.length })}</p>{/if}
              {/if}
            </div>
          {/if}

          {#if obj('health')}
            {@const health = obj('health')!}
            <div class="px-5 py-4">
              {@render section('Healthcheck')}
              <p class="text-sm"><span class={health.status === 'healthy' ? 'text-success' : health.status === 'unhealthy' ? 'text-danger' : 'text-warning'}>{health.status}</span>{#if Number(health.failingStreak) > 0}<span class="text-fg-subtle">{t(', gagal {v0} kali berturut-turut', { v0: health.failingStreak })}</span>{/if}</p>
              {#if health.last}<pre class="mt-2 max-h-32 overflow-auto whitespace-pre-wrap font-mono text-xs text-fg-subtle">{health.last}</pre>{/if}
            </div>
          {/if}
          {#if obj('compose')}
            {@const compose = obj('compose')!}
            <div class="px-5 py-4">
              {@render section('Docker Compose')}
              <dl class="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                <KeyValue label={t('Project')} value={String(compose.project)} mono />
                <KeyValue label={t('Service')} value={String(compose.service ?? '—')} mono />
                {#if compose.configFiles}<div class="sm:col-span-2"><KeyValue label={t('File compose')} value={String(compose.configFiles)} mono /></div>{/if}
              </dl>
            </div>
          {/if}
          {#if list('serverNames').length || list('upstreams').length}
            <div class="px-5 py-4">
              {@render section('Routing')}
              <dl class="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                {#if list('serverNames').length}<KeyValue label={t('Domain')} value={list('serverNames').join(', ')} mono />{/if}
                {#if list('listen').length}<KeyValue label={t('Listen')} value={(list('listen') as { port: number; ssl: boolean }[]).map((l) => l.port + (l.ssl ? ' ssl' : '')).join(', ')} mono />{/if}
              </dl>
              {#if list('upstreams').length}
                <table class="mt-3 w-full text-left font-mono text-xs">
                  <tbody class="divide-y divide-line">
                    {#each list('upstreams') as upstream, i (i)}
                      {@const u = upstream as { location: string; target: string }}
                      <tr><td class="w-1/3 py-1.5 pr-3 text-fg-faint">{u.location}</td><td class="py-1.5 text-fg-muted">{u.target}</td></tr>
                    {/each}
                  </tbody>
                </table>
              {/if}
            </div>
          {/if}
          {#if obj('certificate')}
            {@const cert = obj('certificate')!}
            {@const left = daysLeft(cert.validTo)}
            <div class="px-5 py-4">
              {@render section('Sertifikat SSL')}
              {#if cert.validTo}
                <p class={['text-sm', left !== null && left < 0 ? 'text-danger' : left !== null && left < 14 ? 'text-warning' : 'text-fg-muted']}>{t('{v0}, sampai {v1}', { v0: left !== null && left < 0 ? t('Sudah kedaluwarsa') : `Berlaku ${left} hari lagi`, v1: formatDateTime(String(cert.validTo)) })}</p>
              {:else}
                <p class="text-sm text-fg-subtle">{t('Tanggal kedaluwarsa tidak terbaca ({v0}).', { v0: cert.error })}</p>
              {/if}
              <p class="mt-1 break-all font-mono text-xs text-fg-faint">{cert.path}</p>
            </div>
          {/if}
          {#if list('mounts').length}
            <div class="px-5 py-4">
              {@render section('Mount')}
              <table class="w-full text-left font-mono text-xs">
                <tbody class="divide-y divide-line">
                  {#each list('mounts') as mount, i (i)}
                    {@const m = mount as { type: string; source: string; target: string; readOnly: boolean }}
                    <tr><td class="break-all py-1.5 pr-3 text-fg-muted">{m.source}</td><td class="break-all py-1.5 pr-3 text-fg-muted">{m.target}</td><td class="py-1.5 text-right text-fg-faint">{m.type}{m.readOnly ? t(', ro') : ''}</td></tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
          {#if list('networks').length || list('envKeys').length}
            <div class="space-y-3 px-5 py-4">
              {#if list('networks').length}
                <KeyValue label={t('Network')} value={(list('networks') as { name: string; ip?: string }[]).map((n) => n.name + (n.ip ? ` (${n.ip})` : '')).join(', ')} mono />
              {/if}
              {#if list('envKeys').length}
                <div>
                  <p class="text-xs text-fg-faint">{t('Variabel environment, {v0}. Hanya nama yang ditampilkan.', { v0: list('envKeys').length })}</p>
                  <p class="mt-1.5 flex flex-wrap gap-1">{#each list('envKeys') as key (key)}<span class="rounded-md bg-surface-active px-1.5 py-0.5 font-mono text-xs text-fg-subtle">{key}</span>{/each}</p>
                </div>
              {/if}
            </div>
          {/if}
          {#if list('errors').length}
            <p class="px-5 py-3 text-sm text-warning">{list('errors').join('; ')}</p>
          {/if}
        </div>
      {/if}
    {:else if logError}
      <p class="bg-danger/5 px-5 py-3 text-sm text-danger" role="alert">{t(logError)}</p>
    {:else if lines === null}
      <div class="px-5 py-4"><CodeSkeleton lines={8} label={t('Memuat log')} /></div>
    {:else if lines.length === 0}
      <p class="px-5 py-6 text-sm text-fg-subtle">{t('Service ini belum menulis log.')}</p>
    {:else}
      <div class="bg-canvas px-5 py-3 font-mono text-xs leading-5">
        {#each lines as line, i (i)}
          <div class="flex gap-3"><span class="w-16 shrink-0 tabular-nums text-fg-faint">{line.t ? new Date(line.t).toLocaleTimeString([], { hour12: false }) : ''}</span><span class={['min-w-0 flex-1 whitespace-pre-wrap break-all', levelClass[line.level ?? 'info']]}>{line.text}</span></div>
        {/each}
      </div>
    {/if}
  {/if}
</Modal>
