<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import { ChevronLeft, ChevronRight, Plug, RefreshCw, ScrollText, type LucideIcon } from '@lucide/svelte';
  import { errorMessage, logsApi } from '$lib/api';
  import { onServerEvents } from '$lib/api/events';
  import { EmptyState, IconButton, OptionDropdown, Panel, SearchInput, SegmentedControl, Skeleton } from '$lib/components/ui';
  import type { ToolCallLog } from '$lib/types';
  import { ConnectionHistory, LogRow } from '$features/logs';

  // Tool calls and MCP client connections share this page.
  type View = 'calls' | 'connections';
  const viewOptions: { value: View; label: string; icon: LucideIcon }[] = [
    { value: 'calls', label: 'Tool calls', icon: ScrollText },
    { value: 'connections', label: 'Connections', icon: Plug },
  ];
  const initialView = (): View => {
    try { return new URLSearchParams(location.search).get('view') === 'connections' ? 'connections' : 'calls'; } catch { return 'calls'; }
  };
  let view = $state<View>(initialView());
  function setView(next: View) {
    view = next;
    try {
      const url = new URL(location.href);
      if (next === 'calls') url.searchParams.delete('view'); else url.searchParams.set('view', next);
      history.replaceState(history.state, '', url);
    } catch { /* address bar sync is optional */ }
  }

  type StatusFilter = 'all' | 'waiting_approval' | 'running' | 'success' | 'error';
  const statusOptions: { value: StatusFilter; label: string }[] = [
    { value: 'all', label: 'All statuses' },
    { value: 'waiting_approval', label: 'Waiting approval' },
    { value: 'running', label: 'Running' },
    { value: 'success', label: 'Success' },
    { value: 'error', label: 'Error' },
  ];
  const pageSizeOptions = [
    { value: '25', label: '25 per page' },
    { value: '50', label: '50 per page' },
    { value: '100', label: '100 per page' },
  ];

  // The runtime pages and filters in SQLite; this view only holds one page.
  let logs = $state<ToolCallLog[]>([]);
  let total = $state(0);
  let pages = $state(1);
  let page = $state(1);
  let pageSize = $state(50);
  let status = $state<StatusFilter>('all');
  let search = $state('');
  let query = $state('');
  let loading = $state(true);
  let error = $state('');
  let expandedId = $state('');
  // Calls that arrived while you are on a later page or a filtered view.
  let newCalls = $state(0);
  let generation = 0;

  // Search waits for a short pause in typing, then starts again from page 1.
  $effect(() => {
    const next = search.trim();
    const timer = setTimeout(() => { if (next !== query) { query = next; page = 1; } }, 250);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    void [page, pageSize, status, query];
    if (view === 'calls') void load();
  });

  async function load() {
    const current = ++generation;
    loading = true;
    error = '';
    try {
      const result = await logsApi.page({ page, pageSize, status, query });
      if (current !== generation) return;
      logs = result.logs;
      total = result.total;
      pages = result.pages;
      if (result.page !== page) page = result.page;
      newCalls = 0;
    } catch (cause) {
      if (current === generation) error = errorMessage(cause, 'Unable to load logs');
    } finally {
      if (current === generation) loading = false;
    }
  }

  const live = $derived(page === 1 && status === 'all' && !query);

  // Live events come in bursts while an agent works; apply them once per frame.
  const pending = new Map<string, ToolCallLog>();
  let queued = false;
  function applyLive() {
    queued = false;
    if (!pending.size) return;
    const updates = [...pending.values()];
    pending.clear();
    const index = new Map(logs.map((log, i) => [log.id, i]));
    const next = logs.slice();
    let added = 0;
    for (const log of updates) {
      const at = index.get(log.id);
      if (at !== undefined) next[at] = { ...next[at], ...log };
      else if (live) { next.unshift(log); added++; }
      else if (!index.has(log.id)) newCalls++;
    }
    if (added) {
      next.sort((a, b) => (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0));
      total += added;
      pages = Math.max(1, Math.ceil(total / pageSize));
    }
    logs = next.slice(0, pageSize);
  }

  onMount(() => {
    const onInstanceChange = () => { expandedId = ''; page = 1; void load(); };
    window.addEventListener('toolsmith-console:instance-change', onInstanceChange);
    const stop = onServerEvents(['tool_call.created', 'tool_call.updated'], (event) => {
      try {
        const log = JSON.parse(event.data) as ToolCallLog;
        if (!log?.id) return;
        pending.set(log.id, log);
        if (!queued) { queued = true; requestAnimationFrame(applyLive); }
      } catch { /* ignore malformed events; refresh recovers */ }
    });
    return () => { stop(); window.removeEventListener('toolsmith-console:instance-change', onInstanceChange); };
  });

  const groups = $derived.by(() => {
    const out: { key: string; label: string; logs: ToolCallLog[] }[] = [];
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const keyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    for (const log of logs) {
      const date = new Date(log.timestamp);
      if (Number.isNaN(date.getTime())) continue;
      const key = keyOf(date);
      let group = out.at(-1);
      if (!group || group.key !== key) {
        const label = key === keyOf(today) ? 'Today' : key === keyOf(yesterday) ? 'Yesterday' : date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
        group = { key, label, logs: [] };
        out.push(group);
      }
      group.logs.push(log);
    }
    return out;
  });

  const from = $derived(total === 0 ? 0 : (page - 1) * pageSize + 1);
  const to = $derived(Math.min(total, (page - 1) * pageSize + logs.length));
  // Compact page list: 1 … 4 5 6 … 20
  const pageList = $derived.by(() => {
    const set = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
    const sorted = [...set].sort((a, b) => a - b);
    const out: (number | '…')[] = [];
    sorted.forEach((n, i) => { if (i && n - sorted[i - 1] > 1) out.push('…'); out.push(n); });
    return out;
  });
  const nf = new Intl.NumberFormat();
  function goTo(next: number) {
    page = Math.min(Math.max(next, 1), pages);
    expandedId = '';
    document.querySelector('main .overflow-y-auto')?.scrollTo({ top: 0 });
  }
