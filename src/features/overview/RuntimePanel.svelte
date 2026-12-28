<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { Badge, Panel } from "$lib/components/ui";
  import type { SystemTelemetry } from "$lib/types";

  interface Props {
    system: SystemTelemetry;
  }

  let { system }: Props = $props();

  const runtimes = $derived(Object.entries(system.runtime ?? {}));
  // Older runtimes send only interface names and counts; those show no addresses.
  const addresses = $derived(system.network?.addresses ?? []);
</script>

<Panel
  title={t('Runtime & Network')}
  description={t('Runtime yang terdeteksi dan alamat IP server.')}
  tag={t('LIVE')}
  tagTone="success"
>
  <div class="grid gap-4 p-4 sm:grid-cols-2">
    <section class="min-w-0">
      <div class="mb-2 flex items-center justify-between gap-2">
        <h3
          class="text-xs font-semibold uppercase tracking-wider text-fg-faint"
        >
          {t('Runtimes')}
        </h3>
        <span class="text-xs text-fg-faint">{runtimes.length}</span>
      </div>
      <dl class="space-y-2">
        {#each runtimes as [name, version] (name)}
          <div
            class="flex min-w-0 items-center justify-between gap-3 rounded-md border border-line bg-surface px-2.5 py-2 text-sm"
          >
            <dt class="truncate text-fg-subtle">{name}</dt>
            <dd class="shrink-0 font-medium text-fg-muted">
              {version ?? t("not installed")}
            </dd>
          </div>
        {:else}
          <p class="text-sm text-fg-subtle">{t('No runtimes detected.')}</p>
        {/each}
      </dl>
    </section>
    <section class="min-w-0">
      <div class="mb-2 flex items-center justify-between gap-2">
        <h3 class="text-sm font-medium text-fg">{t('Alamat IP')}</h3>
        <span class="text-xs tabular-nums text-fg-faint">{addresses.length}</span>
      </div>
      <ul class="max-h-[343px] divide-y divide-line overflow-y-auto rounded-md border border-line">
        {#each addresses as item (item.interface + item.address)}
          <li class="flex min-w-0 items-center justify-between gap-3 px-2.5 py-2" title={item.cidr ?? item.address}>
            <span class="truncate font-mono text-sm text-fg">{item.address}</span>
            <span class="shrink-0 text-xs text-fg-faint">{item.family}, {item.scope === 'public' ? t('publik') : t('privat')}</span>
          </li>
        {:else}
          <li class="px-3 py-5 text-center text-sm text-fg-subtle">{t('Tidak ada alamat IP.')}</li>
        {/each}
      </ul>
    </section>
  </div>
</Panel>
