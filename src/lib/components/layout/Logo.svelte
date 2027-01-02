<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  let { size = 24, full = false, class: className = '' }: { size?: number; full?: boolean; class?: string } = $props();
</script>

<span class={['inline-flex shrink-0 items-center gap-2', className]} aria-label={full ? t('Toolsmith') : undefined}>
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" class="shrink-0">
    <rect width="32" height="32" rx="9" fill="#2861f4" />
    <path d="M6 11h20c0 4-3 6-7 6v4l4 4H9l4-4v-4c-4 0-7-2-7-6z" fill="#fff" />
  </svg>
  {#if full}<span class="truncate text-base font-semibold tracking-tight">{t('Toolsmith')}</span>{/if}
</span>
