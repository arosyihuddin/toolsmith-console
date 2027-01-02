<script lang="ts" generics="T extends string">
  import { t } from '$lib/i18n/index.svelte';
  import { tick } from "svelte";
  import { Check, ChevronDown } from "@lucide/svelte";
  import Menu from "./Menu.svelte";

  /** short: shown in the trigger on small screens instead of the full label. */
  interface Option { value: T; label: string; description?: string; short?: string; }
  interface Props {
    options: Option[];
    value: T;
    label: string;
    disabled?: boolean;
    width?: string;
    placement?: "bottom" | "top" | "auto";
    offsetX?: number;
    class?: string;
    /** field: filled box (forms). ghost: text with a chevron (toolbars, nav). */
    variant?: "field" | "ghost";
    /** Shown in the trigger while no option matches `value`. */
    placeholder?: string;
    onchange?: (value: T) => void;
  }
  let { options, value, label, disabled = false, width = "w-64", placement = "bottom", offsetX = 0, class: className = "", variant = "field", placeholder = "", onchange }: Props = $props();
  let open = $state(false);
  let list = $state<HTMLDivElement>();
  const selected = $derived(options.find((option) => option.value === value));
  const selectedLabel = $derived(selected?.label ?? (placeholder || value));

  function choose(next: T, close: () => void) {
    close();
    if (next !== value) onchange?.(next);
  }

  // Focus the selected option when the menu opens, then move with arrow keys.
  $effect(() => {
    if (!open) return;
    void tick().then(() => {
      const items = list ? [...list.querySelectorAll<HTMLButtonElement>("[role=menuitemradio]")] : [];
      (items.find((item) => item.getAttribute("aria-checked") === "true") ?? items[0])?.focus({ preventScroll: false });
    });
  });

  function onKeydown(event: KeyboardEvent) {
    if (!list || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = [...list.querySelectorAll<HTMLButtonElement>("[role=menuitemradio]")];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0
      : event.key === "End" ? items.length - 1
      : event.key === "ArrowDown" ? Math.min(items.length - 1, index + 1)
      : Math.max(0, index - 1);
    items[next]?.focus();
  }
</script>

<Menu bind:open align="right" {placement} {width} {offsetX}>
  {#snippet trigger({ toggle, open: menuOpen })}
    <button
      type="button"
      class={[
        "inline-flex min-h-8 items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-link/25 disabled:cursor-not-allowed disabled:opacity-50",
        variant === "ghost"
          ? ["text-base text-fg-muted hover:bg-surface-hover hover:text-fg", menuOpen && "bg-surface-hover text-fg"]
          : ["border border-line-field bg-field text-sm text-fg hover:border-line-strong hover:bg-surface-hover", menuOpen && "border-line-strong bg-surface-hover"],
        className,
      ]}
      aria-label={t(label)}
      aria-haspopup="menu"
      aria-expanded={menuOpen}
      {disabled}
      onclick={toggle}
    >
      {#if selected?.short}
        <span class="min-w-0 truncate sm:hidden">{t(selected.short)}</span>
        <span class="hidden min-w-0 truncate sm:inline">{t(selectedLabel)}</span>
      {:else}
        <span class={["min-w-0 truncate", !selected && placeholder && "text-fg-subtle"]}>{t(selectedLabel)}</span>
      {/if}
      <ChevronDown size={14} class={["shrink-0 text-fg-subtle transition-transform duration-150", menuOpen && "rotate-180"]} />
    </button>
  {/snippet}
  {#snippet children({ close })}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div bind:this={list} class="space-y-0.5" onkeydown={onKeydown}>
      {#each options as option (option.value)}
        {@const selected = value === option.value}
        <button
          type="button"
          role="menuitemradio"
          aria-checked={selected}
          class="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none focus-visible:ring-0"
          onclick={() => choose(option.value, close)}
        >
          <span class="min-w-0 flex-1">
            <span class="block text-fg">{t(option.label)}</span>
            {#if option.description}<span class="mt-0.5 block text-xs leading-4 text-fg-subtle">{t(option.description)}</span>{/if}
          </span>
          <span class="flex size-4 shrink-0 items-center justify-center text-accent-link">{#if selected}<Check size={15} strokeWidth={2.25} />{/if}</span>
        </button>
      {/each}
    </div>
  {/snippet}
</Menu>
