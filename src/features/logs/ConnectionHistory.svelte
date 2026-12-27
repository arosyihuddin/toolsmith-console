<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { ChevronLeft, ChevronRight, Plug, RefreshCw } from '@lucide/svelte';
  import { connectionsApi, errorMessage, type McpConnection } from '$lib/api';
  import { Badge, EmptyState, IconButton, OptionDropdown, Panel, SearchInput, Skeleton } from '$lib/components/ui';

  let { tabs }: { tabs?: Snippet } = $props();

  type Filter = 'all' | 'active';
  const filterOptions: { value: Filter; label: string }[] = [
    { value: 'all', label: 'All connections' },
    { value: 'active', label: 'Connected now' },
  ];
  const pageSize = 50;

  let rows = $state<McpConnection[]>([]);
  let total = $state(0);
  let pages = $state(1);
  let page = $state(1);
  let activeCount = $state(0);
  let filter = $state<Filter>('all');
  let search = $state('');
  let query = $state('');
  let loading = $state(true);
  let error = $state('');
  let unsupported = $state(false);
  let expandedId = $state('');
  let generation = 0;

  $effect(() => {
    const next = search.trim();
    const timer = setTimeout(() => { if (next !== query) { query = next; page = 1; } }, 250);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    void [page, filter, query];
    void load();
  });

  async function load(quiet = false) {
    const current = ++generation;
    if (!quiet) loading = true;
    error = '';
    try {
      const result = await connectionsApi.page({ page, pageSize, active: filter === 'active', query });
      if (current !== generation) return;
      rows = result.connections;
      total = result.total;
      pages = result.pages;
      activeCount = result.active;
      unsupported = false;
      if (result.page !== page) page = result.page;
    } catch (cause) {
      if (current !== generation) return;
      const status = (cause as { status?: number })?.status;
      if (status === 404) unsupported = true;
      else error = errorMessage(cause, 'Unable to load connections');
    } finally {
      if (current === generation) loading = false;
    }
  }

  onMount(() => {
    const onInstanceChange = () => { expandedId = ''; page = 1; void load(); };
    window.addEventListener('toolsmith-console:instance-change', onInstanceChange);
    // Durations and the active state move on their own; refresh quietly.
    const timer = setInterval(() => { if (!document.hidden) void load(true); }, 15_000);
    return () => { clearInterval(timer); window.removeEventListener('toolsmith-console:instance-change', onInstanceChange); };
  });

  const nf = new Intl.NumberFormat();
  const timeFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const fullFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' });

  function time(value: string | null) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : timeFormat.format(date);
  }
  function fullTime(value: string | null) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : fullFormat.format(date);
  }
  function duration(row: McpConnection) {
    const start = Date.parse(row.connectedAt);
    const end = row.disconnectedAt ? Date.parse(row.disconnectedAt) : row.active ? Date.now() : Date.parse(row.lastActivityAt ?? row.connectedAt);
    if (!start || !end || end < start) return '—';
    const s = Math.round((end - start) / 1000);
    if (s < 60) return s + 's';
    const m = Math.floor(s / 60);
    if (m < 60) return m + 'm ' + (s % 60) + 's';
    const h = Math.floor(m / 60);
    if (h < 24) return h + 'h ' + (m % 60) + 'm';
    return Math.floor(h / 24) + 'd ' + (h % 24) + 'h';
  }
  function authLabel(row: McpConnection) {
    if (row.auth === 'oauth') return row.oauthClientName ? 'OAuth · ' + row.oauthClientName : 'OAuth';
    if (row.auth === 'token') return 'API token';
    if (row.transport === 'stdio') return 'stdio';
    return 'Local';
  }
  const reasons: Record<string, string> = {
    client_disconnect: 'Closed by client',
    idle_timeout: 'Idle timeout',
    oauth_session_replaced: 'Replaced by a new session',
    shutdown: 'Server stopped',
    server_restart: 'Server restarted',
    stdio_closed: 'stdio closed',
    closed: 'Closed',
  };
  const reasonLabel = (reason: string | null) => (reason ? reasons[reason] ?? reason.replace(/_/g, ' ') : '');

  function goTo(next: number) {
    page = Math.min(Math.max(next, 1), pages);
    expandedId = '';
  }
  const from = $derived(total === 0 ? 0 : (page - 1) * pageSize + 1);
  const to = $derived(Math.min(total, (page - 1) * pageSize + rows.length));
</script>

