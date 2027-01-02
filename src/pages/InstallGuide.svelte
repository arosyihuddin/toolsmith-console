<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { Check, Copy, ExternalLink, Info, Terminal } from '@lucide/svelte';
  import { Panel } from '$lib/components/ui';

  const REPO = 'https://github.com/arosyihuddin/toolsmith-mcp';
  const RELEASES = `${REPO}/releases/latest`;
  const commands = {
    linux: 'curl -fsSL https://raw.githubusercontent.com/arosyihuddin/toolsmith-mcp/main/install.sh | bash',
    termux: 'curl -fsSL https://raw.githubusercontent.com/arosyihuddin/toolsmith-mcp/main/install-termux.sh | bash',
  } as const;
  let copied = $state<string | null>(null);
  async function copyCommand(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      copied = id;
      window.setTimeout(() => { if (copied === id) copied = null; }, 1600);
    } catch {
      copied = null;
    }
  }
</script>

<svelte:head>
  <title>{t('Pasang Toolsmith')} · Toolsmith</title>
</svelte:head>

<div class="mx-auto flex w-full max-w-5xl flex-col gap-5 p-4 sm:p-6 lg:p-8">
  <header class="space-y-1">
    <h1 class="text-xl font-semibold tracking-tight text-fg">{t('Pasang Toolsmith')}</h1>
    <p class="text-sm text-fg-muted">{t('Pilih petunjuk sesuai sistem operasi dan arsitektur CPU Anda.')}</p>
  </header>

  <Panel title={t('Setup awal')} description={t('Token ditampilkan di terminal saat instalasi pertama.')}>
    <div class="space-y-1 p-4 text-sm text-fg-muted">
      <p>{t('Simpan token dari output installer. Untuk melihatnya lagi, jalankan')} <code class="font-mono text-fg">toolsmith token</code>.</p>
      <p>{t('Ganti token dengan')} <code class="font-mono text-fg">toolsmith token --rotate</code>{t('; konektor lama harus disiapkan ulang.')}</p>
    </div>
  </Panel>

  <Panel title="Linux · systemd" description={t('Disarankan: memasang service systemd untuk user saat ini.')}>
    <div class="space-y-3 p-4 sm:p-5">
      <p class="text-sm leading-6 text-fg-muted">{t('Jalankan perintah ini di terminal. Installer mengonfigurasi dan menjalankan Toolsmith untuk user Anda tanpa akses root.')}</p>
      <div class="flex min-w-0 items-center gap-2 rounded-lg border border-line bg-canvas p-2.5">
        <Terminal size={15} class="shrink-0 text-fg-faint" />
        <code class="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs text-fg">{commands.linux}</code>
        <button type="button" class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-button px-2.5 text-xs font-medium text-fg hover:bg-surface-hover" onclick={() => void copyCommand('linux', commands.linux)} aria-label={t('Salin perintah instalasi Linux')}>
          {#if copied === 'linux'}<Check size={13} class="text-success" />{t('Copied')}{:else}<Copy size={13} />{t('Copy')}{/if}
        </button>
      </div>
      <p class="text-xs text-fg-faint">{t('Memerlukan Linux dengan systemd, curl, dan Git. Service dikelola melalui systemctl --user.')}</p>
    </div>
  </Panel>

  <Panel title="Termux · Android" description={t('Pasang melalui aplikasi Termux di Android.')}>
    <div class="space-y-3 p-4 sm:p-5">
      <p class="text-sm leading-6 text-fg-muted">{t('Jalankan perintah ini di Termux. Installer menggunakan paket Termux dan termux-services untuk menjalankan server di lingkungan Termux.')}</p>
      <div class="flex min-w-0 items-center gap-2 rounded-lg border border-line bg-canvas p-2.5">
        <Terminal size={15} class="shrink-0 text-fg-faint" />
        <code class="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs text-fg">{commands.termux}</code>
        <button type="button" class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-button px-2.5 text-xs font-medium text-fg hover:bg-surface-hover" onclick={() => void copyCommand('termux', commands.termux)} aria-label={t('Salin perintah instalasi Termux')}>
          {#if copied === 'termux'}<Check size={13} class="text-success" />{t('Copied')}{:else}<Copy size={13} />{t('Copy')}{/if}
        </button>
      </div>
      <p class="text-xs text-fg-faint">{t('Perintah ini mengasumsikan install-termux.sh tersedia di branch utama repository.')}</p>
    </div>
  </Panel>

  <Panel title="Windows" description={t('Unduh aset release yang sudah dikompilasi.')}>
    <div class="space-y-2 p-4 sm:p-5">
      <p class="text-sm leading-6 text-fg-muted">{t('Buka GitHub release terbaru dan unduh arsip Windows yang sesuai dengan CPU Anda (x64 atau ARM64 jika tersedia). Ekstrak, lalu jalankan executable Toolsmith secara manual dari terminal.')}</p>
      <a class="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm font-medium text-fg transition hover:bg-surface-hover" href={RELEASES} target="_blank" rel="noopener noreferrer">{t('Lihat aset release')} <ExternalLink size={14} /></a>
      <p class="text-xs text-fg-faint">{t('Windows saat ini belum memasang service latar belakang always-on; jalankan server secara manual saat diperlukan.')}</p>
    </div>
  </Panel>

  <Panel title="macOS" description={t('Build terpisah untuk Intel dan Apple Silicon.')}>
    <div class="space-y-2 p-4 sm:p-5">
      <p class="text-sm leading-6 text-fg-muted">{t('Buka GitHub release terbaru dan pilih aset macOS Intel (x86_64) atau Apple Silicon (arm64) yang sesuai dengan Mac Anda. Ekstrak, lalu jalankan executable Toolsmith secara manual dari terminal.')}</p>
      <a class="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm font-medium text-fg transition hover:bg-surface-hover" href={RELEASES} target="_blank" rel="noopener noreferrer">{t('Lihat aset release')} <ExternalLink size={14} /></a>
      <p class="text-xs text-fg-faint">{t('macOS saat ini belum memasang service latar belakang always-on; jalankan server secara manual saat diperlukan.')}</p>
    </div>
  </Panel>

  <div class="flex gap-3 rounded-lg border border-line bg-surface-raised p-4">
    <Info size={17} class="mt-0.5 shrink-0 text-fg-muted" />
    <div class="space-y-1 text-sm leading-6 text-fg-muted">
      <p class="font-medium text-fg">{t('Batasan platform')}</p>
      <p>{t('Otomasi input desktop dan integrasi securefs hanya tersedia di Linux. Termux menggunakan termux-services; Windows dan macOS memerlukan server dijalankan manual dan belum menyediakan service always-on.')}</p>
      <a class="inline-flex items-center gap-1 text-accent-link hover:underline" href={REPO} target="_blank" rel="noopener noreferrer">{t('Repository sumber Toolsmith')} <ExternalLink size={12} /></a>
    </div>
  </div>
</div>
