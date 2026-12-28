<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { Bug, Coffee, ExternalLink, FileText, Globe, Monitor, Puzzle, Scale, Server, ShieldCheck, Smartphone, Tag, type LucideIcon } from '@lucide/svelte';
  import { dashboardApi } from '$lib/api';
  import { Skeleton } from '$lib/components/ui';
  import { instanceRegistry } from '$lib/stores/instances.svelte';
  import Logo from './Logo.svelte';

  const GITHUB = 'https://github.com/arosyihuddin/';
  const REPOS: { name: string; subtitle: string; repo: string; icon: LucideIcon }[] = [
    { name: 'Toolsmith MCP', subtitle: 'Runtime dan server MCP', repo: 'toolsmith-mcp', icon: Server },
    { name: 'Toolsmith Console', subtitle: 'Console web ini', repo: 'toolsmith-console', icon: Monitor },
    { name: 'Toolsmith Extension', subtitle: 'Extension browser', repo: 'toolsmith-extension', icon: Puzzle },
    { name: 'Toolsmith Mobile', subtitle: 'App Android dan iOS', repo: 'toolsmith-mobile', icon: Smartphone },
  ];

  // The runtime reports its own version; older servers do not.
  let mcpVersion = $state<string | null | undefined>(undefined);
  $effect(() => {
    void instanceRegistry.activeId;
    mcpVersion = undefined;
    dashboardApi.snapshot().then((snapshot) => (mcpVersion = snapshot.host?.service?.version ?? null), () => (mcpVersion = null));
  });
</script>

{#snippet link(title: string, subtitle: string, url: string, Icon: LucideIcon, tone: 'neutral' | 'danger' = 'neutral')}
  <a href={url} target="_blank" rel="noopener noreferrer" class="flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none">
    <span class={['flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', tone === 'danger' ? 'bg-danger/10 text-danger' : 'bg-surface-active text-fg-muted']}><Icon size={16} /></span>
    <span class="min-w-0 flex-1">
      <span class="block truncate text-sm text-fg">{t(title)}</span>
      <span class="block truncate text-xs text-fg-subtle">{t(subtitle)}</span>
    </span>
    <ExternalLink size={14} class="shrink-0 text-fg-faint" />
  </a>
{/snippet}

{#snippet heading(title: string)}
  <h5 class="mb-2 mt-6 text-xs font-medium text-fg-subtle">{t(title)}</h5>
{/snippet}

<div class="flex flex-col items-center gap-1.5 pb-2 pt-1 text-center">
  <Logo size={56} />
  <h4 class="mt-2 text-lg font-semibold text-fg">{t('Toolsmith Console')}</h4>
  <p class="text-sm text-fg-subtle">{t('Versi {v0}', { v0: __CONSOLE_VERSION__ })}</p>
  <p class="mt-1 max-w-sm text-sm text-fg-muted">{t('Console web untuk runtime Toolsmith: pantau server, setujui permintaan agent, dan buka terminal, file, serta proyek dari browser.')}</p>
</div>

{@render heading('Runtime terhubung')}
<dl class="divide-y divide-line rounded-xl border border-line">
  <div class="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"><dt class="text-fg-subtle">{t('Instance')}</dt><dd class="truncate text-fg">{instanceRegistry.active?.name ?? '—'}</dd></div>
  <div class="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"><dt class="text-fg-subtle">{t('Alamat')}</dt><dd class="truncate font-mono text-xs text-fg" title={instanceRegistry.active?.baseUrl}>{instanceRegistry.active?.baseUrl ?? '—'}</dd></div>
  <div class="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
    <dt class="text-fg-subtle">{t('Toolsmith MCP')}</dt>
    <dd class="text-fg">{#if mcpVersion === undefined}<Skeleton class="h-3 w-16" />{:else if mcpVersion}{t('v{v0}', { v0: mcpVersion })}{:else}<span class="text-fg-faint">{t('Versi tidak dilaporkan')}</span>{/if}</dd>
  </div>
</dl>

{@render heading('Proyek Toolsmith')}
<div class="divide-y divide-line overflow-hidden rounded-xl border border-line">
  {#each REPOS as repo (repo.repo)}{@render link(repo.name, repo.subtitle, GITHUB + repo.repo, repo.icon)}{/each}
</div>

{@render heading('Pembuat')}
<div class="overflow-hidden rounded-xl border border-line">
  {@render link('Ahmad Rosyihuddin', 'arosyihuddin.com', 'https://www.arosyihuddin.com', Globe)}
</div>

{@render heading('Dukungan')}
<div class="divide-y divide-line overflow-hidden rounded-xl border border-line">
  {@render link('Dukung di Ko-fi', 'Traktir kopi untuk pengembangan Toolsmith', 'https://ko-fi.com/arosyihuddin', Coffee, 'danger')}
  {@render link('Laporkan masalah', 'Buka issue di GitHub', GITHUB + 'toolsmith-console/issues', Bug)}
  {@render link('Catatan rilis', 'Perubahan di setiap versi', GITHUB + 'toolsmith-console/releases', Tag)}
</div>

{@render heading('Lisensi')}
<div class="divide-y divide-line overflow-hidden rounded-xl border border-line">
  {@render link('Apache License 2.0', '© 2026 Ahmad Rosyihuddin', GITHUB + 'toolsmith-console/blob/main/LICENSE', Scale)}
  {@render link('Lisensi pihak ketiga', 'Font Meslo Nerd Font, TailRemote, dan lainnya', GITHUB + 'toolsmith-console/blob/main/NOTICE', FileText)}
</div>
<p class="mt-2 text-xs text-fg-faint">{t('Remote Desktop menampilkan viewer TailRemote (AGPL-3.0), program terpisah yang terpasang di komputer Anda. TailRemote tidak dibundel di console ini.')}</p>

{@render heading('Privasi')}
<div class="flex items-start gap-3 rounded-xl border border-line px-3 py-2.5">
  <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-active text-fg-muted"><ShieldCheck size={16} /></span>
  <div class="min-w-0">
    <p class="text-sm text-fg">{t('Data tetap di server console dan runtime Anda')}</p>
    <p class="mt-0.5 text-xs leading-5 text-fg-subtle">{t('Token instance disimpan di server console ini dan tidak pernah dikirim ke browser. Console meneruskan permintaan langsung ke runtime Toolsmith Anda, tanpa analitik atau layanan pihak ketiga, kecuali login Google bila Anda menautkannya.')}</p>
  </div>
</div>
<p class="mt-5 pb-1 text-center text-xs text-fg-faint">{t('Dibuat dengan SvelteKit dan Bun')}</p>
