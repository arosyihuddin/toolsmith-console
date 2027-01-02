<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import { AlertTriangle, ArrowUpRight, Check, Copy, Globe, LoaderCircle, Plus, Square } from '@lucide/svelte';
  import { errorMessage, normalizeTunnelInfo, tunnelsApi, type CloudflaredStatus, type TunnelInfo } from '$lib/api';
    import { Panel, ListSkeleton } from '$lib/components/ui';

  let port = $state('5173');
  let tunnels = $state<TunnelInfo[]>([]);
  let cloudflared = $state<CloudflaredStatus | null>(null);
  let checkingCloudflared = $state(true);
  let loading = $state(true);
  let starting = $state(false);
  let stoppingId = $state('');
  let error = $state('');
  let copiedId = $state('');

  const activeTunnels = $derived(tunnels.filter((tunnel) => ['starting', 'active', 'stopping'].includes(tunnel.status)));
  const busy = $derived(starting);
  const tunnelUnavailable = $derived(!checkingCloudflared && (!cloudflared || cloudflared.available === false || cloudflared.installed === false));
  async function startTunnel(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    starting = true;
    error = '';
    try {
      const parsedPort = Number(port);
      if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
        error = 'Enter a valid port from 1 to 65535.';
        return;
      }
      await tunnelsApi.start('http://127.0.0.1:' + parsedPort);
    } catch (err) {
      error = errorMessage(err, 'Unable to start Cloudflare Tunnel');
    } finally {
      starting = false;
    }
  }

  async function stopTunnel(tunnel: TunnelInfo) {
    stoppingId = tunnel.id;
    error = '';
    try {
      await tunnelsApi.stop(tunnel.id);
    } catch (err) {
      error = errorMessage(err, 'Unable to stop tunnel');
    } finally {
      stoppingId = '';
    }
  }

  async function copyUrl(tunnel: TunnelInfo) {
    if (!tunnel.publicUrl) return;
    try {
      await navigator.clipboard.writeText(tunnel.publicUrl);
      copiedId = tunnel.id;
      window.setTimeout(() => { if (copiedId === tunnel.id) copiedId = ''; }, 1600);
    } catch {
      error = 'Clipboard access is unavailable. Copy the URL manually.';
    }
  }

  function statusLabel(status: TunnelInfo['status']) {
    return ({ starting: 'Starting', active: 'Active', stopping: 'Stopping', stopped: 'Stopped', error: 'Error' })[status];
  }

  onMount(() => {
    let events: EventSource | undefined;
    let generation = 0;

    const loadInstance = async () => {
      const current = ++generation;
      events?.close();
      events = undefined;
      tunnels = [];
      cloudflared = null;
      checkingCloudflared = true;
      loading = true;
      error = '';
      const [statusResult, tunnelsResult] = await Promise.allSettled([
        tunnelsApi.status(),
        tunnelsApi.list(),
      ]);
      if (current !== generation) return;

      if (statusResult.status === 'fulfilled') {
        cloudflared = statusResult.value;
      } else {
        cloudflared = null;
        error = errorMessage(statusResult.reason, 'Unable to check cloudflared status');
      }

      if (tunnelsResult.status === 'fulfilled') {
        tunnels = tunnelsResult.value;
      } else {
        error = error
          ? `${error} ${errorMessage(tunnelsResult.reason, 'Unable to load tunnels')}`
          : errorMessage(tunnelsResult.reason, 'Unable to load tunnels');
      }
      // The initial REST snapshot owns the first render; SSE is only for subsequent updates.
      loading = false;
      checkingCloudflared = false;

      if (statusResult.status === 'rejected' || cloudflared?.available === false) return;

      try {
        const source = new EventSource(tunnelsApi.eventsUrl());
        events = source;
        source.addEventListener('tunnels', (event) => {
          if (current !== generation || events !== source) return;
          try {
            const data = JSON.parse((event as MessageEvent<string>).data) as { tunnels: Parameters<typeof normalizeTunnelInfo>[0][] };
            tunnels = (data.tunnels ?? []).map(normalizeTunnelInfo);
            loading = false;
            error = '';
          } catch {
            error = 'Received an invalid tunnel update from the server.';
          }
        });
        source.onerror = () => {
          // EventSource reconnects automatically; keep the last known tunnel state visible.
        };
      } catch (err) {
        if (current !== generation) return;
        error = error || errorMessage(err, 'Unable to connect to tunnel event updates');
      }
    };

    const onInstanceChange = () => { void loadInstance(); };
    window.addEventListener('toolsmith-console:instance-change', onInstanceChange);
    void loadInstance();
    return () => {
      generation++;
      events?.close();
      window.removeEventListener('toolsmith-console:instance-change', onInstanceChange);
    };
  });
