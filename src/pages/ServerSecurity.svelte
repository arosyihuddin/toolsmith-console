<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from 'svelte';
  import { FileKey2, LoaderCircle, RefreshCw, ShieldOff } from '@lucide/svelte';
  import { errorMessage, serverApi, type CertificateInfo, type FirewallStatus } from '$lib/api';
  import { Button, EmptyState, IconButton, Panel, Skeleton, StatusDot } from '$lib/components/ui';
  import { openSettings } from '$lib/stores/settings-dialog';
  import { formatDateTime } from '$lib/utils/format';

  let firewall = $state<FirewallStatus | null>(null);
  let firewallError = $state('');
  let reading = $state(false);
  let certs = $state<CertificateInfo[] | null>(null);
  let letsencryptReadable = $state(true);
  let certError = $state('');

  const TOOL: Record<string, string> = { ufw: 'UFW', firewalld: 'firewalld', nftables: 'nftables', iptables: 'iptables' };

  async function loadFirewall(withRules = false) {
    if (withRules) reading = true;
    try { firewall = await serverApi.firewall(withRules); firewallError = ''; }
    catch (err) { firewallError = errorMessage(err, 'Status firewall tidak bisa dibaca'); }
    finally { reading = false; }
  }
  async function loadCerts() {
    try { const result = await serverApi.certificates(); certs = result.certificates; letsencryptReadable = result.letsencryptReadable; certError = ''; }
    catch (err) { certError = errorMessage(err, 'Sertifikat tidak bisa dibaca'); certs = []; }
  }
  onMount(() => { void loadFirewall(); void loadCerts(); });

  const statusText = $derived.by(() => {
    if (!firewall?.tool) return '';
    const active = firewall.read ? firewall.active : firewall.serviceActive;
    if (active === undefined) return t('Status belum diketahui');
    return active ? t('Aktif') : t('Tidak aktif');
  });
  const statusTone = $derived<'success' | 'danger' | 'muted'>(!firewall?.tool ? 'muted' : (firewall.read ? firewall.active : firewall.serviceActive) ? 'success' : (firewall.read ? firewall.active : firewall.serviceActive) === false ? 'danger' : 'muted');
  const actionTone = (action: string) => (/DENY|REJECT/i.test(action) ? 'text-danger' : /LIMIT/i.test(action) ? 'text-warning' : 'text-fg-muted');
  const daysTone = (days: number | undefined) => (days === undefined ? 'text-fg-faint' : days < 0 ? 'text-danger' : days < 14 ? 'text-warning' : 'text-fg-muted');
  function daysText(days: number | undefined) {
    if (days === undefined) return '—';
    if (days < 0) return t('kedaluwarsa {v0} hari lalu', { v0: -days });
    if (days === 0) return t('kedaluwarsa hari ini');
    return t('{v0} hari lagi', { v0: days });
  }
  const RULES = 'grid grid-cols-[minmax(0,1fr)_96px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-3';
</script>

