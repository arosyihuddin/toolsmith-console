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

export type ServerAction = 'start' | 'stop' | 'restart' | 'reload' | 'compose-restart' | 'nginx-test' | 'nginx-reload' | 'docker-prune';
export interface ServerActionInfo {
  action: ServerAction; label: string; danger: boolean; confirm: 'simple' | 'typed'; sudo: boolean; disabledReason?: string;
}
export interface ServerActionRecord {
  id: string; at: string; actor: string; serviceId: string; serviceName: string; action: ServerAction; ok: boolean; message: string; durationMs: number;
}
export interface ServerActionSettings { enabled: boolean; protected: string[]; sudoConfigured?: boolean }
export interface DockerPrunePreview { danglingImages: number; danglingImageBytes: number; buildCacheEntries: number; buildCacheBytes: number }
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
  dockerPrunePreview: () => request<DockerPrunePreview>('/api/server/actions/docker-prune'),
  dockerPrune: () => request<{ record: ServerActionRecord }>('/api/server/actions/docker-prune', { method: 'POST' }),
};