</script>

<div class="flex w-full min-w-0 flex-col gap-4">
  <Panel title={t('Cloudflare Tunnel status')} description={t('Checks whether cloudflared is installed on the selected Toolsmith instance.')}>
    <div class="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div class="flex min-w-0 items-start gap-3">
        <span class={[(checkingCloudflared ? 'bg-warning' : cloudflared?.installed ? 'bg-success' : 'bg-danger'), 'mt-1 size-2.5 shrink-0 rounded-full']}></span>
        <div class="min-w-0">
          <p class="text-sm font-medium text-fg">{checkingCloudflared ? t('Checking installation…') : cloudflared === null ? t('Status unavailable') : cloudflared.available === false ? t('Tunnel process management unavailable in Workers') : cloudflared.installed ? t('cloudflared is installed') : t('cloudflared is not installed')}</p>
          {#if cloudflared?.version}<p class="mt-1 break-all text-xs text-fg-muted">{cloudflared.version}</p>{/if}
          {#if cloudflared?.path}<p class="mt-1 break-all font-mono text-xs text-fg-faint">{cloudflared.path}</p>{/if}
          {#if !checkingCloudflared && cloudflared === null}<p class="mt-1 text-xs text-fg-muted">{t('Could not check the API host. Check the connection and try again.')}</p>{/if}
          {#if !checkingCloudflared && cloudflared?.available === false}<p class="mt-1 text-xs text-fg-muted">{cloudflared.reason ?? t("Manage tunnels separately from this Worker deployment.")}</p>{:else if !checkingCloudflared && cloudflared && !cloudflared.installed}<p class="mt-1 text-xs text-fg-muted">{t('Install cloudflared on the selected Toolsmith host to create tunnels.')}</p>{/if}
        </div>
      </div>
      <button type="button" class="inline-flex h-8 shrink-0 items-center justify-center rounded-md border border-line px-3 text-xs font-medium text-fg-muted hover:bg-surface-hover" onclick={() => { checkingCloudflared = true; void tunnelsApi.status().then((status) => { cloudflared = status; }).catch(() => { cloudflared = null; }).finally(() => { checkingCloudflared = false; }); }}>{t('Check again')}</button>
    </div>
  </Panel>

  <Panel title={t('Create Quick Tunnel')} description={t('Starts a Quick Tunnel on the selected Toolsmith instance.')}>
    <form class="flex flex-col gap-3 p-4" onsubmit={startTunnel}>
      <label for="tunnel-port" class="text-sm font-medium text-fg">{t('Local service port')}</label>
      <div class="flex flex-col gap-2 sm:flex-row">
        <div class="relative min-w-0 flex-1">
          <Globe size={15} class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-faint" />
          <input id="tunnel-port" bind:value={port} type="number" min="1" max="65535" step="1" required placeholder="5173" class="h-9 w-full rounded-lg border border-line-field bg-field pl-9 pr-3 text-sm text-fg outline-none transition-colors placeholder:text-fg-faint focus:border-accent/60" disabled={busy || checkingCloudflared || tunnelUnavailable} />
        </div>
        <button type="submit" class="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-accent-fg transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50" disabled={busy || checkingCloudflared || tunnelUnavailable}>
          {#if starting}<LoaderCircle size={15} class="animate-spin" /> {t('Starting…')}{:else}<Plus size={15} /> {t('Start tunnel')}{/if}
        </button>
      </div>
      <p class="text-xs text-fg-faint">{t('Enter the port of a service running on the selected Toolsmith host, for example 5173, 3000, or 8000. Tunnel creation is available only in self-hosted mode.')}</p>
      {#if error}<p class="flex items-start gap-2 text-sm text-danger" role="alert"><AlertTriangle size={15} class="mt-0.5 shrink-0" />{t(error)}</p>{/if}
    </form>
  </Panel>

  <div class="grid grid-cols-1 gap-4">
    <Panel title={t('Active tunnels')} description={t('Each tunnel has its own temporary URL and can be stopped independently.')}>
      {#if loading && tunnels.length === 0}
        <ListSkeleton variant="cards" rows={2} actions={1} label={t('Memuat tunnel')} />
      {:else if activeTunnels.length === 0}
        <div class="flex flex-col items-center px-5 py-10 text-center">
          <div class="flex size-10 items-center justify-center rounded-full bg-surface text-fg-faint"><Globe size={19} /></div>
          <p class="mt-3 text-sm font-medium text-fg">{t('No active tunnels')}</p>
          <p class="mt-1 max-w-xs text-sm text-fg-muted">{t('Start a tunnel above. Active tunnels and their temporary URLs will appear here.')}</p>
        </div>
      {:else}
        <div class="divide-y divide-line">
          {#each activeTunnels as tunnel (tunnel.id)}
            <div class="space-y-3 p-4">
              <div class="flex items-center justify-between gap-3">
                <div class="flex min-w-0 items-center gap-2">
                  <span class={['size-2 shrink-0 rounded-full', tunnel.status === 'active' ? 'bg-success' : 'bg-warning']}></span>
                  <span class="text-sm font-medium text-fg">{statusLabel(tunnel.status)}</span>
                  <span class="truncate text-xs text-fg-faint">{tunnel.targetUrl}</span>
                </div>
                <button type="button" class="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-danger/30 px-2.5 text-xs font-medium text-danger hover:bg-danger/10 disabled:opacity-50" onclick={() => void stopTunnel(tunnel)} disabled={stoppingId === tunnel.id || tunnel.status === 'stopping'}>
                  {#if stoppingId === tunnel.id || tunnel.status === 'stopping'}<LoaderCircle size={13} class="animate-spin" />{:else}<Square size={12} />{/if} {t('Stop')}
                </button>
              </div>
              {#if tunnel.publicUrl}
                <div class="rounded-lg border border-line bg-surface p-3">
                  <p class="text-xs font-medium text-fg-muted">{t('Public URL')}</p>
                  <div class="mt-2 flex items-center gap-2">
                    <a href={tunnel.publicUrl} target="_blank" rel="noreferrer" class="min-w-0 flex-1 break-all text-sm font-medium text-accent-link underline-offset-4 hover:underline">{tunnel.publicUrl}</a>
                    <button type="button" aria-label={t('Copy tunnel URL')} title={t('Copy URL')} class="flex size-8 shrink-0 items-center justify-center rounded-md border border-line text-fg-muted hover:bg-surface-hover" onclick={() => void copyUrl(tunnel)}>{#if copiedId === tunnel.id}<Check size={15} />{:else}<Copy size={15} />{/if}</button>
                    <a href={tunnel.publicUrl} target="_blank" rel="noreferrer" aria-label={t('Open tunnel URL')} title={t('Open URL')} class="flex size-8 shrink-0 items-center justify-center rounded-md border border-line text-fg-muted hover:bg-surface-hover"><ArrowUpRight size={15} /></a>
                  </div>
                </div>
              {:else}
                <div class="flex items-center gap-2 rounded-lg border border-line bg-surface p-3 text-sm text-fg-muted"><LoaderCircle size={15} class="animate-spin" />{t('Waiting for Cloudflare to issue a public URL…')}</div>
              {/if}
              {#if tunnel.error}<p class="text-sm text-danger">{tunnel.error}</p>{/if}
              <div class="flex items-center justify-between text-xs text-fg-faint"><span>{t('Started {v0}', { v0: new Date(tunnel.createdAt).toLocaleString() })}</span><span>{t('{v0} log lines', { v0: tunnel.logs.length })}</span></div>
              <details class="overflow-hidden rounded-lg border border-line">
                <summary class="cursor-pointer select-none bg-surface px-3 py-2 text-xs font-medium text-fg-muted hover:bg-surface-hover">{t('Process logs · {v0}', { v0: tunnel.logs.length })}</summary>
                {#if tunnel.logs.length}
                  <div class="max-h-64 space-y-1 overflow-auto bg-[#111318] p-3 font-mono text-xs leading-relaxed text-slate-300" aria-label={t('Process logs for ') + tunnel.targetUrl}>
                    {#each tunnel.logs as line, index (tunnel.id + '-' + index)}
                      <p class="break-words">{line}</p>
                    {/each}
                  </div>
                {:else}
                  <p class="p-3 text-xs text-fg-faint">{t('No process output yet.')}</p>
                {/if}
              </details>
            </div>
          {/each}
        </div>
      {/if}
    </Panel>

  </div>

</div>
