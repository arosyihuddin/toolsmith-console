<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { LoaderCircle } from '@lucide/svelte';
  import { errorMessage, serverApi, type DockerPrunePreview } from '$lib/api';
  import { Button, ListSkeleton, Modal } from '$lib/components/ui';
  import { toast } from '$lib/stores/toast.svelte';
  import { formatBytes } from './shared.svelte';

  interface Props { open: boolean; onclose: () => void; ondone: () => void }
  let { open, onclose, ondone }: Props = $props();

  let preview = $state<DockerPrunePreview | null>(null);
  let error = $state('');
  let running = $state(false);
  const nothing = $derived(!!preview && preview.danglingImages === 0 && preview.buildCacheEntries === 0);

  $effect(() => {
    if (!open) return;
    preview = null; error = '';
    serverApi.dockerPrunePreview().then((value) => (preview = value)).catch((err) => (error = errorMessage(err, 'Pemakaian disk Docker tidak bisa dibaca')));
  });

  async function prune() {
    running = true;
    try {
      const { record } = await serverApi.dockerPrune();
      if (record.ok) toast.success('Docker dibersihkan', record.message);
      else toast.error('Pembersihan Docker gagal', record.message);
      ondone();
      onclose();
    } catch (err) { error = errorMessage(err, 'Pembersihan Docker ditolak'); }
    finally { running = false; }
  }
</script>

<Modal {open} title={t('Bersihkan Docker')} width="max-w-md" onclose={() => !running && onclose()}>
  <div class="px-4 py-4">
    <p class="mb-3 text-sm text-fg-muted">{t('Hanya yang tidak dipakai: image tanpa tag dan tanpa container, serta cache build.')}</p>
    {#if error}
      <p class="text-sm text-danger" role="alert">{t(error)}</p>
    {:else if !preview}
      <ListSkeleton rows={2} leading={false} label={t('Menghitung pemakaian disk')} />
    {:else}
      <dl class="divide-y divide-line border-y border-line">
        <div class="flex items-center justify-between gap-3 py-2.5"><dt class="text-sm text-fg-muted">{t('Image tanpa tag ({v0})', { v0: preview.danglingImages })}</dt><dd class="text-sm tabular-nums text-fg">{formatBytes(preview.danglingImageBytes)}</dd></div>
        <div class="flex items-center justify-between gap-3 py-2.5"><dt class="text-sm text-fg-muted">{t('Cache build ({v0})', { v0: preview.buildCacheEntries })}</dt><dd class="text-sm tabular-nums text-fg">{formatBytes(preview.buildCacheBytes)}</dd></div>
      </dl>
      <p class="mt-3 text-xs leading-5 text-fg-subtle">{nothing ? t('Tidak ada yang perlu dibersihkan.') : t('Container, volume dan image yang bertag tidak disentuh. Build berikutnya akan lebih lama karena cache-nya dibuat ulang.')}</p>
    {/if}
  </div>
  {#snippet footer()}
    <Button size="sm" disabled={running} onclick={onclose}>{t('Cancel')}</Button>
    <Button size="sm" variant="danger" disabled={!preview || nothing || running} onclick={() => void prune()}>
      {#if running}<LoaderCircle size={14} class="animate-spin" /> {t('Membersihkan…')}{:else}{t('Bersihkan')}{/if}
    </Button>
  {/snippet}
</Modal>
