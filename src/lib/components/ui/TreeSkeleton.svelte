<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import Skeleton from './Skeleton.svelte';

  interface Props {
    rows?: number;
    /** Left padding in px, for nested tree levels. */
    indent?: number;
    label?: string;
    class?: string;
  }

  let { rows = 8, indent = 8, label = 'Memuat file', class: className }: Props = $props();
  const widths = ['w-28', 'w-20', 'w-32', 'w-24', 'w-16', 'w-36', 'w-24', 'w-28'];
  const depths = [0, 0, 1, 1, 1, 0, 1, 0];
</script>

<div class={['space-y-1 py-1', className]} role="status" aria-label={t(label)} aria-busy="true">
  {#each Array(rows) as _, index (index)}
    <div class="flex h-6 items-center gap-2" style={'padding-left: ' + (indent + depths[index % depths.length] * 14) + 'px'}>
      <Skeleton class="h-3.5 w-3.5 shrink-0 rounded" />
      <Skeleton class={['h-2.5', widths[index % widths.length]].join(' ')} />
    </div>
  {/each}
  <span class="sr-only">{t(label)}…</span>
</div>
