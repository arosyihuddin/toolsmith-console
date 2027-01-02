<script lang="ts">
  import type { Snippet } from 'svelte';
  import '../lib/styles/app.css';
  import App from '../App.svelte';

  // The whole console is one client-side app: it stays mounted across every
  // path (/, /login, /overview, …) and decides what to show from the URL.
  let { children }: { children: Snippet } = $props();
</script>

<App />
{#if false}{@render children()}{/if}
