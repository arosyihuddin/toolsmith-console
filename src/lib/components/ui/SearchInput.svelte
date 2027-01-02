<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { Search } from '@lucide/svelte';

  interface Props {
    value?: string;
    placeholder?: string;
    label?: string;
    class?: string;
  }

  let { value = $bindable(''), placeholder = 'Search…', label = 'Search', class: className }: Props = $props();
</script>

<label
  class={[
    'flex h-8 items-center gap-2 rounded-lg border border-line-field bg-field px-2.5 transition-colors focus-within:border-accent/60 focus-within:ring-2 focus-within:ring-accent-link/20 hover:border-line-strong',
    className,
  ]}
>
  <Search size={14} class="shrink-0 text-fg-faint" />
  <input
    bind:value
    placeholder={t(placeholder)}
    aria-label={t(label)}
    class="min-w-0 flex-1 bg-transparent text-base text-fg outline-none placeholder:text-fg-faint focus-visible:ring-0"
  />
</label>
