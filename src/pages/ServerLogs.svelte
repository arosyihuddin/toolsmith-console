<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount, tick, untrack } from 'svelte';
  import { ChartColumn, Check, Download, Eraser, Pause, Play, Plus, RefreshCw, Regex, X, Layers2 } from '@lucide/svelte';
  import { errorMessage, serverApi, type CustomLogFile, type LogLevel, type LogLine, type ServerOverview, type ServerService } from '$lib/api';
  import { watchTopic } from '$lib/api/events';
  import { Button, EmptyState, IconButton, Modal, OptionDropdown, SearchInput, Skeleton, StatusDot, Switch } from '$lib/components/ui';
  import { readString, writeString } from '$lib/utils/storage';
  import AccessSummaryPanel from '$features/server/AccessSummaryPanel.svelte';
  import { uniqueKeys } from '$features/server/keys';
  import { levelClass, logSelection, serviceOrder, sourceMeta, statusMeta } from '$features/server/shared.svelte';
  import type { ServiceSource } from '$lib/api';

  const MAX_SELECTED = 6;
  const MAX_LINES = 5_000;   // kept in the browser
  const MAX_RENDER = 1_500;  // rows drawn at once
  const SELECTION_KEY = 'toolsmith-server-log-selection';
  const LEVELS: LogLevel[] = ['error', 'warn', 'info', 'debug'];
  /** What history to load: a number of lines per source, or a time window. */
  const WINDOWS = [
    { value: 'lines:100', label: '100 baris terakhir', lines: 100, minutes: 0 },
    { value: 'lines:300', label: '300 baris terakhir', lines: 300, minutes: 0 },
    { value: 'lines:1000', label: '1.000 baris terakhir', lines: 1000, minutes: 0 },
    { value: 'lines:2000', label: '2.000 baris terakhir', lines: 2000, minutes: 0 },
    { value: 'time:15', label: '15 menit terakhir', lines: 2000, minutes: 15 },
    { value: 'time:60', label: '1 jam terakhir', lines: 2000, minutes: 60 },
    { value: 'time:360', label: '6 jam terakhir', lines: 2000, minutes: 360 },
    { value: 'time:1440', label: '24 jam terakhir', lines: 2000, minutes: 1440 },
  ] as const;
  type WindowValue = (typeof WINDOWS)[number]['value'];

  type Row = LogLine & { seq: number };

  let services = $state<ServerService[]>([]);
  let files = $state<CustomLogFile[]>([]);
  let pickerQuery = $state('');
  function savedSelection(): string[] {
    const handedOver = logSelection.take();
    if (handedOver.length) return handedOver;
    try {
      const saved = JSON.parse(readString(SELECTION_KEY) ?? '[]') as unknown;
      return Array.isArray(saved) ? saved.filter((s): s is string => typeof s === 'string').slice(0, MAX_SELECTED) : [];
    } catch { return []; }
  }
  let selected = $state<string[]>(savedSelection());
  let lines = $state<Row[]>([]);
  let loading = $state(false);
  let errors = $state<Record<string, string>>({});
  let warnings = $state<string[]>([]);
  let live = $state(true);
  let paused = $state(false);
  let pausedBuffer: Row[] = [];
  let pausedCount = $state(0);
  let dropped = $state(0);
  let streamState = $state<'off' | 'connecting' | 'on' | 'error'>('off');
  let windowValue = $state<WindowValue>('lines:300');
  const historyWindow = $derived(WINDOWS.find((w) => w.value === windowValue) ?? WINDOWS[1]);
  let levels = $state<Set<LogLevel>>(new Set(LEVELS));
  let query = $state('');
  let useRegex = $state(false);
  let collapse = $state(true);
  let showSummary = $state(false);
  let scroller = $state<HTMLDivElement | null>(null);
  let stickToBottom = true;
  let seq = 0;
  let addingFile = $state(false);
  let newFilePath = $state('');
  let newFileLabel = $state('');
  let fileError = $state('');
  let context = $state<{ at: string; rows: Row[]; loading: boolean; all: boolean; error: string } | null>(null);

  const byId = $derived(new Map(services.map((s) => [s.id, s])));
  const fileId = (path: string) => 'file:' + path;
  const nameOf = (id: string) => byId.get(id)?.name ?? files.find((f) => fileId(f.path) === id)?.label ?? id.replace(/^file:/, '');
  const nginxSelected = $derived(selected.find((id) => id.startsWith('nginx:site:')) ?? selected.find((id) => id === 'nginx:server'));

  const pickable = $derived.by(() => {
    const q = pickerQuery.trim().toLowerCase();
    // Apps first (Docker, PM2, Nginx), the long systemd list last.
    const order: ServiceSource[] = ['docker', 'pm2', 'nginx', 'systemd'];
    const matching = [...new Map(services.map((s) => [s.id, s])).values()].filter((s) => s.hasLogs && (!q || s.name.toLowerCase().includes(q) || s.source.includes(q) || s.group?.toLowerCase().includes(q)));
    return order.map((src) => ({ source: src, items: matching.filter((s) => s.source === src).sort(serviceOrder) })).filter((g) => g.items.length);
  });

  const matcher = $derived.by((): { test: (text: string) => boolean; error?: string } => {
    const q = query.trim();
    if (!q) return { test: () => true };
    if (useRegex) {
      try { const re = new RegExp(q, 'i'); return { test: (text) => re.test(text) }; }
      catch (error) { return { test: () => true, error: (error as Error).message }; }
    }
    const lower = q.toLowerCase();
    return { test: (text) => text.toLowerCase().includes(lower) };
  });

  const levelCounts = $derived.by(() => {
    const counts: Record<LogLevel, number> = { error: 0, warn: 0, info: 0, debug: 0 };
    for (const line of lines) counts[line.level ?? 'info']++;
    return counts;
  });

  /** Filtered rows, consecutive repeats from the same service folded into one. */
  const view = $derived.by(() => {
    const out: (Row & { repeat: number })[] = [];
    for (const line of lines) {
      if (!levels.has(line.level ?? 'info') || !matcher.test(line.text)) continue;
      const prev = out[out.length - 1];
      if (collapse && prev && prev.service === line.service && prev.text === line.text) { prev.repeat++; continue; }
      out.push({ ...line, repeat: 1 });
    }
    return out;
  });
  const rendered = $derived(view.length > MAX_RENDER ? view.slice(-MAX_RENDER) : view);

  /** Stack-trace continuation lines take the level of the line they belong to. */
  function continueLevels(incoming: LogLine[], service: string): void {
    let last: LogLevel | undefined = untrack(() => [...lines].reverse().find((l) => l.service === service)?.level);
    for (const line of incoming) {
      if (/^\s+(at |File "|\.\.\. \d+ more)|^Caused by:/.test(line.text) && (last === 'error' || last === 'warn')) line.level = last;
      else last = line.level;
    }
  }

  function append(incoming: LogLine[]) {
    const rows = incoming.map((line) => ({ ...line, seq: seq++ }));
    if (paused) {
      pausedBuffer.push(...rows);
      if (pausedBuffer.length > MAX_LINES) pausedBuffer = pausedBuffer.slice(-MAX_LINES);
      pausedCount = pausedBuffer.length;
      return;
    }
    const next = lines.concat(rows);
    lines = next.length > MAX_LINES ? next.slice(-MAX_LINES) : next;
    void scrollIfSticky();
  }

  async function scrollIfSticky() {
    if (!stickToBottom) return;
    await tick();
    scroller?.scrollTo({ top: scroller.scrollHeight });
  }
  function onScroll() {
    if (!scroller) return;
    stickToBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 40;
  }

  const since = () => (historyWindow.minutes ? new Date(Date.now() - historyWindow.minutes * 60_000).toISOString() : undefined);

  let loadToken = 0;
  async function loadHistory() {
    const ids = [...selected];
    const token = ++loadToken;
    lines = []; errors = {}; warnings = []; dropped = 0; pausedBuffer = []; pausedCount = 0;
    if (!ids.length) return;
    loading = true;
    const results = await Promise.all(ids.map(async (id) => {
      try { const result = await serverApi.logs(id, { lines: historyWindow.lines, since: since() }); return { id, result }; }
      catch (error) { return { id, error: errorMessage(error, 'Log tidak bisa dimuat') }; }
    }));
    if (token !== loadToken) return;
    const merged: LogLine[] = [];
    const nextErrors: Record<string, string> = {};
    const nextWarnings: string[] = [];
    for (const r of results) {
      if ('error' in r) { nextErrors[r.id] = r.error!; continue; }
      const tagged = r.result.lines.map((line) => ({ ...line, service: r.id }));
      continueLevels(tagged, r.id);
      merged.push(...tagged);
      nextWarnings.push(...r.result.warnings.map((w) => nameOf(r.id) + ': ' + w));
    }
    // Lines with a time are ordered across services; lines without keep their place.
    if (ids.length > 1) merged.sort((a, b) => (a.t && b.t ? a.t.localeCompare(b.t) : 0));
    errors = nextErrors; warnings = nextWarnings;
    lines = merged.slice(-MAX_LINES).map((line) => ({ ...line, seq: seq++ }));
    loading = false;
    stickToBottom = true;
    void scrollIfSticky();
  }

  let source: EventSource | null = null;
  function closeStream() { source?.close(); source = null; streamState = 'off'; }
  function openStream() {
    closeStream();
    if (!live || !selected.length) return;
    streamState = 'connecting';
    const current = new EventSource(serverApi.streamUrl(selected));
    source = current;
    current.addEventListener('ready', () => { if (source === current) streamState = 'on'; });
    current.addEventListener('lines', (event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data) as { lines: LogLine[]; dropped: number };
        for (const id of new Set(payload.lines.map((l) => l.service!))) continueLevels(payload.lines.filter((l) => l.service === id), id);
        append(payload.lines);
        if (payload.dropped) dropped += payload.dropped;
      } catch { /* ignore a malformed batch */ }
    });
    current.addEventListener('source-error', (event) => {
      try { const p = JSON.parse((event as MessageEvent).data) as { id: string; error: string }; errors = { ...errors, [p.id]: 'Live: ' + p.error }; } catch {}
    });
    current.onerror = () => {
      if (source !== current) return;
      // The server answers 429 when too many streams are open; EventSource then closes.
      streamState = current.readyState === EventSource.CLOSED ? 'error' : 'connecting';
    };
  }

  // Selection or history settings changed: reload history, then (re)start the live stream.
  $effect(() => {
    void selected; void windowValue;
    untrack(() => { void loadHistory().then(() => openStream()); });
  });
  $effect(() => {
    void live;
    untrack(() => (live ? openStream() : closeStream()));
  });
  $effect(() => {
    writeString(SELECTION_KEY, JSON.stringify(selected));
  });

  function toggle(id: string) {
    if (selected.includes(id)) selected = selected.filter((s) => s !== id);
    else if (selected.length < MAX_SELECTED) selected = [...selected, id];
  }
  function toggleLevel(level: LogLevel) {
    const next = new Set(levels);
    if (next.has(level)) next.delete(level); else next.add(level);
    levels = next.size ? next : new Set(LEVELS);
  }
  function resume() {
    paused = false;
    if (pausedBuffer.length) { const rows = pausedBuffer; pausedBuffer = []; pausedCount = 0; const next = lines.concat(rows); lines = next.slice(-MAX_LINES); stickToBottom = true; void scrollIfSticky(); }
  }

  function download() {
    const text = view.map((row) => [row.t ?? '', selected.length > 1 ? '[' + nameOf(row.service ?? '') + ']' : '', row.repeat > 1 ? `(x${row.repeat})` : '', row.text].filter(Boolean).join(' ')).join('\n');
    const url = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `log-${selected.length === 1 ? nameOf(selected[0]!).replace(/[^\w.-]+/g, '_') : 'server'}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.log`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function openContext(row: Row, all = false) {
    if (!row.t) return;
    const at = row.t;
    context = { at, rows: [], loading: true, all, error: '' };
    const start = new Date(new Date(at).getTime() - 30_000).toISOString();
    const end = new Date(new Date(at).getTime() + 30_000).toISOString();
    const ids = all ? [...new Set([...selected, ...services.filter((s) => s.hasLogs && s.status === 'running').map((s) => s.id)])].slice(0, 12) : selected;
    const results = await Promise.all(ids.map(async (id) => {
      try { return (await serverApi.logs(id, { lines: 300, since: start, until: end })).lines.map((l) => ({ ...l, service: id, seq: 0 })); }
      catch { return []; }
    }));
    if (context?.at !== at) return;
    const rows = results.flat().filter((l) => l.t).sort((a, b) => a.t!.localeCompare(b.t!));
    context = { at, rows, loading: false, all, error: rows.length ? '' : 'Tidak ada log bertanda waktu di sekitar waktu ini.' };
  }

  async function addFile() {
    fileError = '';
    const path = newFilePath.trim();
    if (!path.startsWith('/')) { fileError = 'Tulis path lengkap yang diawali /, misalnya /var/log/app/app.log.'; return; }
    try {
      files = await serverApi.saveLogFiles([...files, { path, label: newFileLabel.trim() || undefined }]);
      newFilePath = ''; newFileLabel = ''; addingFile = false;
      if (selected.length < MAX_SELECTED) selected = [...selected, fileId(path)];
    } catch (error) { fileError = errorMessage(error, 'File log tidak bisa disimpan'); }
  }
  async function removeFile(path: string) {
    try { files = await serverApi.saveLogFiles(files.filter((f) => f.path !== path)); selected = selected.filter((id) => id !== fileId(path)); }
    catch (error) { fileError = errorMessage(error, 'File log tidak bisa dihapus'); }
  }

  async function loadLogFiles() {
    try { files = await serverApi.logFiles(); } catch { /* service logs remain usable without custom files */ }
  }

  onMount(() => {
    // Use the shared overview watch for the service picker, just like Services
    // and Resources. This also avoids a second long-running overview fetch.
    const stopWatching = watchTopic<ServerOverview>('/api/server/overview', {
      onData: (data) => { if (Array.isArray(data?.services)) services = data.services; },
      fallback: async () => {
        const overview = await serverApi.overview();
        return overview;
      },
      every: 5_000,
    });
    void loadLogFiles();
    const onInstanceChange = () => { closeStream(); selected = []; lines = []; services = []; void loadLogFiles(); };
    window.addEventListener('toolsmith-console:instance-change', onInstanceChange);
    return () => { stopWatching(); closeStream(); window.removeEventListener('toolsmith-console:instance-change', onInstanceChange); };
  });

  const time = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) + '.' + String(d.getMilliseconds()).padStart(3, '0');
  };
  const isToday = (iso?: string) => !!iso && new Date(iso).toDateString() === new Date().toDateString();
