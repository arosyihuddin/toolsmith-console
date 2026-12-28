/** Server Mode: services, logs and ports of the active Toolsmith instance (read-only). */
import { request } from './http';
import { runtimeUrl } from './runtime-url';

export type ServiceSource = 'docker' | 'systemd' | 'pm2' | 'nginx';
export type ServiceStatus = 'running' | 'stopped' | 'failed' | 'restarting' | 'exited' | 'unknown';
export type LogLevel = 'error' | 'warn' | 'info' | 'debug';

export interface ServicePort { port: number; targetPort?: number; protocol: 'tcp' | 'udp'; address?: string }

export interface ServerService {
  id: string;
  source: ServiceSource;
  name: string;
  description?: string;
  status: ServiceStatus;
  state: string;
  group?: string;
  startedAt?: string;
  cpuPercent?: number;
  memoryBytes?: number;
  restarts?: number;
  pid?: number;
  ports: ServicePort[];
  hasLogs: boolean;
}

export interface SourceStatus { available: boolean; error?: string; count: number }

export interface ServerOverview {
  generatedAt: string;
  sources: Record<ServiceSource, SourceStatus>;
  services: ServerService[];
}

export interface LogLine { t?: string; text: string; stream?: 'stdout' | 'stderr'; level?: LogLevel; service?: string }

export interface ListeningPort {
  protocol: 'tcp' | 'udp';
  address: string;
  port: number;
  process?: string;
  pid?: number;
  service?: string;
  serviceName?: string;
  exposure: 'local' | 'public';
}

export interface PortsResult { available: boolean; error?: string; ports: ListeningPort[]; conflicts: number[] }

export interface AccessSummary {
  file: string;
  lines: number;
  from?: string;
  to?: string;
  requests: number;
  status: Record<'2xx' | '3xx' | '4xx' | '5xx' | 'other', number>;
  topPaths: { path: string; count: number }[];
  topErrorPaths: { path: string; status: number; count: number }[];
  topIps: { ip: string; count: number }[];
  bytes: number;
}

export interface CustomLogFile { path: string; label?: string }

const qs = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') search.set(key, String(value));
  return search.toString();
};

export type ServerAction = 'start' | 'stop' | 'restart' | 'reload' | 'compose-restart' | 'nginx-test' | 'nginx-reload' | 'docker-prune' | 'terminate' | 'kill';
export interface ServerActionInfo {
  action: ServerAction; label: string; danger: boolean; confirm: 'simple' | 'typed'; sudo: boolean; disabledReason?: string;
}
export interface ServerActionRecord {
  id: string; at: string; actor: string; serviceId: string; serviceName: string; action: ServerAction; ok: boolean; message: string; durationMs: number;
}
export interface BuiltInRule { name: string; match: 'exact' | 'contains' | 'prefix' }
export interface ServerActionSettings {
  enabled: boolean;
  protected: string[];
  sudoConfigured?: boolean;
  /** Lists built into the runtime; absent on older runtimes. */
  builtIn?: { protected: BuiltInRule[]; blocked: BuiltInRule[] };
}
export interface DockerPrunePreview { danglingImages: number; danglingImageBytes: number; buildCacheEntries: number; buildCacheBytes: number }
export interface TimerJob {
  kind: 'timer'; id: string; scope: 'system' | 'user'; unit: string; description?: string; activates?: string;
  schedule: string[]; nextAt?: string; lastAt?: string; result?: string; enabled?: boolean; active: boolean;
}
export interface CronJob { kind: 'cron'; id: string; source: string; user?: string; schedule: string; command: string; nextAt?: string }
export interface ScheduleResult { timers: TimerJob[]; cron: CronJob[]; cronFolders: { path: string; period: string; scripts: string[] }[]; warnings: string[] }
export interface Filesystem { device: string; type: string; totalBytes: number; usedBytes: number; availableBytes: number; mounts: string[]; inodesTotal?: number; inodesUsed?: number }
export interface DockerDisk {
  images: { count: number; bytes: number; reclaimableBytes: number };
  containers: { count: number; bytes: number };
  volumes: { count: number; bytes: number; unusedCount: number };
  buildCache: { count: number; bytes: number; reclaimableBytes: number };
}
export interface FolderUsageResult { path: string; totalBytes?: number; folders: { path: string; bytes: number }[]; skipped: number }
export interface UfwRule { to: string; action: string; from: string; comment?: string; v6: boolean }
export interface FirewallStatus {
  tool?: 'ufw' | 'firewalld' | 'nftables' | 'iptables'; installed: string[]; serviceActive?: boolean;
  read: boolean; needsSudo: boolean; active?: boolean; defaults?: string; rules?: UfwRule[]; raw?: string; error?: string;
}
export interface CertificateInfo {
  path: string; source: 'nginx' | 'letsencrypt'; sites: string[]; subject?: string; names: string[]; issuer?: string;
  validFrom?: string; validTo?: string; daysLeft?: number; error?: string;
}