</script>

{#snippet tabs()}
  <SegmentedControl label={t('Log view')} options={viewOptions} value={view} onchange={setView} />
{/snippet}

{#if view === 'connections'}
  <ConnectionHistory {tabs} />
{:else}
<Panel title={t('Tool call logs')} description={t('Every MCP tool call this server has handled, newest first.')}>
  {#snippet actions()}
    {@render tabs()}
    <IconButton label={t('Refresh')} onclick={() => void load()}><RefreshCw size={15} class={loading ? 'animate-spin' : ''} /></IconButton>
  {/snippet}
  <div class="flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center">
    <SearchInput class="flex-1" bind:value={search} placeholder={t('Search by tool, session or request id…')} label={t('Search tool calls')} />
    <OptionDropdown options={statusOptions} value={status} label={t('Filter by status')} width="w-52" class="sm:w-48" onchange={(next) => { status = next; page = 1; }} />
  </div>

  {#if newCalls}
    <button type="button" class="flex w-full items-center justify-center gap-2 border-b border-line bg-accent/10 px-4 py-2 text-sm font-medium text-accent-link transition-colors hover:bg-accent/15" onclick={() => { const same = page === 1 && status === 'all' && !query; search = ''; query = ''; status = 'all'; goTo(1); if (same) void load(); }}>
      {t('{v0} new {v1}, show latest', { v0: newCalls, v1: newCalls === 1 ? 'call' : 'calls' })}
    </button>
  {/if}

  {#if error}
    <p class="border-b border-line bg-danger/5 px-4 py-2.5 text-sm text-danger" role="alert">{t(error)}</p>
  {/if}

  {#if loading && !logs.length}
    <div class="divide-y divide-line" aria-busy="true" aria-label={t('Loading logs')}>
      {#each Array(8) as _, index (index)}<div class="flex items-center gap-3 px-4 py-3"><Skeleton class="h-3 w-16" /><Skeleton class="h-3 w-40" /><Skeleton class="ml-auto h-5 w-16 rounded-md" /></div>{/each}
    </div>
  {:else if !logs.length}
    <EmptyState icon={ScrollText} title={query || status !== 'all' ? t('No matching tool calls') : t('No tool calls yet')} description={query || status !== 'all' ? t('Try another search or status.') : t('Tool calls made through this MCP server appear here.')} />
  {:else}
    <div class={['transition-opacity', loading && 'opacity-60']}>
      {#each groups as group (group.key)}
        <section aria-label={t(group.label)}>
          <div class="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-surface-raised/95 px-4 py-2 backdrop-blur">
            <span class="text-xs font-semibold text-fg">{t(group.label)}</span>
            <span class="ml-auto text-xs tabular-nums text-fg-faint">{t('{v0} on this page', { v0: group.logs.length })}</span>
          </div>
          <div class="divide-y divide-line">
            {#each group.logs as log (log.id)}
              <LogRow {log} expanded={expandedId === log.id} ontoggle={() => (expandedId = expandedId === log.id ? '' : log.id)} />
            {/each}
          </div>
        </section>
      {/each}
    </div>
  {/if}

  <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-2.5">
    <span class="text-sm tabular-nums text-fg-subtle">{#if total}{t('{v0}–{v1} of {v2}', { v0: nf.format(from), v1: nf.format(to), v2: nf.format(total) })}{:else}{t('0 calls')}{/if}</span>
    <div class="flex items-center gap-2">
      <OptionDropdown options={pageSizeOptions} value={String(pageSize)} label={t('Rows per page')} width="w-40" placement="auto" variant="ghost" onchange={(next) => { pageSize = Number(next); page = 1; }} />
      <nav class="flex items-center gap-0.5" aria-label={t('Pagination')}>
        <IconButton size="sm" label={t('Previous page')} disabled={page <= 1 || loading} onclick={() => goTo(page - 1)}><ChevronLeft size={15} /></IconButton>
        {#each pageList as item, i (i + '-' + item)}
          {#if item === '…'}<span class="px-1 text-sm text-fg-faint">…</span>
          {:else}
            <button type="button" aria-current={item === page ? 'page' : undefined} disabled={loading && item !== page}
              class={['h-7 min-w-7 rounded-lg px-2 text-sm tabular-nums transition-colors', item === page ? 'bg-surface-active font-medium text-fg' : 'text-fg-subtle hover:bg-surface-hover hover:text-fg']}
              onclick={() => goTo(item)}>{item}</button>
          {/if}
        {/each}
        <IconButton size="sm" label={t('Next page')} disabled={page >= pages || loading} onclick={() => goTo(page + 1)}><ChevronRight size={15} /></IconButton>
      </nav>
    </div>
  </footer>
</Panel>
{/if}
