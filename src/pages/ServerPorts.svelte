<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import { watchTopic } from '$lib/api/events';
  import { Cable, RefreshCw, TriangleAlert } from '@lucide/svelte';
  import { errorMessage, serverApi, type ListeningPort, type PortsResult } from '$lib/api';
  import { EmptyState, IconButton, Panel, SearchInput, SegmentedControl, Skeleton } from '$lib/components/ui';

  let result = $state<PortsResult | null>(null);
  let loading = $state(true);
  let error = $state('');
  let query = $state('');
  let exposure = $state<'all' | 'public' | 'local'>('all');
  let protocol = $state<'tcp' | 'udp' | 'all'>('tcp');

  const conflicts = $derived(new Set(result?.conflicts ?? []));
  const visible = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return (result?.ports ?? [])
      .filter((p) => exposure === 'all' || p.exposure === exposure)
      .filter((p) => protocol === 'all' || p.protocol === protocol)
      .filter((p) => !q || String(p.port).includes(q) || [p.address, p.process, p.serviceName].some((v) => v?.toLowerCase().includes(q)));
  });

  async function load() {
    try { result = await serverApi.ports(); error = result.available ? '' : result.error ?? 'Daftar port tidak tersedia di server ini'; }
    catch (err) { error = errorMessage(err, 'Daftar port tidak bisa dimuat'); }
    finally { loading = false; }
  }
  onMount(() => watchTopic<PortsResult>('/api/server/ports', {
    onData: (data) => { result = data; error = data.available ? '' : data.error ?? 'Daftar port tidak tersedia di server ini'; loading = false; },
    onError: (err) => { error = err.message || 'Daftar port tidak bisa dimuat'; loading = false; },
    fallback: () => serverApi.ports(),
    every: 10_000,
  }));

  const owner = (p: ListeningPort) => p.serviceName ?? p.process ?? '';
  const COLS = 'grid grid-cols-[80px_56px_minmax(0,1fr)_72px_minmax(0,1.4fr)_72px] items-center gap-3';
</script>

<Panel title={t('Port')} description={t('Port yang sedang dibuka di server ini dan service pemiliknya.')}>
  {#snippet actions()}
    <IconButton label={t('Muat ulang')} onclick={() => { loading = true; void load(); }} disabled={loading}><RefreshCw size={15} class={loading ? 'animate-spin' : ''} /></IconButton>
  {/snippet}
  <div class="flex flex-col gap-2 border-b border-line p-3 lg:flex-row lg:items-center">
    <SearchInput class="flex-1" bind:value={query} placeholder={t('Cari port, proses atau service…')} label={t('Cari port')} />
    <div class="flex flex-wrap items-center gap-2">
      <SegmentedControl label={t('Akses')} options={[{ value: 'all' as const, label: 'Semua' }, { value: 'public' as const, label: 'Publik' }, { value: 'local' as const, label: 'Lokal' }]} value={exposure} onchange={(value) => (exposure = value)} />
      <SegmentedControl label={t('Protokol')} options={[{ value: 'tcp' as const, label: 'TCP' }, { value: 'udp' as const, label: 'UDP' }, { value: 'all' as const, label: 'Semua' }]} value={protocol} onchange={(value) => (protocol = value)} />
    </div>
  </div>

  {#if error}<p class="border-b border-line bg-danger/5 px-4 py-2.5 text-sm text-danger" role="alert">{t(error)}</p>{/if}
  {#if conflicts.size}
    <p class="flex items-start gap-2 border-b border-line bg-warning/5 px-4 py-2.5 text-sm text-warning"><TriangleAlert size={15} class="mt-0.5 shrink-0" />{t('Port {v0} dibuka oleh lebih dari satu proses di alamat yang berbeda. Pastikan itu memang disengaja.', { v0: [...conflicts].join(', ') })}</p>
  {/if}

  {#if loading && !result}
    <div class="divide-y divide-line" aria-busy="true" aria-label={t('Memuat port')}>
      {#each Array(8) as _, index (index)}<div class="flex items-center gap-3 px-4 py-3"><Skeleton class="h-3 w-12" /><Skeleton class="h-3 w-24" /><Skeleton class="ml-auto h-3 w-32" /></div>{/each}
    </div>
  {:else if visible.length === 0}
    <EmptyState icon={Cable} title={t('Tidak ada port yang cocok')} description={t('Ubah filter atau kata pencarian.')} />
  {:else}
    <div class="overflow-x-auto">
      <div class="min-w-[620px]">
        <div class="{COLS} border-b border-line px-4 py-2 text-xs text-fg-faint"><span>{t('Port')}</span><span>{t('Protokol')}</span><span>{t('Alamat')}</span><span>{t('Akses')}</span><span>{t('Pemilik')}</span><span class="text-right">{t('PID')}</span></div>
        <div class="divide-y divide-line">
          {#each visible as port (port.protocol + port.address + port.port)}
            <div class="{COLS} px-4 py-2.5">
              <span class="flex items-center gap-1.5 font-mono text-sm tabular-nums text-fg">{port.port}{#if conflicts.has(port.port) && port.protocol === 'tcp'}<TriangleAlert size={13} class="text-warning" aria-label={t('Dipakai lebih dari satu proses')} />{/if}</span>
              <span class="text-xs uppercase text-fg-subtle">{port.protocol}</span>
              <span class="truncate font-mono text-xs text-fg-subtle">{port.address}</span>
              <span class={['text-sm', port.exposure === 'public' ? 'text-fg-muted' : 'text-fg-faint']}>{port.exposure === 'public' ? t('Publik') : t('Lokal')}</span>
              <span class="truncate text-sm">{#if owner(port)}<span class={port.service ? 'text-fg' : 'text-fg-muted'}>{owner(port)}</span>{#if port.service && port.process && port.process !== port.serviceName}<span class="text-fg-faint"> ({port.process})</span>{/if}{:else}<span class="text-fg-faint" title={t('Proses milik user lain (biasanya root) tidak bisa dilihat tanpa sudo')}>{t('Tidak diketahui')}</span>{/if}</span>
              <span class="text-right font-mono text-xs tabular-nums text-fg-faint">{port.pid ?? ''}</span>
            </div>
          {/each}
        </div>
      </div>
    </div>
  {/if}
  <footer class="border-t border-line px-4 py-2.5 text-sm tabular-nums text-fg-subtle">{t('{v0} dari {v1} port', { v0: visible.length, v1: result?.ports.length ?? 0 })}</footer>
</Panel>