<div class="flex w-full min-w-0 flex-col gap-4">
  <Panel title={t('Firewall')} description={t('Aturan firewall dibaca apa adanya, tidak diubah dari sini.')}>
    {#snippet actions()}
      <IconButton label={t('Muat ulang')} onclick={() => void loadFirewall(firewall?.read ?? false)} disabled={reading}><RefreshCw size={15} class={reading ? 'animate-spin' : ''} /></IconButton>
    {/snippet}
    {#if firewallError}<p class="border-b border-line bg-danger/5 px-4 py-2.5 text-sm text-danger" role="alert">{t(firewallError)}</p>{/if}
    {#if !firewall && !firewallError}
      <div class="p-4" aria-busy="true" aria-label={t('Memuat firewall')}><Skeleton class="h-4 w-64" /></div>
    {:else if firewall && !firewall.tool}
      <EmptyState icon={ShieldOff} title={t('Tidak ada firewall yang terpasang')} description={t('UFW, firewalld, nftables dan iptables tidak ditemukan di server ini.')} />
    {:else if firewall}
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <span class="flex items-center gap-2 text-sm text-fg"><StatusDot tone={statusTone} />{TOOL[firewall.tool!]}, {statusText}</span>
        {#if firewall.installed.length > 1}<span class="text-xs text-fg-faint">{t('Juga terpasang: {v0}', { v0: firewall.installed.filter((tool) => tool !== firewall?.tool).map((tool) => TOOL[tool] ?? tool).join(', ') })}</span>{/if}
        <span class="ml-auto"></span>
        {#if firewall.needsSudo}
          <span class="text-xs text-fg-subtle">{t('Butuh password sudo untuk membaca aturan.')}</span>
          <Button size="sm" variant="ghost" onclick={() => openSettings('sudo')}>{t('Atur password sudo')}</Button>
        {:else if !firewall.read}
          <Button size="sm" disabled={reading} onclick={() => void loadFirewall(true)}>{#if reading}<LoaderCircle size={14} class="animate-spin" />{/if} {t('Baca aturan')}</Button>
        {/if}
      </div>
      {#if firewall.error}<p class="border-t border-line bg-danger/5 px-4 py-2.5 text-sm text-danger">{t(firewall.error)}</p>{/if}
      {#if firewall.read && firewall.defaults}
        <p class="border-t border-line px-4 py-2.5 text-sm text-fg-muted"><span class="text-fg-subtle">{t('Bawaan')}:</span> {firewall.defaults}</p>
      {/if}
      {#if firewall.read && firewall.rules}
        {#if firewall.rules.length === 0}
          <p class="border-t border-line px-4 py-6 text-center text-sm text-fg-subtle">{t('Belum ada aturan. Hanya kebijakan bawaan yang berlaku.')}</p>
        {:else}
          <div class="overflow-x-auto border-t border-line">
            <div class="min-w-[620px]">
              <div class="{RULES} border-b border-line px-4 py-2 text-xs text-fg-faint"><span>{t('Ke')}</span><span>{t('Aksi')}</span><span>{t('Dari')}</span><span>{t('Catatan')}</span></div>
              <div class="divide-y divide-line">
                {#each firewall.rules as rule, index (index)}
                  <div class="{RULES} px-4 py-2">
                    <span class="truncate font-mono text-xs text-fg">{rule.to}</span>
                    <span class={['text-xs', actionTone(rule.action)]}>{rule.action}</span>
                    <span class="truncate font-mono text-xs text-fg-subtle">{rule.from}</span>
                    <span class="truncate text-xs text-fg-faint">{rule.comment ?? ''}</span>
                  </div>
                {/each}
              </div>
            </div>
          </div>
        {/if}
      {:else if firewall.read && firewall.raw !== undefined}
        <pre class="max-h-[28rem] overflow-auto border-t border-line px-4 py-3 font-mono text-xs leading-5 whitespace-pre text-fg-subtle">{firewall.raw || t('(kosong)')}</pre>
      {/if}
    {/if}
  </Panel>

  <Panel title={t('Sertifikat SSL')} description={t('Sertifikat yang dipakai situs nginx dan yang ada di Let\'s Encrypt, diurutkan dari yang paling cepat kedaluwarsa.')}>
    {#snippet actions()}
      <IconButton label={t('Muat ulang')} onclick={() => { certs = null; void loadCerts(); }}><RefreshCw size={15} /></IconButton>
    {/snippet}
    {#if certError}<p class="border-b border-line bg-danger/5 px-4 py-2.5 text-sm text-danger" role="alert">{t(certError)}</p>{/if}
    {#if !letsencryptReadable}<p class="border-b border-line bg-warning/5 px-4 py-2 text-sm text-warning">{t('Folder /etc/letsencrypt tidak bisa dibaca oleh user Toolsmith. Sertifikat di sana tidak ikut terdaftar.')}</p>{/if}
    {#if certs === null}
      <div class="p-4" aria-busy="true" aria-label={t('Memuat sertifikat')}><Skeleton class="h-4 w-64" /></div>
    {:else if certs.length === 0}
      <EmptyState icon={FileKey2} title={t('Belum ada sertifikat')} description={t('Tidak ada situs nginx yang memakai SSL, dan tidak ada sertifikat Let\'s Encrypt.')} />
    {:else}
      <ul class="divide-y divide-line">
        {#each certs as cert (cert.path)}
          <li class="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3">
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm text-fg">{cert.names[0] ?? cert.subject ?? cert.sites[0] ?? cert.path}{#if cert.names.length > 1}<span class="text-fg-faint">{t(', +{v0} nama', { v0: cert.names.length - 1 })}</span>{/if}</p>
              <p class="truncate font-mono text-xs text-fg-faint" title={cert.path}>{cert.path}</p>
              {#if cert.error}<p class="text-xs text-danger">{t(cert.error)}</p>{/if}
            </div>
            <div class="text-right">
              <p class={['text-sm tabular-nums', daysTone(cert.daysLeft)]}>{daysText(cert.daysLeft)}</p>
              <p class="text-xs text-fg-faint">{[cert.issuer, cert.validTo ? formatDateTime(cert.validTo) : ''].filter(Boolean).join(', ')}</p>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </Panel>
</div>
