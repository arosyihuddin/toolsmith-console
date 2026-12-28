<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import Skeleton from './Skeleton.svelte';

  interface Props {
    /** Number of placeholder rows. */
    rows?: number;
    /** Leading square (icon/avatar) on each row. */
    leading?: boolean;
    /** Trailing action placeholders on each row. */
    actions?: number;
    /** Second line under the title. */
    subtitle?: boolean;
    /** "rows" = divided list, "cards" = separate bordered cards. */
    variant?: 'rows' | 'cards';
    label?: string;
    class?: string;
  }

  let { rows = 4, leading = true, actions = 1, subtitle = true, variant = 'rows', label = 'Memuat', class: className }: Props = $props();
  // Vary widths so the placeholder reads as content, not a grid.
  const titleWidths = ['w-40', 'w-56', 'w-32', 'w-48', 'w-36', 'w-52'];
  const subWidths = ['w-2/3', 'w-1/2', 'w-3/5', 'w-3/4', 'w-2/5', 'w-1/2'];
</script>

<div
  class={[variant === 'cards' ? 'space-y-3 p-4' : 'divide-y divide-line', className]}
  role="status"
  aria-label={t(label)}
  aria-busy="true"
>
  {#each Array(rows) as _, index (index)}
    <div class={['flex items-center gap-3', variant === 'cards' ? 'rounded-xl border border-line bg-surface-raised p-4' : 'px-4 py-3.5']}>
      {#if leading}<Skeleton class="h-8 w-8 shrink-0 rounded-md" />{/if}
      <div class="min-w-0 flex-1 space-y-2">
        <Skeleton class={['h-3', titleWidths[index % titleWidths.length]].join(' ')} />
        {#if subtitle}<Skeleton class={['h-2.5', subWidths[index % subWidths.length]].join(' ')} />{/if}
      </div>
      {#each Array(actions) as __, action (action)}
        <Skeleton class="h-7 w-16 shrink-0 rounded-md" />
      {/each}
    </div>
  {/each}
  <span class="sr-only">{t(label)}…</span>
</div>
