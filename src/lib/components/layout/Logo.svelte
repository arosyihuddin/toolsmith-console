<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  let { size = 24, full = false, class: className = '' }: { size?: number; full?: boolean; class?: string } = $props();
</script>

<span class={['inline-flex shrink-0 items-center gap-2', className]} aria-label={full ? t('Toolsmith') : undefined}>
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" class="shrink-0">
    <defs><linearGradient id="toolsmith-logo-gradient" x1="3" y1="2" x2="29" y2="30" gradientUnits="userSpaceOnUse"><stop stop-color="#8A93EE"/><stop offset="1" stop-color="#4F5BC4"/></linearGradient></defs>
    <rect width="32" height="32" rx="8.5" fill="url(#toolsmith-logo-gradient)" />
    <path d="M7 11.2c0-1.2 1-2.2 2.2-2.2h13.2c.7 0 1.3.6 1.3 1.3 0 2.6-2.1 4.7-4.7 4.7H18v4.5h3.2c.8 0 1.4.6 1.4 1.4v.4c0 .9-.7 1.6-1.6 1.6H11c-.9 0-1.6-.7-1.6-1.6v-.4c0-.8.6-1.4 1.4-1.4H14V15h-4.8C8 15 7 14 7 12.8Z" fill="#fff"/>
    <path d="M24.8 4.6 25.5 6.5 27.4 7.2 25.5 7.9 24.8 9.8 24.1 7.9 22.2 7.2 24.1 6.5Z" fill="#fff"/>
  </svg>
  {#if full}<span class="truncate text-base font-semibold tracking-tight">{t('Toolsmith')}</span>{/if}
</span>
