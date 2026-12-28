<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount, untrack } from 'svelte';
  import type { SystemTelemetry } from '$lib/types';

  interface Props { system: SystemTelemetry }
  let { system }: Props = $props();

  const memoryUsedGiB = $derived(system.memory?.used_bytes == null ? null : system.memory.used_bytes / 1024 ** 3);
  const memoryTotalGiB = $derived(system.memory?.total_bytes == null ? null : system.memory.total_bytes / 1024 ** 3);
  const gpu = $derived(system.gpu?.devices?.[0]);

  // Short rolling history for the small resource charts.
  type Sample = { cpu: number | null; mem: number | null; gpu: number | null };
  let history = $state<Sample[]>([]);
  $effect(() => {
    const sample: Sample = {
      cpu: system.cpu?.usage_percent == null ? null : Math.max(0, Math.min(100, system.cpu.usage_percent)),
      mem: memoryUsedGiB == null || !memoryTotalGiB ? null : (memoryUsedGiB / memoryTotalGiB) * 100,
      gpu: gpu?.utilization_gpu_percent == null ? null : Math.max(0, Math.min(100, gpu.utilization_gpu_percent)),
    };
    history = [...untrack(() => history).slice(-59), sample];
  });
  const line = (key: keyof Sample) => {
    const points = history.map((s, i) => (s[key] == null ? null : `${history.length < 2 ? 0 : (i / (history.length - 1)) * 100},${40 - (s[key]! / 100) * 38}`)).filter(Boolean);
    return points.join(' ');
  };
  const last = (key: keyof Sample) => history.at(-1)?.[key] ?? null;

  onMount(() => {
    const onInstanceChange = () => { history = []; };
    window.addEventListener('toolsmith-console:instance-change', onInstanceChange);
    return () => window.removeEventListener('toolsmith-console:instance-change', onInstanceChange);
  });
</script>

<div class="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-3">
  {#each [
    { key: 'cpu' as const, label: 'CPU', note: (system.cpu?.logical_cores ?? '—') + ' core', color: 'rgb(var(--c-info))' },
    { key: 'mem' as const, label: 'RAM', note: memoryTotalGiB == null ? '—' : (memoryUsedGiB ?? 0).toFixed(1) + ' / ' + memoryTotalGiB.toFixed(1) + ' GiB', color: 'rgb(var(--c-accent))' },
    { key: 'gpu' as const, label: 'GPU', note: gpu?.name ?? 'Tidak ada', color: 'rgb(var(--c-warning))' },
  ] as chart (chart.key)}
    <div class="bg-surface-raised px-4 pb-3 pt-3.5">
      <div class="flex items-baseline justify-between gap-2">
        <span class="text-base font-medium">{t(chart.label)}</span>
        <span class="text-lg font-semibold tabular-nums">{last(chart.key) == null ? '—' : last(chart.key)!.toFixed(0) + '%'}</span>
      </div>
      <p class="truncate text-xs text-fg-faint">{t(chart.note)}</p>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" class="mt-2 block h-16 w-full" role="img" aria-label={chart.label + t(' dalam beberapa menit terakhir')}>
        <line x1="0" x2="100" y1="39.5" y2="39.5" stroke="currentColor" stroke-opacity="0.12" />
        {#if history.length > 1 && line(chart.key)}<polyline points={line(chart.key)} fill="none" stroke={chart.color} stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" />{/if}
      </svg>
    </div>
  {/each}
</div>
