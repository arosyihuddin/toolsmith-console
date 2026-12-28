<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import { watchTopic } from '$lib/api/events';
  import { ArrowDown, ArrowUp, Cpu, LoaderCircle, RefreshCw, Settings2, Square } from '@lucide/svelte';
  import { errorMessage, serverApi, type ProcessList, type SystemProcess } from '$lib/api';
  import { Button, IconButton, Input, Modal, Panel, SearchInput, SegmentedControl, Skeleton, Switch } from '$lib/components/ui';
  import { toast } from '$lib/stores/toast.svelte';
  import { openSettings } from '$lib/stores/settings-dialog';
  import { formatDateTime } from '$lib/utils/format';
  import { formatBytes, formatUptime } from './shared.svelte';

  type SortKey = 'cpu' | 'memory' | 'pid' | 'name';
  let list = $state<ProcessList | null>(null);
  let error = $state('');
  let loading = $state(true);
  let query = $state('');
  let sort = $state<SortKey>('cpu');
  let descending = $state(true);
  let showKernel = $state(false);
  let limit = $state(100);
  let actionsEnabled = $state(false);

  let target = $state<SystemProcess | null>(null);
  let signal = $state<'TERM' | 'KILL'>('TERM');
  let typed = $state('');
  let stopping = $state(false);

  const filtered = $derived.by(() => {
    const q = query.trim().toLowerCase();
    const rows = (list?.processes ?? []).filter((p) => (showKernel || !p.kernel) && (!q || String(p.pid) === q || [p.name, p.command, p.user, p.unit, p.container].some((v) => v?.toLowerCase().includes(q))));
    const dir = descending ? -1 : 1;
    const value = (p: SystemProcess) => (sort === 'cpu' ? p.cpuPercent ?? -1 : sort === 'memory' ? p.memoryBytes : sort === 'pid' ? p.pid : 0);
    return rows.sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) * dir : (value(a) - value(b)) * dir || a.pid - b.pid));
  });
  const visible = $derived(filtered.slice(0, limit));
  const totals = $derived.by(() => {
    const rows = (list?.processes ?? []).filter((p) => !p.kernel);
    return { count: rows.length, cpu: rows.reduce((sum, p) => sum + (p.cpuPercent ?? 0), 0) };
  });

  let inFlight = false;
  async function load() {
    if (inFlight) return;
    inFlight = true;
    try { list = await serverApi.processes(); error = list.supported ? '' : 'Daftar proses hanya tersedia di server Linux'; }
    catch (err) { error = errorMessage(err, 'Daftar proses tidak bisa dimuat'); }
    finally { loading = false; inFlight = false; }
  }
  async function loadSettings() {
    try { actionsEnabled = (await serverApi.actionSettings()).enabled; } catch { actionsEnabled = false; }
  }

  function setSort(key: SortKey) {
    if (sort === key) descending = !descending;
    else { sort = key; descending = key !== 'name'; }
  }

  function ask(p: SystemProcess) { target = p; signal = 'TERM'; typed = ''; }
  // Processes of other users (root, mostly) are signalled through sudo.
  const needsSudo = $derived(!!target && !!list && target.uid !== list.selfUid && !list.canSignalOthers);

  async function confirmStop() {
    if (!target) return;
    const item = target;
    stopping = true;
    try {
      const { record, exited } = await serverApi.stopProcess({ pid: item.pid, startTicks: item.startTicks }, signal, item.critical ? typed.trim() : undefined);
      if (record.ok) (exited ? toast.success : toast.info).call(toast, exited ? t('{v0} berhenti', { v0: item.name }) : t('Sinyal terkirim ke {v0}', { v0: item.name }), t(record.message));
      else toast.error(t('{v0} tidak bisa dihentikan', { v0: item.name }), record.message);
      target = null;
      await load();
    } catch (err) {
      toast.error(t('Penghentian ditolak'), errorMessage(err, 'Proses tidak bisa dihentikan'));
    } finally { stopping = false; }
  }

  onMount(() => {
    void loadSettings();
    return watchTopic<ProcessList>('/api/server/processes', {
      onData: (data) => { list = data; error = data.supported ? '' : 'Daftar proses hanya tersedia di server Linux'; loading = false; },
      onError: (err) => { error = err.message || 'Daftar proses tidak bisa dimuat'; loading = false; },
      fallback: () => serverApi.processes(),
      every: 3_000,
    });
  });

  const COLS = 'grid grid-cols-[minmax(0,1fr)_96px_72px_64px_88px_minmax(0,140px)_36px] items-center gap-3';
  const cpuText = (p: SystemProcess) => (p.cpuPercent === undefined ? '' : p.cpuPercent.toFixed(1) + '%');
