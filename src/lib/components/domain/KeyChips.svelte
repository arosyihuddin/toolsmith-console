<script lang="ts">
  import { keyLabel, splitShortcut } from '$lib/utils/shortcut-keys';

  let { value }: { value: string } = $props();
  const parts = $derived.by(() => {
    const { modifiers, key } = splitShortcut(value);
    return key ? [...modifiers, key] : modifiers;
  });
</script>

<span class="inline-flex flex-wrap items-center gap-1">
  {#each parts as part, index (index)}
    {#if index}<span class="text-xs text-fg-faint" aria-hidden="true">+</span>{/if}
    <kbd class="min-w-6 rounded-md border border-b-2 border-line bg-surface-active px-1.5 py-0.5 text-center font-mono text-xs text-fg-muted">{keyLabel(part)}</kbd>
  {/each}
</span>
