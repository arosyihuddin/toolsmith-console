<script lang="ts">
  import { onMount } from 'svelte';
  import { Check, Copy, ExternalLink, Moon, RotateCcw, Sun } from '@lucide/svelte';
  import Logo from '$lib/components/layout/Logo.svelte';
  import { OptionDropdown } from '$lib/components/ui';
  import { theme } from '$lib/stores/theme.svelte';
  import { i18n } from '$lib/i18n/index.svelte';

  interface Props { onlogin: () => void; /** Already signed in: buttons open the console instead. */ signedIn?: boolean; }
  let { onlogin, signedIn = false }: Props = $props();

  // The language is shared with the console (Settings → General).
  type Lang = 'id' | 'en';
  const lang = $derived<Lang>(i18n.lang);
  const setLang = (next: Lang) => i18n.setPref(next);

  const REPO = 'https://github.com/arosyihuddin/toolsmith-mcp';
  const RELEASES = `${REPO}/releases/latest`;
  const installCommands = {
    linux: 'curl -fsSL https://raw.githubusercontent.com/arosyihuddin/toolsmith-mcp/main/install.sh | bash',
    termux: 'curl -fsSL https://raw.githubusercontent.com/arosyihuddin/toolsmith-mcp/main/install-termux.sh | bash',
  } as const;
  let copied = $state<string | null>(null);
  async function copyInstall(id: string, command: string) {
    try {
      await navigator.clipboard.writeText(command);
      copied = id;
      window.setTimeout(() => { if (copied === id) copied = null; }, 1600);
    } catch { copied = null; }
  }

  // The nav sits on the hero; it only gains a backdrop once the page scrolls.
  let scrolled = $state(false);
  onMount(() => {
    const onScroll = () => (scrolled = window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  });

  /* ------------------------------- live session ------------------------------ */
  // A short, real-looking session: agents call tools, one call waits for approval.
  type Line = { agent: string; tool: string; arg: string; result: string };
  const session: Line[] = [
    { agent: 'claude-code', tool: 'project_context', arg: 'toko-demo', result: '3 todo, serah terima dari codex' },
    { agent: 'claude-code', tool: 'read', arg: 'src/routes/checkout/+page.svelte', result: '214 baris' },
    { agent: 'codex', tool: 'browser_click', arg: '"Bayar sekarang"', result: 'tab localhost:5173' },
    { agent: 'codex', tool: 'browser_fill_credential', arg: 'akun-staging', result: 'diisi oleh extension' },
    { agent: 'claude-code', tool: 'write', arg: 'src/lib/stock.ts', result: '+18 −4' },
  ];
  const sessionEn: Line[] = [
    { agent: 'claude-code', tool: 'project_context', arg: 'shop-demo', result: '3 todos, handoff from codex' },
    { agent: 'claude-code', tool: 'read', arg: 'src/routes/checkout/+page.svelte', result: '214 lines' },
    { agent: 'codex', tool: 'browser_click', arg: '"Pay now"', result: 'tab localhost:5173' },
    { agent: 'codex', tool: 'browser_fill_credential', arg: 'staging-account', result: 'filled by the extension' },
    { agent: 'claude-code', tool: 'write', arg: 'src/lib/stock.ts', result: '+18 −4' },
  ];
  const lines = $derived(lang === 'id' ? session : sessionEn);
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = $state(reduceMotion ? 5 : 0);
  let decision = $state<'pending' | 'allowed' | 'denied'>('pending');
  onMount(() => {
    if (reduceMotion) return;
    const timer = setInterval(() => { shown += 1; if (shown >= 5) clearInterval(timer); }, 520);
    return () => clearInterval(timer);
  });
  function replay() { decision = 'pending'; if (!reduceMotion) { shown = 0; const t = setInterval(() => { shown += 1; if (shown >= 5) clearInterval(t); }, 420); } }

  const copy = {
    id: {
      nav: { features: 'Fitur', how: 'Pemasangan', security: 'Keamanan', login: 'Masuk', open: 'Buka console' },
      title: 'Satu server untuk semua agent AI Anda.',
      lead: 'Toolsmith berjalan di komputer Anda dan memberi Claude, Codex, serta klien MCP lain akses ke file, terminal, dan browser. Anda yang menentukan apa yang boleh, dan semuanya terlihat dari satu console.',
      install: 'Pasang Toolsmith',
      sessionLabel: 'Sesi agent di komputer Anda',
      waiting: 'menunggu persetujuan Anda',
      allow: 'Izinkan', deny: 'Tolak', allowed: '214 test lolos', denied: 'ditolak, agent diberi tahu', replay: 'Putar ulang',
      featuresTitle: 'Apa saja yang bisa dilakukan agent',
      featuresLead: 'Satu kali pasang. Setiap agent yang terhubung memakai tool, izin, dan konteks proyek yang sama.',
      features: [
        ['File dan terminal', 'read, write, bash', 'Membaca dan mengubah file di workspace, menjalankan perintah, dan memantau proses yang dijalankannya.'],
        ['Browser Anda', 'browser_click, browser_drag, browser_upload_file', 'Lewat Toolsmith Extension, agent membuka tab, mengklik, menyeret, mengetik di dalam iframe, menjawab dialog, dan mengunggah file workspace di Chrome. Upload selalu meminta izin Anda dulu.'],
        ['Login tanpa melihat password', 'browser_fill_credential', 'Akun disimpan terenkripsi. Agent memilih akun lewat namanya, extension yang mengetik, dan hanya di domain yang Anda izinkan.'],
        ['Konteks proyek bersama', 'project_context, project_memory', 'Ringkasan, serah terima, todo, keputusan, dan pengetahuan dibagikan ke semua agent, dan bisa disinkron ke runtime Toolsmith lain.'],
        ['Skill sekali pasang', 'skill_list, skill_load', 'Skill dari Claude, Codex, atau unggahan sendiri dipakai semua agent, dan bisa dimatikan per proyek.'],
        ['Layar dan akses jarak jauh', 'Remote Desktop, Quick Tunnel', 'Lihat layar komputer dari console lewat TailRemote, atau buka akses dengan Cloudflare Quick Tunnel dan OAuth.'],
      ],
      howTitle: 'Pemasangan',
      steps: [
        ['Pasang sesuai OS', 'Linux memakai service systemd, Android memakai Termux, sedangkan Windows dan macOS menjalankan server secara manual.'],
        ['Hubungkan agent', 'Tambahkan Toolsmith sebagai MCP server di Claude, Codex, Cursor, atau klien lain, lewat HTTP atau STDIO.'],
        ['Atur dari console', 'Setujui permintaan, atur izin tool, dan kelola proyek, skill, serta akun browser.'],
      ],
      copy: 'Salin', copied: 'Tersalin',
      secTitle: 'Anda yang memegang kendali',
      sec: [
        'Setiap tool punya izin sendiri: selalu boleh, tanya dulu, atau diblokir.',
        'Password akun browser disimpan terenkripsi dan tidak pernah dikirim ke model.',
        'Catatan dan ringkasan proyek otomatis menyamarkan token dan kunci rahasia.',
        'Perintah shell bukan sandbox. Perintah berjalan dengan hak akses user service, jadi atur izinnya sesuai kebutuhan.',
      ],
      footer: 'Toolsmith, sumber terbuka dengan lisensi Apache-2.0.',
      credits: ['Remote Desktop memakai', 'Quick Tunnel memakai', 'Keduanya proyek terpisah dengan lisensinya sendiri.'],
    },
    en: {
      nav: { features: 'Features', how: 'Install', security: 'Security', login: 'Sign in', open: 'Open console' },
      title: 'One server for all your AI agents.',
      lead: 'Toolsmith runs on your computer and gives Claude, Codex and other MCP clients access to files, the terminal and your browser. You decide what is allowed, and you see all of it from one console.',
      install: 'Install Toolsmith',
      sessionLabel: 'An agent session on your computer',
      waiting: 'waiting for your approval',
      allow: 'Allow', deny: 'Deny', allowed: '214 tests passed', denied: 'denied, the agent was told', replay: 'Play again',
      featuresTitle: 'What your agents can do',
      featuresLead: 'Install it once. Every connected agent shares the same tools, permissions and project context.',
      features: [
        ['Files and terminal', 'read, write, bash', 'Read and change files in the workspace, run commands and watch the processes they start.'],
        ['Your browser', 'browser_click, browser_drag, browser_upload_file', 'With Toolsmith Extension, agents open tabs, click, drag, type inside iframes, answer dialogs and upload workspace files in Chrome. Uploads always ask you first.'],
        ['Sign in without seeing passwords', 'browser_fill_credential', 'Accounts are stored encrypted. The agent picks one by name, the extension types it, only on domains you allow.'],
        ['Shared project context', 'project_context, project_memory', 'Summaries, handoffs, todos, decisions and knowledge are shared by every agent, and can sync to another Toolsmith runtime.'],
        ['Skills, installed once', 'skill_list, skill_load', 'Skills from Claude, Codex or your own uploads work for every agent, and can be turned off per project.'],
        ['Screen and remote access', 'Remote Desktop, Quick Tunnel', 'See your screen from the console through TailRemote, or open access with Cloudflare Quick Tunnel and OAuth.'],
      ],
      howTitle: 'Install',
      steps: [
        ['Install for your OS', 'Linux uses a systemd service, Android uses Termux, while Windows and macOS run the server manually.'],
        ['Connect your agents', 'Add Toolsmith as an MCP server in Claude, Codex, Cursor or another client, over HTTP or STDIO.'],
        ['Manage from the console', 'Approve requests, set tool permissions and manage projects, skills and browser accounts.'],
      ],
      copy: 'Copy', copied: 'Copied',
      secTitle: 'You stay in control',
      sec: [
        'Every tool has its own permission: always allow, ask first or block.',
        'Browser account passwords are stored encrypted and never sent to the model.',
        'Project notes and summaries redact tokens and secret keys automatically.',
        'Shell commands are not a sandbox. They run with the service user’s rights, so set permissions to match.',
      ],
      footer: 'Toolsmith, open source under Apache-2.0.',
      credits: ['Remote Desktop uses', 'Quick Tunnel uses', 'Both are separate projects with their own licenses.'],
    },
  } as const;
  const t = $derived(copy[lang]);
  const primaryLabel = $derived(signedIn ? t.nav.open : t.nav.login);
  const langOptions = [
    { value: 'id' as Lang, label: 'Bahasa Indonesia', short: 'ID' },
    { value: 'en' as Lang, label: 'English', short: 'EN' },
  ];
  const agentColor = (agent: string) => (agent === 'codex' ? 'text-info' : 'text-accent-link');
</script>

<svelte:head><title>Toolsmith: {t.title}</title></svelte:head>

<div class="min-h-full bg-surface text-fg">
  <header class={['sticky top-0 z-30 transition-colors duration-200', scrolled ? 'border-b border-line bg-surface/90 backdrop-blur-md' : 'border-b border-transparent']}>
    <div class="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:gap-6 sm:px-8">
      <a href="/" class="flex items-center gap-2 rounded-lg" aria-label="Toolsmith"><Logo size={26} full /></a>
      <nav class="hidden items-center gap-5 text-base text-fg-subtle md:flex" aria-label="Landing">
        <a href="#fitur" class="transition-colors hover:text-fg">{t.nav.features}</a>
        <a href="#pasang" class="transition-colors hover:text-fg">{t.nav.how}</a>
        <a href="#keamanan" class="transition-colors hover:text-fg">{t.nav.security}</a>
      </nav>
      <div class="ml-auto flex items-center gap-1">
        <OptionDropdown options={langOptions} value={lang} label="Bahasa / Language" width="w-48" variant="ghost" onchange={setLang} />
        <button type="button" class="flex h-9 w-9 items-center justify-center rounded-lg text-fg-subtle transition-colors hover:bg-surface-hover hover:text-fg"
          aria-label={theme.current === 'dark' ? 'Light mode' : 'Dark mode'} title={theme.current === 'dark' ? 'Light mode' : 'Dark mode'}
          onclick={(event) => theme.toggle(event.currentTarget)}>
          {#if theme.current === 'dark'}<Sun size={16} />{:else}<Moon size={16} />{/if}
        </button>
        <a href={REPO} target="_blank" rel="noopener noreferrer" aria-label="GitHub" title="GitHub"
          class="flex h-9 w-9 items-center justify-center rounded-lg text-fg-subtle transition-colors hover:bg-surface-hover hover:text-fg">
          <svg viewBox="0 0 16 16" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>
        </a>
        <button type="button" onclick={onlogin} class="ml-1 inline-flex h-9 shrink-0 items-center rounded-lg bg-accent px-3.5 text-base font-medium text-accent-fg transition-colors hover:bg-accent-hover">{primaryLabel}</button>
      </div>
    </div>
  </header>

  <main>
    <!-- Hero: the headline on the left, a live agent session on the right -->
    <section class="mx-auto grid max-w-6xl gap-12 px-5 pb-24 pt-12 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-16 lg:pb-32 lg:pt-20">
      <div>
        <h1 class="max-w-[13ch] text-balance text-[40px] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-[56px] lg:text-[64px]">{t.title}</h1>
        <p class="mt-6 max-w-[52ch] text-pretty text-md leading-7 text-fg-muted sm:text-lg sm:leading-8">{t.lead}</p>
        <div class="mt-9 flex flex-wrap items-center gap-3">
          <button type="button" onclick={onlogin} class="inline-flex h-11 items-center rounded-xl bg-accent px-5 text-md font-medium text-accent-fg transition-colors hover:bg-accent-hover">{signedIn ? t.nav.open : (lang === 'id' ? 'Masuk ke console' : 'Sign in to console')}</button>
          <a href="#pasang" class="inline-flex h-11 items-center rounded-xl px-4 text-md font-medium text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg">{t.install}</a>
        </div>
      </div>

      <figure class="min-w-0" aria-label={t.sessionLabel}>
        <div class="overflow-hidden rounded-2xl border border-line bg-canvas shadow-pop">
          <div class="flex items-center gap-2 border-b border-line px-4 py-3">
            <Logo size={16} />
            <span class="text-sm text-fg-subtle">{t.sessionLabel}</span>
            <button type="button" class="ml-auto flex h-7 w-7 items-center justify-center rounded-md text-fg-faint transition-colors hover:bg-surface-hover hover:text-fg" onclick={replay} aria-label={t.replay} title={t.replay}><RotateCcw size={14} strokeWidth={1.8} /></button>
          </div>
          <ol class="space-y-1 p-3 font-mono text-[12.5px] leading-5 sm:p-4" aria-live="polite">
            {#each lines.slice(0, shown) as line, index (index)}
              <li class="ts-line grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 rounded-lg px-2 py-1.5">
                <Check size={13} class="translate-y-0.5 text-success" />
                <span class="min-w-0">
                  <span class={agentColor(line.agent)}>{line.agent}</span>
                  <span class="text-fg"> {line.tool}</span>
                  <span class="text-fg-subtle"> {line.arg}</span>
                  <span class="block text-fg-faint">{line.result}</span>
                </span>
              </li>
            {/each}
            {#if shown >= 5}
              <li class="ts-line mt-2 rounded-xl border border-warning/30 bg-warning/[0.06] px-3 py-3">
                <div class="flex flex-wrap items-baseline gap-x-2">
                  <span class="text-accent-link">claude-code</span><span class="text-fg">bash</span><span class="text-fg-muted">bun test</span>
                </div>
                {#if decision === 'pending'}
                  <div class="mt-3 flex flex-wrap items-center gap-2 font-sans">
                    <span class="mr-auto text-sm text-warning">{t.waiting}</span>
                    <button type="button" class="h-8 rounded-lg bg-button px-3 text-sm font-medium text-fg ring-1 ring-line transition-colors hover:bg-surface-active dark:ring-transparent" onclick={() => (decision = 'denied')}>{t.deny}</button>
                    <button type="button" class="h-8 rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg transition-colors hover:bg-accent-hover" onclick={() => (decision = 'allowed')}>{t.allow}</button>
                  </div>
                {:else if decision === 'allowed'}
                  <p class="mt-2 flex items-center gap-2 text-success"><Check size={13} /> {t.allowed}</p>
                {:else}
                  <p class="mt-2 text-danger">{t.denied}</p>
                {/if}
              </li>
            {/if}
          </ol>
        </div>
      </figure>
    </section>

    <!-- What agents can do: read like documentation, not a card grid -->
    <section id="fitur" class="scroll-mt-20 border-t border-line">
      <div class="mx-auto grid max-w-6xl gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)] lg:gap-16 lg:py-28">
        <div class="lg:sticky lg:top-24 lg:self-start">
          <h2 class="text-balance text-2xl font-semibold tracking-[-0.025em] sm:text-3xl">{t.featuresTitle}</h2>
          <p class="mt-4 max-w-[42ch] text-md leading-7 text-fg-muted">{t.featuresLead}</p>
        </div>
        <dl class="divide-y divide-line border-y border-line">
          {#each t.features as [name, tools, text] (name)}
            <div class="grid gap-x-8 gap-y-2 py-6 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)]">
              <dt>
                <span class="block text-md font-semibold tracking-[-0.01em]">{name}</span>
                <code class="mt-1 block font-mono text-sm text-fg-faint">{tools}</code>
              </dt>
              <dd class="text-base leading-6 text-fg-muted">{text}</dd>
            </div>
          {/each}
        </dl>
      </div>
    </section>

    <!-- Install: a real sequence, so the steps are numbered -->
    <section id="pasang" class="scroll-mt-20 border-t border-line bg-canvas">
      <div class="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-28">
        <h2 class="text-2xl font-semibold tracking-[-0.025em] sm:text-3xl">{t.howTitle}</h2>
        <div class="mt-7 grid gap-3 sm:grid-cols-2">
          <article class="min-w-0 rounded-xl border border-line bg-surface p-4">
            <h3 class="font-semibold">Linux · systemd</h3>
            <div class="mt-3 flex min-w-0 items-center gap-2 rounded-lg border border-line bg-canvas p-2">
              <code class="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs text-fg">{installCommands.linux}</code>
              <button type="button" onclick={() => void copyInstall('linux', installCommands.linux)} aria-label={lang === 'id' ? 'Salin perintah Linux' : 'Copy Linux command'} class="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-button px-2.5 text-xs font-medium text-fg hover:bg-surface-hover">
                {#if copied === 'linux'}<Check size={13} class="text-success" />{t.copied}{:else}<Copy size={13} />{t.copy}{/if}
              </button>
            </div>
            <p class="mt-2 text-xs text-fg-faint">{lang === 'id' ? 'Service otomatis · tanpa root' : 'Automatic service · no root'}</p>
          </article>
          <article class="min-w-0 rounded-xl border border-line bg-surface p-4">
            <h3 class="font-semibold">Termux · Android (arm64)</h3>
            <div class="mt-3 flex min-w-0 items-center gap-2 rounded-lg border border-line bg-canvas p-2">
              <code class="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs text-fg">{installCommands.termux}</code>
              <button type="button" onclick={() => void copyInstall('termux', installCommands.termux)} aria-label={lang === 'id' ? 'Salin perintah Termux' : 'Copy Termux command'} class="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-button px-2.5 text-xs font-medium text-fg hover:bg-surface-hover">
                {#if copied === 'termux'}<Check size={13} class="text-success" />{t.copied}{:else}<Copy size={13} />{t.copy}{/if}
              </button>
            </div>
            <p class="mt-2 text-xs text-fg-faint">{lang === 'id' ? 'termux-services · belum diuji di HP fisik' : 'termux-services · not tested on a physical phone'}</p>
          </article>
          <article class="min-w-0 rounded-xl border border-line bg-surface p-4">
            <h3 class="font-semibold">Windows · x64</h3>
            <a href={RELEASES} target="_blank" rel="noopener noreferrer" class="mt-3 inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm font-medium text-fg transition hover:bg-surface-hover">{lang === 'id' ? 'Unduh release' : 'Download release'} <ExternalLink size={14} /></a>
            <div class="mt-2 flex min-w-0 items-center gap-2 rounded-lg border border-line bg-canvas p-2">
              <code class="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs text-fg">toolsmith.exe install</code>
              <button type="button" onclick={() => void copyInstall('windows', 'toolsmith.exe install')} aria-label={lang === 'id' ? 'Salin perintah Windows' : 'Copy Windows command'} class="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-button px-2.5 text-xs font-medium text-fg hover:bg-surface-hover">
                {#if copied === 'windows'}<Check size={13} class="text-success" />{t.copied}{:else}<Copy size={13} />{t.copy}{/if}
              </button>
            </div>
            <p class="mt-2 text-xs text-fg-faint">{lang === 'id' ? 'Jalankan server manual' : 'Start server manually'}</p>
          </article>
          <article class="min-w-0 rounded-xl border border-line bg-surface p-4">
            <h3 class="font-semibold">macOS · Intel / Apple Silicon</h3>
            <a href={RELEASES} target="_blank" rel="noopener noreferrer" class="mt-3 inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm font-medium text-fg transition hover:bg-surface-hover">{lang === 'id' ? 'Unduh release' : 'Download release'} <ExternalLink size={14} /></a>
            <div class="mt-2 flex min-w-0 items-center gap-2 rounded-lg border border-line bg-canvas p-2">
              <code class="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs text-fg">./toolsmith install</code>
              <button type="button" onclick={() => void copyInstall('macos', './toolsmith install')} aria-label={lang === 'id' ? 'Salin perintah macOS' : 'Copy macOS command'} class="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-button px-2.5 text-xs font-medium text-fg hover:bg-surface-hover">
                {#if copied === 'macos'}<Check size={13} class="text-success" />{t.copied}{:else}<Copy size={13} />{t.copy}{/if}
              </button>
            </div>
            <p class="mt-2 text-xs text-fg-faint">{lang === 'id' ? 'Jalankan server manual' : 'Start server manually'}</p>
          </article>
        </div>
        <p class="mt-4 text-xs text-fg-faint">{lang === 'id' ? 'Desktop input dan securefs hanya Linux. Windows/macOS belum always-on service. Termux stable; nightly dan panduan lengkap ada di' : 'Desktop input and securefs are Linux-only. Windows/macOS have no always-on service. Termux stable; nightly and full instructions are in'} <a href="/install" class="font-medium text-accent-link underline-offset-2 hover:underline">/install</a>.</p>
      </div>
    </section>

    <section id="keamanan" class="scroll-mt-20 border-t border-line">
      <div class="mx-auto grid max-w-6xl gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)] lg:gap-16 lg:py-28">
        <h2 class="text-balance text-2xl font-semibold tracking-[-0.025em] sm:text-3xl">{t.secTitle}</h2>
        <ul class="space-y-5">
          {#each t.sec as line (line)}
            <li class="flex gap-3 text-md leading-7 text-fg-muted"><Check size={17} class="mt-1.5 shrink-0 text-success" />{line}</li>
          {/each}
        </ul>
      </div>
    </section>

    <section class="border-t border-line">
      <div class="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 py-16 sm:px-8 md:flex-row md:items-center">
        <p class="max-w-xl text-balance text-xl font-semibold tracking-[-0.02em]">{t.title}</p>
        <button type="button" onclick={onlogin} class="inline-flex h-11 items-center rounded-xl bg-accent px-5 text-md font-medium text-accent-fg transition-colors hover:bg-accent-hover">{signedIn ? t.nav.open : (lang === 'id' ? 'Masuk ke console' : 'Sign in to console')}</button>
      </div>
    </section>
  </main>

  <footer class="border-t border-line">
    <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-fg-subtle sm:px-8">
      <span class="flex items-center gap-2"><Logo size={18} />{t.footer}</span>
      <a href={REPO} target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 transition-colors hover:bg-surface-hover hover:text-fg">GitHub <ExternalLink size={14} /></a>
      <p class="w-full text-[13px] leading-5 text-fg-faint">
        {t.credits[0]} <a class="underline-offset-2 hover:text-fg hover:underline" href="https://github.com/LewisOrton/tailremote" target="_blank" rel="noopener noreferrer">TailRemote</a> (AGPL-3.0).
        {t.credits[1]} <a class="underline-offset-2 hover:text-fg hover:underline" href="https://github.com/cloudflare/cloudflared" target="_blank" rel="noopener noreferrer">cloudflared</a> (Apache-2.0).
        {t.credits[2]}
      </p>
    </div>
  </footer>
</div>

<style>
  /* New session lines appear once each; nothing else on the page animates on its own. */
  .ts-line { animation: ts-line-in 260ms ease-out both; }
  @keyframes ts-line-in { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .ts-line { animation: none; } }
</style>