<Panel title="MCP connections" description="Every MCP client session this server has accepted, newest first." tag={activeCount ? activeCount + ' connected' : undefined} tagTone="success">
  {#snippet actions()}
    {@render tabs?.()}
    <IconButton label="Refresh" onclick={() => void load()}><RefreshCw size={15} class={loading ? 'animate-spin' : ''} /></IconButton>
  {/snippet}

  {#if unsupported}
    <EmptyState icon={Plug} title="Not available on this runtime" description="Update Toolsmith to v0.10 or newer to record MCP client connections." />
  {:else}
    <div class="flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center">
      <SearchInput class="flex-1" bind:value={search} placeholder="Search by client, address or session id…" label="Search connections" />
      <OptionDropdown options={filterOptions} value={filter} label="Filter connections" width="w-52" class="sm:w-48" onchange={(next) => { filter = next; page = 1; }} />
    </div>

    {#if error}
      <p class="border-b border-line bg-danger/5 px-4 py-2.5 text-sm text-danger" role="alert">{error}</p>
    {/if}

    {#if loading && !rows.length}
      <div class="divide-y divide-line" aria-busy="true" aria-label="Loading connections">
        {#each Array(6) as _, index (index)}<div class="flex items-center gap-3 px-4 py-3"><Skeleton class="h-2 w-2 rounded-full" /><Skeleton class="h-3 w-40" /><Skeleton class="ml-auto h-3 w-24" /></div>{/each}
      </div>
    {:else if !rows.length}
      <EmptyState icon={Plug} title={query || filter !== 'all' ? 'No matching connections' : 'No connections yet'} description={query || filter !== 'all' ? 'Try another search or filter.' : 'MCP clients that connect to this server appear here.'} />
    {:else}
      <ul class={['divide-y divide-line transition-opacity', loading && 'opacity-60']}>
        {#each rows as row (row.id)}
          {@const open = expandedId === row.id}
          <li>
            <button type="button" aria-expanded={open} class="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover" onclick={() => (expandedId = open ? '' : row.id)}>
              <span class={['h-2 w-2 shrink-0 rounded-full', row.active ? 'bg-success' : 'bg-fg-faint/50']} title={row.active ? 'Connected' : 'Disconnected'}></span>
              <span class="min-w-0 flex-1">
                <span class="flex min-w-0 items-center gap-2">
                  <span class="truncate text-sm font-medium text-fg">{row.clientName || 'Unknown client'}</span>
                  {#if row.clientVersion}<span class="shrink-0 font-mono text-xs text-fg-faint">v{row.clientVersion}</span>{/if}
                  {#if row.active}<Badge tone="success">Connected</Badge>{/if}
                </span>
                <span class="mt-0.5 block truncate text-xs text-fg-subtle">
                  {authLabel(row)}{#if row.remoteAddress} · {row.remoteAddress}{/if}{#if !row.active && row.closeReason} · {reasonLabel(row.closeReason)}{/if}
                </span>
              </span>
              <span class="hidden shrink-0 text-right text-xs tabular-nums text-fg-subtle sm:block">
                <span class="block">{time(row.connectedAt)}</span>
                <span class="block text-fg-faint">{duration(row)}</span>
              </span>
              <span class="w-16 shrink-0 text-right text-xs tabular-nums text-fg-subtle" title="Tool calls in this session">{nf.format(row.toolCalls)} {row.toolCalls === 1 ? 'call' : 'calls'}</span>
            </button>
            {#if open}
              <dl class="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 border-t border-line bg-surface px-4 py-3 text-xs sm:grid-cols-[10rem_1fr]">
                <dt class="text-fg-faint">Session</dt><dd class="break-all font-mono text-fg-subtle">{row.id}</dd>
                <dt class="text-fg-faint">Transport</dt><dd class="text-fg-subtle">{row.transport}{#if row.protocolVersion} · protocol {row.protocolVersion}{/if}</dd>
                <dt class="text-fg-faint">Connected</dt><dd class="text-fg-subtle">{fullTime(row.connectedAt)}</dd>
                <dt class="text-fg-faint">Last activity</dt><dd class="text-fg-subtle">{fullTime(row.lastActivityAt)}</dd>
                <dt class="text-fg-faint">Disconnected</dt><dd class="text-fg-subtle">{row.disconnectedAt ? fullTime(row.disconnectedAt) + ' · ' + reasonLabel(row.closeReason) : row.active ? 'Still connected' : '—'}</dd>
                <dt class="text-fg-faint">Duration</dt><dd class="text-fg-subtle">{duration(row)}</dd>
                {#if row.userAgent}<dt class="text-fg-faint">User agent</dt><dd class="break-all text-fg-subtle">{row.userAgent}</dd>{/if}
                {#if row.origin}<dt class="text-fg-faint">Origin</dt><dd class="break-all text-fg-subtle">{row.origin}</dd>{/if}
                {#if row.oauthClientId}<dt class="text-fg-faint">OAuth client</dt><dd class="break-all font-mono text-fg-subtle">{row.oauthClientId}</dd>{/if}
              </dl>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-2.5">
      <span class="text-sm tabular-nums text-fg-subtle">{#if total}{nf.format(from)}–{nf.format(to)} of {nf.format(total)}{:else}0 connections{/if}</span>
      <nav class="flex items-center gap-0.5" aria-label="Pagination">
        <IconButton size="sm" label="Previous page" disabled={page <= 1 || loading} onclick={() => goTo(page - 1)}><ChevronLeft size={15} /></IconButton>
        <span class="px-2 text-sm tabular-nums text-fg-subtle">{page} / {pages}</span>
        <IconButton size="sm" label="Next page" disabled={page >= pages || loading} onclick={() => goTo(page + 1)}><ChevronRight size={15} /></IconButton>
      </nav>
    </footer>
  {/if}
</Panel>