</script>

{#snippet header(key: SortKey, label: string, right = false)}
  <button type="button" class={['inline-flex items-center gap-1 hover:text-fg', right && 'justify-end', sort === key && 'text-fg-muted']} onclick={() => setSort(key)} aria-label={t('Urutkan menurut {v0}', { v0: t(label) })}>
    {t(label)}{#if sort === key}{#if descending}<ArrowDown size={11} />{:else}<ArrowUp size={11} />{/if}{/if}
  </button>
{/snippet}

<Panel title={t('Proses')} description={t('Semua proses di server ini, dengan pemakaian CPU dan memorinya.')}>
  {#snippet actions()}
    <IconButton label={t('Muat ulang')} onclick={() => { loading = true; void load(); }} disabled={loading}><RefreshCw size={15} class={loading && list ? 'animate-spin' : ''} /></IconButton>
  {/snippet}
  <div class="flex flex-col gap-2 border-b border-line p-3 lg:flex-row lg:items-center">
    <SearchInput class="flex-1" bind:value={query} placeholder={t('Cari nama, perintah, user, PID atau service…')} label={t('Cari proses')} />
    <div class="flex flex-wrap items-center gap-3">
      <SegmentedControl label={t('Urutan')} options={[{ value: 'cpu' as const, label: 'CPU' }, { value: 'memory' as const, label: 'Memori' }]} value={sort === 'cpu' || sort === 'memory' ? sort : 'cpu'} onchange={(value) => { sort = value; descending = true; }} />
      <label class="flex items-center gap-2 text-sm text-fg-subtle"><Switch checked={showKernel} label={t('Thread kernel')} onchange={(value) => (showKernel = value)} /> {t('Thread kernel')}</label>
    </div>
  </div>
  {#if error}<p class="border-b border-line bg-danger/5 px-4 py-2.5 text-sm text-danger" role="alert">{t(error)}</p>{/if}
  {#if list && !actionsEnabled}
    <div class="flex items-center gap-3 border-b border-line px-4 py-2">
      <p class="min-w-0 flex-1 text-xs text-fg-subtle">{t('Untuk menghentikan proses, izinkan aksi server untuk instance ini.')}</p>
      <Button size="sm" variant="ghost" onclick={() => openSettings('server')}><Settings2 size={14} /> {t('Buka pengaturan')}</Button>
    </div>
  {/if}

  {#if loading && !list}
    <div class="divide-y divide-line" aria-busy="true" aria-label={t('Memuat proses')}>
      {#each Array(8) as _, index (index)}<div class="flex items-center gap-3 px-4 py-3"><Skeleton class="h-3 w-48" /><Skeleton class="ml-auto h-3 w-24" /></div>{/each}
    </div>
  {:else if list?.supported}
    <div class="overflow-x-auto">
      <div class="min-w-[820px]">
        <div class="{COLS} border-b border-line px-4 py-2 text-xs text-fg-faint">
          {@render header('name', 'Nama')}
          <span>{t('User')}</span>
          {@render header('pid', 'PID', true)}
          {@render header('cpu', 'CPU', true)}
          {@render header('memory', 'Memori', true)}
          <span>{t('Service')}</span>
          <span></span>
        </div>
        <div class="divide-y divide-line">
          {#each visible as p (p.pid)}
            <div class="{COLS} px-4 py-2">
              <div class="min-w-0">
                <p class="truncate text-sm text-fg">{p.name}{#if p.threads > 1}<span class="ml-1.5 text-xs text-fg-faint">{t('{v0} thread', { v0: p.threads })}</span>{/if}</p>
                <p class="truncate font-mono text-xs text-fg-faint" title={p.command}>{p.command}</p>
              </div>
              <span class="truncate text-sm text-fg-subtle">{p.user}</span>
              <span class="text-right font-mono text-xs tabular-nums text-fg-subtle">{p.pid}</span>
              <span class={['text-right font-mono text-xs tabular-nums', (p.cpuPercent ?? 0) >= 50 ? 'text-warning' : 'text-fg-muted']}>{cpuText(p)}</span>
              <span class="text-right font-mono text-xs tabular-nums text-fg-muted" title={t('{v0}% dari RAM', { v0: p.memoryPercent })}>{p.memoryBytes ? formatBytes(p.memoryBytes) : ''}</span>
              <span class="truncate text-xs text-fg-subtle" title={p.container ? t('Container {v0}', { v0: p.container }) : p.unit ?? ''}>{p.container ?? p.unit?.replace(/\.service$/, '') ?? ''}</span>
              <span class="flex justify-end">
                <IconButton size="sm" label={p.protectedReason ? t(p.protectedReason) : !actionsEnabled ? t('Aksi server belum diizinkan untuk instance ini') : t('Hentikan {v0}', { v0: p.name })} disabled={!!p.protectedReason || !actionsEnabled} onclick={() => ask(p)}><Square size={13} /></IconButton>
              </span>
            </div>
          {/each}
        </div>
      </div>
    </div>
    {#if visible.length < filtered.length}
      <div class="border-t border-line p-3 text-center"><Button size="sm" onclick={() => (limit = filtered.length)}>{t('Tampilkan semua ({v0})', { v0: filtered.length })}</Button></div>
    {/if}
  {/if}
  <footer class="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-sm tabular-nums text-fg-subtle">
    <span>{t('{v0} dari {v1} proses', { v0: filtered.length, v1: totals.count })}</span>
    {#if list}<span class="inline-flex items-center gap-1.5"><Cpu size={13} /> {t('{v0}% dari {v1} core', { v0: totals.cpu.toFixed(0), v1: list.cpuCount })}</span>{/if}
  </footer>
</Panel>

<Modal open={target !== null} title={target ? t('Hentikan {v0}?', { v0: target.name }) : ''} width="max-w-lg" onclose={() => !stopping && (target = null)}>
  {#if target}
    <form id="stop-process" class="space-y-4 px-4 py-4" onsubmit={(event) => { event.preventDefault(); void confirmStop(); }}>
      <dl class="grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
        <dt class="text-fg-subtle">{t('PID')}</dt><dd class="font-mono tabular-nums text-fg">{target.pid}</dd>
        <dt class="text-fg-subtle">{t('User')}</dt><dd class="text-fg">{target.user}</dd>
        <dt class="text-fg-subtle">{t('Memori')}</dt><dd class="tabular-nums text-fg">{formatBytes(target.memoryBytes)}</dd>
        {#if target.startedAt}<dt class="text-fg-subtle">{t('Berjalan selama')}</dt><dd class="text-fg" title={formatDateTime(target.startedAt)}>{formatUptime(target.startedAt)}</dd>{/if}
        {#if target.unit || target.container}<dt class="text-fg-subtle">{t('Service')}</dt><dd class="truncate text-fg">{target.container ? t('Container {v0}', { v0: target.container }) : target.unit}</dd>{/if}
        <dt class="text-fg-subtle">{t('Perintah')}</dt><dd class="max-h-24 overflow-auto break-all font-mono text-xs text-fg-muted">{target.command}</dd>
      </dl>
      <SegmentedControl label={t('Cara menghentikan')} options={[{ value: 'TERM' as const, label: 'Hentikan (SIGTERM)' }, { value: 'KILL' as const, label: 'Paksa (SIGKILL)' }]} value={signal} onchange={(value) => (signal = value)} />
      <p class="text-xs leading-5 text-fg-subtle">{signal === 'TERM' ? t('Proses diminta berhenti dan sempat merapikan pekerjaannya. Sebagian program mengabaikan sinyal ini.') : t('Proses langsung dihentikan oleh kernel. Data yang belum tersimpan bisa hilang.')}</p>
      {#if target.unit || target.container}
        <p class="text-xs leading-5 text-warning">{t('Proses ini bagian dari {v0}. Kalau service-nya diatur untuk restart otomatis, proses bisa muncul lagi. Lebih aman stop lewat halaman Services.', { v0: target.container ?? target.unit })}</p>
      {/if}
      {#if needsSudo}
        <p class="text-sm text-warning">{t('Proses milik user lain butuh password sudo.')} <button type="button" class="underline underline-offset-2" onclick={() => openSettings('sudo')}>{t('Atur password sudo')}</button></p>
      {/if}
      {#if target.critical}
        <div class="space-y-1.5">
          <p class="text-sm text-fg-muted">{t('Proses ini penting untuk server. Ketik')} <span class="font-mono text-fg">{target.name}</span> {t('untuk melanjutkan.')}</p>
          <Input bind:value={typed} autocomplete="off" spellcheck="false" aria-label={t('Nama proses')} class="font-mono text-sm" />
        </div>
      {/if}
    </form>
  {/if}
  {#snippet footer()}
    <Button size="sm" disabled={stopping} onclick={() => (target = null)}>{t('Cancel')}</Button>
    <Button size="sm" variant="danger" type="submit" form="stop-process" disabled={stopping || needsSudo || (!!target?.critical && typed.trim() !== target?.name)}>
      {#if stopping}<LoaderCircle size={14} class="animate-spin" />{/if} {signal === 'KILL' ? t('Paksa berhenti') : t('Hentikan proses')}
    </Button>
  {/snippet}
</Modal>
