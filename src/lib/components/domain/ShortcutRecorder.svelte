<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { RotateCcw, X } from '@lucide/svelte';
  import { Button } from '$lib/components/ui';
  import { joinShortcut, keyLabel, keyName, modifierOf, MODIFIERS, splitShortcut, type Modifier } from '$lib/utils/shortcut-keys';
  import KeyChips from './KeyChips.svelte';

  let { value = $bindable('') }: { value?: string } = $props();

  let recording = $state(false);
  let held = $state<Modifier[]>([]);
  let unsupported = $state('');
  let field = $state<HTMLButtonElement>();

  const current = $derived(splitShortcut(value));
  const preview = $derived(recording && held.length ? joinShortcut([...(current.key ? [] : current.modifiers), ...held], '') : value);

  function start() {
    held = [];
    unsupported = '';
    recording = true;
    field?.focus();
  }
  function stop() {
    recording = false;
    held = [];
  }
  function clear() {
    value = '';
    stop();
    unsupported = '';
  }
  function toggle(modifier: Modifier) {
    const next = current.modifiers.includes(modifier) ? current.modifiers.filter((item) => item !== modifier) : [...current.modifiers, modifier];
    value = joinShortcut(next, current.key);
  }

  // Capture phase on window: the browser default and the modal's Escape handler never see the keys.
  $effect(() => {
    if (!recording) return;
    const block = (event: KeyboardEvent) => { event.preventDefault(); event.stopImmediatePropagation(); };
    const down = (event: KeyboardEvent) => {
      block(event);
      if (event.repeat) return;
      const modifier = modifierOf(event);
      if (modifier) {
        if (!held.includes(modifier)) held = [...held, modifier];
        return;
      }
      const key = keyName(event);
      if (!key) { unsupported = event.key; return; }
      const flags: Modifier[] = [];
      if (event.ctrlKey) flags.push('ctrl');
      if (event.altKey) flags.push('alt');
      if (event.shiftKey) flags.push('shift');
      if (event.metaKey) flags.push('super');
      // Modifiers picked with the buttons count only while no key has been recorded yet.
      value = joinShortcut([...(current.key ? [] : current.modifiers), ...held, ...flags], key);
      unsupported = '';
      stop();
    };
    const up = (event: KeyboardEvent) => {
      block(event);
      const modifier = modifierOf(event);
      if (modifier) held = held.filter((item) => item !== modifier);
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('blur', stop);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', stop);
    };
  });
</script>

<div class="space-y-2">
  <button
    bind:this={field}
    type="button"
    class={['flex min-h-11 w-full items-center gap-2 rounded-lg border bg-field px-2.5 py-2 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent-link/20',
      recording ? 'border-accent ring-2 ring-accent-link/20' : 'border-line-field hover:border-line-strong']}
    onclick={start}
    onblur={stop}
    aria-label={t('Rekam kombinasi tombol')}
  >
    {#if preview}<KeyChips value={preview} />{/if}
    {#if recording}
      <span class="text-fg-faint">{t('Tekan kombinasi tombol…')}</span>
    {:else if !value}
      <span class="text-fg-faint">{t('Klik, lalu tekan kombinasi tombol')}</span>
    {:else if !current.key}
      <span class="text-warning">{t('Klik, lalu tekan tombol utamanya')}</span>
    {/if}
  </button>

  <div class="flex flex-wrap items-center gap-1.5">
    {#each MODIFIERS as modifier (modifier)}
      <button
        type="button"
        class={['rounded-md border px-2 py-0.5 font-mono text-xs transition-colors',
          current.modifiers.includes(modifier) ? 'border-accent/60 bg-accent/10 text-accent-link' : 'border-line text-fg-subtle hover:bg-surface-hover']}
        aria-pressed={current.modifiers.includes(modifier)}
        onmousedown={(event) => event.preventDefault()}
        onclick={() => toggle(modifier)}
      >{keyLabel(modifier)}</button>
    {/each}
    <span class="flex-1"></span>
    <Button size="sm" variant="secondary" onclick={start} disabled={!value}><RotateCcw size={13} /> {t('Ulangi')}</Button>
    <Button size="sm" variant="secondary" onclick={clear} disabled={!value}><X size={13} /> {t('Hapus')}</Button>
  </div>

  {#if unsupported}<p class="text-xs text-warning" role="alert">{t('Tombol ini belum didukung:')} {unsupported}</p>{/if}
  <p class="text-xs text-fg-faint">{t('Kalau kombinasinya diambil browser atau desktop (misalnya Super atau Ctrl+W), aktifkan modifier di atas lalu rekam tombol utamanya saja.')}</p>
</div>
