<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import Skeleton from './Skeleton.svelte';

  interface Props {
    lines?: number;
    label?: string;
    class?: string;
  }

  let { lines = 18, label = 'Membuka file', class: className }: Props = $props();
  // Indentation and length pattern that looks like source code.
  const shape = [
    [0, 'w-1/3'], [0, 'w-1/2'], [1, 'w-2/3'], [2, 'w-1/2'], [2, 'w-3/5'], [1, 'w-1/4'],
    [0, 'w-0'], [0, 'w-2/5'], [1, 'w-3/4'], [1, 'w-1/2'], [2, 'w-2/3'], [1, 'w-1/5'],
  ] as const;
</script>

<div class={['flex min-h-0 flex-1 overflow-hidden bg-surface-raised font-mono', className]} role="status" aria-label={t(label)} aria-busy="true">
  <div class="w-12 shrink-0 space-y-2 border-r border-line/70 bg-surface px-2 py-3">
    {#each Array(lines) as _, index (index)}<Skeleton class="ml-auto h-2.5 w-4" />{/each}
  </div>
  <div class="min-w-0 flex-1 space-y-2 px-3 py-3">
    {#each Array(lines) as _, index (index)}
      {@const [depth, width] = shape[index % shape.length]}
      <div class="flex h-2.5" style={'padding-left: ' + depth * 20 + 'px'}>
        {#if width !== 'w-0'}<Skeleton class={['h-2.5', width].join(' ')} />{/if}
      </div>
    {/each}
  </div>
  <span class="sr-only">{t(label)}…</span>
</div>
