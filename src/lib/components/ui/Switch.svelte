<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  interface Props {
    checked: boolean;
    label: string;
    /** Some of a group on, some off: shown half way, and announced as mixed. */
    mixed?: boolean;
    disabled?: boolean;
    onchange?: (checked: boolean) => void;
  }

  let { checked, label, mixed = false, disabled = false, onchange }: Props = $props();
</script>

<button
  type="button"
  role="switch"
  aria-checked={mixed ? 'mixed' : checked}
  aria-label={t(label)}
  title={t(label)}
  {disabled}
  onclick={() => onchange?.(!checked)}
  class={[
    'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-accent-link/40 disabled:opacity-50',
    mixed ? 'bg-accent/45' : checked ? 'bg-accent' : 'bg-line-strong',
  ]}
>
  <span
    class={['inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200', mixed ? 'translate-x-[10px]' : checked ? 'translate-x-[18px]' : 'translate-x-[2px]']}
  ></span>
</button>
