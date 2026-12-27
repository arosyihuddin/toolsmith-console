/**
 * Project Brain (Toolsmith MCP 0.10+): decisions and knowledge per project,
 * and syncing a project between runtimes (one hub, any number of replicas).
 *   GET  /api/projects/<id>/brain/<status|memory|history|conflicts|peers|pending|archives|review>
 *   POST /api/projects/<id>/brain/<memory|preview|hub|join|invite|retry|recover|disconnect|revoke|resolve>
 */
import { request } from './http';

export type BrainKind = 'summary' | 'handoff' | 'todo' | 'decision' | 'knowledge';
export type MemoryKind = 'decision' | 'knowledge';

export interface BrainMemory { id: string; kind: MemoryKind; content: string; revision: string; author: string; updated: string }

export type BrainValue =
  | { kind: 'summary'; text: string }
  | { kind: 'todo'; title: string; status: 'pending' | 'in_progress' | 'completed'; position: number }
  | { kind: 'handoff'; summary: string; done: string[]; next: string[]; files: string[]; pinned: boolean }
  | { kind: MemoryKind; text: string };

export interface BrainEvent {
  revision: string; origin: string; author: string; at: string; parents: string[];
  kind: BrainKind; id: string; value: BrainValue | null;
}

export type BrainStatus =
  | { protocol: 1; mode: 'local'; pending: number; conflicts: number }
  | {
      protocol: 1; mode: 'hub' | 'replica'; project: string; brain: string; replica: string;
      categories: BrainKind[]; endpoint: string | null; cursor: number;
      state: 'ready' | 'pending' | 'offline' | 'disconnecting' | string; synced: string | null;
      pending: number; conflicts: number;
    };

export interface BrainInventory { counts: Partial<Record<BrainKind, number>>; blocked: string[]; summary?: string }
export interface BrainHubPreview { brain: string; replica: string; categories: BrainKind[]; summary?: string; counts: Record<string, number> }
export interface BrainConflict { item: string; base: BrainEvent | null; tips: BrainEvent[] }
export interface BrainInvitation { brain: string; invitation: string; expires: number }
export interface BrainPairing { endpoint: string; brain: string; invitation: string; categories: BrainKind[] }

const enc = encodeURIComponent;
const path = (project: string, action: string) => `/api/projects/${enc(project)}/brain/${action}`;
const get = <T>(project: string, action: string, params: Record<string, string> = {}) => {
  const query = new URLSearchParams(params).toString();
  return request<T>(path(project, action) + (query ? '?' + query : ''));
};
const post = <T>(project: string, action: string, body: object = {}) =>
  request<T>(path(project, action), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const brainApi = {
  status: (project: string) => get<BrainStatus>(project, 'status'),
  memory: async (project: string, query = '') => (await get<{ items: BrainMemory[] }>(project, 'memory', query ? { q: query } : {})).items,
  /** Add (no id), edit (id + revision) or delete (id + revision, text null). */
  saveMemory: (project: string, input: { kind: MemoryKind; id?: string; revision?: string; text: string | null }) =>
    post<{ id: string; revision: string }>(project, 'memory', input),
  history: async (project: string, kind: BrainKind, id: string) => (await get<{ events: BrainEvent[] }>(project, 'history', { kind, id })).events,
  conflicts: async (project: string) => (await get<{ items: BrainConflict[] }>(project, 'conflicts')).items,
  peers: async (project: string) => (await get<{ items: { replica: string; revoked: number }[] }>(project, 'peers')).items,
  pending: async (project: string) => (await get<{ items: { item: string; revision: string }[] }>(project, 'pending')).items,
  /** What would be shared; with a pairing it also asks the hub. */
  preview: (project: string, input: { categories: BrainKind[] } & Partial<BrainPairing>) =>
    post<{ local: BrainInventory; hub?: BrainHubPreview }>(project, 'preview', input),
  makeHub: (project: string, categories: BrainKind[]) => post<BrainStatus & { snapshot: BrainInventory }>(project, 'hub', { confirm: true, categories }),
  join: (project: string, pairing: BrainPairing) => post<BrainStatus>(project, 'join', { ...pairing, confirm: true }),
  invite: (project: string) => post<BrainInvitation>(project, 'invite'),
  retry: (project: string) => post<BrainStatus>(project, 'retry'),
  recover: (project: string) => post<BrainStatus>(project, 'recover', { confirm: true }),
  disconnect: (project: string, keepPending = false) => post<BrainStatus>(project, 'disconnect', { keepPending }),
  revoke: (project: string, replica: string) => post<{ revoked: boolean }>(project, 'revoke', { replica }),
  resolve: (project: string, input: { kind: BrainKind; id: string; parents: string[]; value: BrainValue | null }) =>
    post<{ revision: string }>(project, 'resolve', input),
};

/** True when the runtime has no Brain API yet (Toolsmith MCP older than 0.10). */
export const brainUnsupported = (error: unknown) => (error as { status?: number } | null)?.status === 404;

export const brainKindLabel: Record<BrainKind, string> = {
  summary: 'Ringkasan', handoff: 'Serah terima', todo: 'Todo', decision: 'Keputusan', knowledge: 'Pengetahuan',
};

/** One-line text for any stored value (lists, conflicts, history). */
export function brainValueText(value: BrainValue | null): string {
  if (!value) return '(dihapus)';
  switch (value.kind) {
    case 'summary': case 'decision': case 'knowledge': return value.text;
    case 'todo': return `${value.title} · ${value.status}`;
    case 'handoff': return value.summary;
  }
}