export interface SystemProcess {
  pid: number; ppid: number; name: string; command: string; user: string; uid: number; state: string; threads: number;
  cpuPercent?: number; memoryBytes: number; memoryPercent: number; startTicks: number; startedAt?: string;
  unit?: string; container?: string; kernel: boolean; protectedReason?: string; critical: boolean;
}
export interface ProcessList { supported: boolean; processes: SystemProcess[]; memoryTotalBytes: number; cpuCount: number; canSignalOthers: boolean; selfUid: number; takenAt: string }

const jsonBody = (method: string, body: unknown) => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const serverApi = {
  overview: (all = false) => request<ServerOverview>('/api/server/overview' + (all ? '?all=1' : '')),
  detail: (id: string) => request<{ id: string; detail: Record<string, unknown> }>('/api/server/service?' + qs({ id })),
  logs: (id: string, options: { lines?: number; since?: string; until?: string } = {}) =>
    request<{ id: string; lines: LogLine[]; warnings: string[] }>('/api/server/logs?' + qs({ id, ...options })),
  /** EventSource URL for live lines of up to six services. */
  streamUrl: (ids: string[]) => runtimeUrl('/api/server/logs/stream?' + ids.map((id) => 'id=' + encodeURIComponent(id)).join('&')),
  ports: () => request<PortsResult>('/api/server/ports'),
  nginxSummary: (id: string) => request<AccessSummary>('/api/server/nginx/summary?' + qs({ id })),
  logFiles: async () => (await request<{ files: CustomLogFile[] }>('/api/server/log-files')).files,
  saveLogFiles: async (files: CustomLogFile[]) => (await request<{ files: CustomLogFile[] }>('/api/server/log-files', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ files }),
  })).files,
  actionSettings: () => request<ServerActionSettings>('/api/server/actions/settings'),
  saveActionSettings: (patch: Partial<Pick<ServerActionSettings, 'enabled' | 'protected'>>) => request<ServerActionSettings>('/api/server/actions/settings', jsonBody('PUT', patch)),
  actionHistory: async () => (await request<{ history: ServerActionRecord[] }>('/api/server/actions/history')).history,
  availableActions: (id: string) => request<{ id: string; name: string; blockedReason?: string; actions: ServerActionInfo[] }>('/api/server/actions/available?' + qs({ id })),
  /** Resolves with the record also when the action itself failed; check `record.ok`. Throws only when it was refused. */
  runAction: (id: string, action: ServerAction, confirm?: string) => request<{ record: ServerActionRecord; output?: string }>('/api/server/actions/run', jsonBody('POST', { id, action, ...(confirm ? { confirm } : {}) })),
  schedule: () => request<ScheduleResult>('/api/server/schedule'),
  disk: () => request<{ filesystems: Filesystem[]; docker: DockerDisk | null }>('/api/server/disk'),
  largestFolders: (path: string) => request<FolderUsageResult>('/api/server/disk/folders?' + qs({ path })),
  firewall: (withRules = false) => request<FirewallStatus>('/api/server/security/firewall' + (withRules ? '?rules=1' : '')),
  certificates: () => request<{ certificates: CertificateInfo[]; letsencryptReadable: boolean }>('/api/server/security/certificates'),
  processes: () => request<ProcessList>('/api/server/processes'),
  /** Resolves with the record also when sending the signal failed; throws only when it was refused. */
  stopProcess: (target: { pid: number; startTicks: number }, signal: 'TERM' | 'KILL', confirm?: string) =>
    request<{ record: ServerActionRecord; exited: boolean }>('/api/server/processes/stop', jsonBody('POST', { ...target, signal, ...(confirm ? { confirm } : {}) })),
  dockerPrunePreview: () => request<DockerPrunePreview>('/api/server/actions/docker-prune'),
  dockerPrune: () => request<{ record: ServerActionRecord }>('/api/server/actions/docker-prune', { method: 'POST' }),
};
