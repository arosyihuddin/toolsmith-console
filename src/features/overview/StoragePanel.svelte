<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { Meter, Panel } from '$lib/components/ui';
  import type { SystemTelemetry } from '$lib/types';
  import { EMPTY, formatGiB } from '$lib/utils/format';

  interface Props {
    system: SystemTelemetry;
  }

  let { system }: Props = $props();

  const devices = $derived(system.gpu?.devices ?? []);
  const gpu = $derived(devices[0]);
  const disk = $derived(system.disk);
</script>

<Panel title={t('GPU & Storage')} description={t('Accelerator and filesystem telemetry.')} tag={t('LIVE')} tagTone="success">
  <div class="space-y-5 p-4">
    {#if gpu}
      <div class="rounded-md border border-line bg-surface p-3">
        <div class="flex items-center justify-between gap-2 text-sm">
          <span class="text-fg-subtle">{t('GPU{v0}', { v0: devices.length > 1 ? ` · ${devices.length} devices` : '' })}</span>
          <span class="truncate font-medium text-fg">{gpu.name ?? t('Unknown GPU')}</span>
        </div>
        <dl class="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm text-fg-subtle">
          <div>{t('Util')} <span class="font-medium text-fg-muted">{gpu.utilization_gpu_percent ?? EMPTY}%</span></div>
          <div>{t('Temp')} <span class="font-medium text-fg-muted">{t('{v0}°C', { v0: gpu.temperature_c ?? EMPTY })}</span></div>
          <div>{t('VRAM')} <span class="font-medium text-fg-muted">{t('{v0} / {v1} MiB', { v0: gpu.memory_used_mib ?? EMPTY, v1: gpu.memory_total_mib ?? EMPTY })}</span></div>
          <div>{t('Power')} <span class="font-medium text-fg-muted">{t('{v0} W', { v0: gpu.power_draw_w ?? EMPTY })}</span></div>
        </dl>
      </div>
    {:else}
      <div class="rounded-md border border-dashed border-line px-3 py-4 text-center text-sm text-fg-subtle">{t('No GPU telemetry available.')}</div>
    {/if}
    <Meter
      label="Disk {disk?.path ?? ''}"
      detail="{formatGiB(disk?.used_bytes)} / {formatGiB(disk?.total_bytes)}"
      percent={disk?.usage_percent ?? null}
    />
  </div>
</Panel>