</script>

{#snippet pickerRow(id: string, title: string, sub: string, dot: 'success' | 'warning' | 'danger' | 'muted' | null, onremove?: () => void)}
  {@const on = selected.includes(id)}
  <div class={['group flex items-center rounded-lg transition-colors', on ? 'bg-surface-active' : 'hover:bg-surface-hover']}>
    <button type="button" class={['flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-1.5 text-left text-sm', on ? 'text-fg' : 'text-fg-muted', !on && selected.length >= MAX_SELECTED && 'cursor-not-allowed opacity-50']} onclick={() => toggle(id)} aria-pressed={on} title={sub || title}>
      <span class={['flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] border', on ? 'border-fg bg-fg text-surface' : 'border-line-strong']}>{#if on}<Check size={10} strokeWidth={3} />{/if}</span>
      <span class="min-w-0 flex-1 truncate">{t(title)}</span>
      {#if dot}<StatusDot tone={dot} />{/if}
    </button>
    {#if onremove}<IconButton label={t('Hapus dari daftar')} size="sm" class="mr-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onclick={onremove}><X size={13} /></IconButton>{/if}
  </div>
{/snippet}

<div class="flex h-full min-h-0 flex-col gap-3 lg:flex-row">
  <aside class="flex max-h-[38vh] min-h-0 shrink-0 flex-col overflow-hidden rounded-xl border border-line bg-surface-raised lg:max-h-none lg:w-64">
    <div class="space-y-2 border-b border-line p-3">
      <div class="flex items-baseline justify-between">
        <h2 class="text-sm font-semibold text-fg">{t('Sumber log')}</h2>
        <span class="text-xs tabular-nums text-fg-faint">{t('{v0} dari {v1}', { v0: selected.length, v1: MAX_SELECTED })}</span>
      </div>
      <SearchInput bind:value={pickerQuery} placeholder={t('Cari service…')} label={t('Cari sumber log')} />
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
      {#each pickable as group (group.source)}
        <p class="px-2.5 pb-1 pt-3 text-xs font-semibold text-fg-subtle">{t(sourceMeta[group.source].label)}</p>
        {#each group.items as service (service.id)}
          {@render pickerRow(service.id, service.name + (service.source === 'systemd' && service.group === 'user' ? ' (user)' : ''), service.description ?? '', statusMeta[service.status].dot)}
        {/each}
      {:else}
        <p class="px-2.5 py-3 text-sm text-fg-subtle">{services.length ? t('Tidak ada yang cocok.') : t('Memuat service…')}</p>
      {/each}

      <p class="px-2.5 pb-1 pt-3 text-xs font-semibold text-fg-subtle">{t('File log')}</p>
      {#each uniqueKeys(files, (item) => item.path) as { key, item: file } (key)}
        {@render pickerRow(fileId(file.path), file.label ?? file.path.split('/').pop() ?? file.path, file.path, null, () => removeFile(file.path))}
      {/each}
      {#if addingFile}
        <div class="space-y-1.5 px-1 pt-1">
          <input bind:value={newFilePath} placeholder={t('/var/log/app/app.log')} aria-label={t('Path file log')} class="w-full rounded-lg border border-line-field bg-field px-2.5 py-1.5 font-mono text-xs text-fg outline-none placeholder:text-fg-faint focus:border-line-strong" onkeydown={(e) => e.key === 'Enter' && void addFile()} />
          <input bind:value={newFileLabel} placeholder={t('Nama (opsional)')} aria-label={t('Nama file log')} class="w-full rounded-lg border border-line-field bg-field px-2.5 py-1.5 text-sm text-fg outline-none placeholder:text-fg-faint focus:border-line-strong" onkeydown={(e) => e.key === 'Enter' && void addFile()} />
          {#if fileError}<p class="text-xs text-danger">{t(fileError)}</p>{/if}
          <div class="flex justify-end gap-1.5">
            <Button size="sm" variant="ghost" onclick={() => { addingFile = false; fileError = ''; }}>{t('Batal')}</Button>
            <Button size="sm" variant="primary" onclick={() => void addFile()} disabled={!newFilePath.trim()}>{t('Tambah')}</Button>
          </div>
        </div>
      {:else}
        <button type="button" class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm text-fg-subtle transition-colors hover:bg-surface-hover hover:text-fg" onclick={() => (addingFile = true)}><Plus size={14} /> {t('Tambah file log')}</button>
      {/if}
    </div>
  </aside>

  <section class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-surface-raised">
    <div class="flex flex-wrap items-center gap-2 border-b border-line p-3">
      <label class="flex h-8 items-center gap-2 pr-1 text-sm text-fg-muted" title={t('Tampilkan baris baru begitu ditulis')}>
        <Switch checked={live} label={t('Live')} onchange={(value) => (live = value)} />
        <span class="flex items-center gap-1.5">{t('Live')}{#if live && streamState === 'on'}<StatusDot tone="success" pulse />{:else if live && streamState === 'error'}<StatusDot tone="warning" />{/if}</span>
      </label>
      {#if live}
        {#if paused}
          <Button size="sm" onclick={resume}><Play size={14} /> {t('Lanjutkan')}{#if pausedCount}{t(', {v0} baru', { v0: pausedCount })}{/if}</Button>
        {:else}
          <IconButton label={t('Jeda')} onclick={() => (paused = true)}><Pause size={15} /></IconButton>
        {/if}
      {/if}
      <OptionDropdown label={t('Rentang log')} options={WINDOWS.map((w) => ({ value: w.value, label: w.label }))} value={windowValue} width="w-52" class="w-44" onchange={(value) => (windowValue = value)} />
      <div class="relative min-w-[200px] flex-1">
        <SearchInput bind:value={query} placeholder={useRegex ? t('Regex, misalnya timeout|5\\d\\d') : t('Cari di log…')} label={t('Cari di log')} />
      </div>
      <IconButton label={useRegex ? t('Matikan regex') : t('Pakai regex')} onclick={() => (useRegex = !useRegex)} active={useRegex}><Regex size={15} /></IconButton>
      <div role="group" aria-label={t('Filter level')} class="inline-flex items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5 dark:border-transparent dark:bg-canvas">
        {#each LEVELS as level (level)}
          <button type="button" aria-pressed={levels.has(level)} class={['inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-sm transition-colors', levels.has(level) ? 'bg-surface-active text-fg' : 'text-fg-faint hover:text-fg-subtle']} onclick={() => toggleLevel(level)}>
            <span class={['h-1.5 w-1.5 rounded-full', level === 'error' ? 'bg-danger' : level === 'warn' ? 'bg-warning' : level === 'info' ? 'bg-fg-subtle' : 'bg-fg-faint']}></span>{level}<span class="tabular-nums text-fg-faint">{levelCounts[level]}</span>
          </button>
        {/each}
      </div>
      <div class="ml-auto flex items-center gap-0.5">
        <IconButton label={t('Lipat baris berulang')} onclick={() => (collapse = !collapse)} active={collapse}><Layers2 size={15} /></IconButton>
        {#if nginxSelected}<IconButton label={t('Ringkasan access log')} onclick={() => (showSummary = !showSummary)} active={showSummary}><ChartColumn size={15} /></IconButton>{/if}
        <IconButton label={t('Muat ulang')} onclick={() => void loadHistory().then(() => openStream())}><RefreshCw size={15} class={loading ? 'animate-spin' : ''} /></IconButton>
        <IconButton label={t('Unduh hasil filter')} onclick={download} disabled={!view.length}><Download size={15} /></IconButton>
        <IconButton label={t('Kosongkan tampilan')} onclick={() => { lines = []; pausedBuffer = []; pausedCount = 0; }} disabled={!lines.length}><Eraser size={15} /></IconButton>
      </div>
    </div>

    {#if showSummary && nginxSelected}<AccessSummaryPanel id={nginxSelected} />{/if}

    {#if matcher.error}<p class="border-b border-line bg-danger/5 px-4 py-2 text-sm text-danger">{t('Regex tidak valid: {v0}', { v0: matcher.error })}</p>{/if}
    {#each Object.entries(errors) as [id, message] (id)}<p class="border-b border-line bg-danger/5 px-4 py-2 text-sm text-danger">{nameOf(id)}: {t(message)}</p>{/each}
    {#each warnings as warning (warning)}<p class="border-b border-line bg-warning/5 px-4 py-2 text-sm text-warning">{t(warning)}</p>{/each}
    {#if streamState === 'error'}<p class="border-b border-line bg-warning/5 px-4 py-2 text-sm text-warning">{t('Live terputus, mungkin karena terlalu banyak tab log yang terbuka. Tutup tab lain lalu klik Muat ulang.')}</p>{/if}
    {#if dropped}<p class="border-b border-line bg-warning/5 px-4 py-2 text-sm text-warning">{t('{v0} baris dilewati karena log terlalu deras. Kurangi sumber atau pakai filter.', { v0: dropped.toLocaleString() })}</p>{/if}

    {#if !selected.length}
      <EmptyState title={t('Pilih sumber log')} description={t('Pilih sampai enam service atau file di kiri. Log-nya digabung dan diurutkan menurut waktu.')} class="flex-1" />
    {:else}
      <div bind:this={scroller} onscroll={onScroll} class="min-h-0 flex-1 overflow-auto bg-canvas py-1.5 font-mono text-xs leading-5">
        {#if view.length > MAX_RENDER}<p class="px-4 py-1 font-sans text-xs text-fg-faint">{t('Menampilkan {v0} baris terakhir dari {v1} yang cocok. Unduh untuk melihat semuanya.', { v0: MAX_RENDER.toLocaleString(), v1: view.length.toLocaleString() })}</p>{/if}
        {#if loading && !lines.length}{@render logSkeleton(14, 'Memuat log')}{/if}
        {#if !loading && !view.length}<p class="px-4 py-2 font-sans text-sm text-fg-subtle">{lines.length ? t('Tidak ada baris yang cocok dengan filter.') : t('Belum ada log dari sumber ini.')}</p>{/if}
        {#each rendered as row (row.seq)}
          <div class={['flex items-start gap-3 px-4 hover:bg-surface-hover/60', row.level === 'error' && 'bg-danger/[0.05]']}>
            <button type="button" class="w-[84px] shrink-0 text-left leading-5 tabular-nums text-fg-faint hover:text-fg disabled:hover:text-fg-faint" disabled={!row.t} title={row.t ? (isToday(row.t) ? '' : new Date(row.t).toLocaleDateString() + '. ') + t('Lihat log semua sumber di sekitar waktu ini') : ''} onclick={() => openContext(row)}>{time(row.t)}</button>
            {#if selected.length > 1}<span class="w-32 shrink-0 truncate text-fg-subtle xl:w-44" title={nameOf(row.service ?? '')}>{nameOf(row.service ?? '')}</span>{/if}
            <span class={['min-w-0 flex-1 whitespace-pre-wrap break-all', levelClass[row.level ?? 'info']]}>{row.text}</span>
            {#if row.repeat > 1}<span class="shrink-0 self-start tabular-nums text-fg-faint">{t('×{v0}', { v0: row.repeat })}</span>{/if}
          </div>
        {/each}
      </div>
    {/if}
  </section>
</div>

{#snippet logSkeleton(rows: number, label: string)}
  {@const widths = ['w-3/4', 'w-1/2', 'w-2/3', 'w-5/6', 'w-2/5', 'w-3/5', 'w-1/3']}
  <div class="space-y-2 px-4 py-1.5" role="status" aria-busy="true" aria-label={t(label)}>
    {#each Array(rows) as _, index (index)}
      <div class="flex h-4 items-center gap-3"><Skeleton class="h-2.5 w-[72px] shrink-0" /><Skeleton class={['h-2.5', widths[index % widths.length]].join(' ')} /></div>
    {/each}
    <span class="sr-only">{t(label)}…</span>
  </div>
{/snippet}

<Modal open={context !== null} title={t('Log di sekitar waktu ini')} description={context ? `30 detik sebelum dan sesudah ${new Date(context.at).toLocaleString()}` : ''} onclose={() => (context = null)} width="max-w-5xl">
  {#if context}
    <div class="flex items-center justify-between gap-2 border-b border-line px-5 py-2.5 text-sm text-fg-subtle">
      <span>{context.all ? t('Sumber yang dipilih dan semua service yang berjalan, maksimal 12') : t('Sumber yang dipilih')}</span>
      {#if !context.all}<Button size="sm" variant="ghost" onclick={() => openContext({ t: context!.at, text: '', seq: 0 }, true)}>{t('Tambahkan semua service yang berjalan')}</Button>{/if}
    </div>
    {#if context.loading}
      <div class="bg-canvas py-1.5">{@render logSkeleton(10, 'Memuat log')}</div>
    {:else if context.error}
      <p class="px-5 py-4 text-sm text-fg-subtle">{context.error}</p>
    {:else}
      <div class="bg-canvas py-1.5 font-mono text-xs leading-5">
        {#each context.rows as row, i (i)}
          <div class={['flex gap-3 px-5', row.t === context.at && 'bg-surface-active']}>
            <span class="w-[84px] shrink-0 tabular-nums text-fg-faint">{time(row.t)}</span>
            <span class="w-32 shrink-0 truncate text-fg-subtle" title={nameOf(row.service ?? '')}>{nameOf(row.service ?? '')}</span>
            <span class={['min-w-0 flex-1 whitespace-pre-wrap break-all', levelClass[row.level ?? 'info']]}>{row.text}</span>
          </div>
        {/each}
      </div>
    {/if}
  {/if}
</Modal>
