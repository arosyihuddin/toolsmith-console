import { Box, Cog, Globe, Layers, type LucideIcon } from '@lucide/svelte';
import type { BadgeTone } from '$lib/components/ui';
import type { LogLevel, ServerService, ServiceSource, ServiceStatus } from '$lib/api';
import { shortDuration, t } from '$lib/i18n/index.svelte';

export const sourceMeta: Record<ServiceSource, { label: string; icon: LucideIcon }> = {
  docker: { label: 'Docker', icon: Box },
  systemd: { label: 'systemd', icon: Cog },
  pm2: { label: 'PM2', icon: Layers },
  nginx: { label: 'Nginx', icon: Globe },
};

export const statusMeta: Record<ServiceStatus, { label: string; tone: BadgeTone; dot: 'success' | 'warning' | 'danger' | 'muted' }> = {
  running: { label: 'Running', tone: 'success', dot: 'success' },
  restarting: { label: 'Restarting', tone: 'warning', dot: 'warning' },
  failed: { label: 'Gagal', tone: 'danger', dot: 'danger' },
  stopped: { label: 'Berhenti', tone: 'neutral', dot: 'muted' },
  exited: { label: 'Selesai', tone: 'neutral', dot: 'muted' },
  unknown: { label: 'Tak diketahui', tone: 'neutral', dot: 'muted' },
};

export const levelClass: Record<LogLevel, string> = {
  error: 'text-danger',
  warn: 'text-warning',
  info: 'text-fg-muted',
  debug: 'text-fg-faint',
};

export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

export function formatUptime(startedAt: string | undefined, now = Date.now()): string {
  if (!startedAt) return '—';
  return shortDuration((now - new Date(startedAt).getTime()) / 1000);
}

export function formatPorts(service: ServerService): string {
  return service.ports.map((p) => (p.targetPort && p.targetPort !== p.port ? `${p.port}→${p.targetPort}` : String(p.port)) + (p.protocol === 'udp' ? '/udp' : '')).join(', ');
}

/** Problems first, then running, then the rest; alphabetical inside each. */
export function serviceOrder(a: ServerService, b: ServerService): number {
  const rank = (s: ServerService) => (s.status === 'failed' ? 0 : s.status === 'restarting' ? 1 : s.status === 'running' ? 2 : 3);
  return rank(a) - rank(b) || a.name.localeCompare(b.name);
}

export function isProblem(service: ServerService): boolean {
  return service.status === 'failed' || service.status === 'restarting';
}

/** A stable colour per service in combined log views. */
const TAG_COLOURS = ['text-info', 'text-accent-link', 'text-success', 'text-warning', 'text-fg', 'text-danger'];
export function tagColour(index: number): string {
  return TAG_COLOURS[index % TAG_COLOURS.length]!;
}

/** Hand-off from the Services page to the log page ("Buka di Log server"). */
class LogSelection {
  pending = $state<string[]>([]);
  open(ids: string[]) { this.pending = ids.slice(0, 6); }
  take(): string[] { const ids = this.pending; this.pending = []; return ids; }
}
export const logSelection = new LogSelection();

/** "dalam 2j 5m" for a time ahead, "3j lalu" for one behind; empty when unknown. */
export function relativeTime(iso: string | undefined, now = Date.now()): string {
  if (!iso) return '';
  const seconds = (new Date(iso).getTime() - now) / 1000;
  if (!Number.isFinite(seconds)) return '';
  if (Math.abs(seconds) < 60) return seconds >= 0 ? t('sebentar lagi') : t('baru saja');
  return seconds >= 0 ? t('dalam {v0}', { v0: shortDuration(seconds) }) : t('{v0} lalu', { v0: shortDuration(-seconds) });
}
