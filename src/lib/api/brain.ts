import { request, postJson } from "./http";
import type { Project } from "$lib/types";

export const labels = {
  summary: "Ringkasan",
  handoff: "Serah terima",
  todo: "Todo",
  decision: "Keputusan",
  knowledge: "Pengetahuan",
};
export type Kind = keyof typeof labels;
export const kinds = Object.keys(labels) as Kind[];
export const states: Record<string, string> = {
  ready: "Siap",
  pending: "Menyinkronkan",
  offline: "Hub offline",
  revoked: "Akses dicabut",
  incompatible: "Versi tidak cocok",
  restore_required: "Perlu pemulihan",
  rejected: "Sinkronisasi ditolak",
  disconnecting: "Menunggu konfirmasi pemutusan",
};
export interface Status {
  protocol: number;
  mode: "local" | "hub" | "replica";
  brain?: string;
  replica?: string;
  categories?: Kind[];
  endpoint?: string;
  state?: string;
  synced?: string;
  conflicts: number;
  pending: number;
  pullOnly?: boolean;
}
export interface Memory {
  id: string;
  revision: string;
  author: string;
  updated: string;
  kind: "decision" | "knowledge";
  content: string;
  /** From runtimes with titled memory; older ones send only content. */
  title?: string;
  status?: MemoryStatus;
  /** Search result excerpt, matches wrapped in «…». */
  snippet?: string;
}
export type MemoryStatus = "active" | "stale" | "superseded";
export const memoryStatusLabels: Record<MemoryStatus, string> = { active: "Aktif", stale: "Usang", superseded: "Digantikan" };

/** Splits the "# Title / Status:" header (written by the runtime) from a memory's text. */
export function memoryParts(item: Memory): { title: string; status: MemoryStatus; body: string } {
  const lines = item.content.replace(/\r\n/g, "\n").split("\n");
  let index = 0;
  let title = "";
  if (/^# \S/.test(lines[0] ?? "")) {
    title = lines[0]!.slice(2).trim();
    index = 1;
  }
  if (/^status:\s*(active|stale|superseded)\b/i.test(lines[index] ?? "")) index += 1;
  const body = lines.slice(index).join("\n").trim();
  return { title: item.title || title || body.split("\n")[0]!.slice(0, 100), status: item.status ?? "active", body };
}

/** «match» markers in a snippet as text/mark pieces, for rendering without HTML. */
export function snippetParts(snippet: string): { text: string; mark: boolean }[] {
  return snippet.split(/(«[^»]*»)/).filter(Boolean).map((part) =>
    part.startsWith("«") && part.endsWith("»") ? { text: part.slice(1, -1), mark: true } : { text: part, mark: false },
  );
}
export type Value =
  | { kind: "summary" | "knowledge" | "decision"; text: string }
  | { kind: "todo"; title: string; status: string; position: number }
  | { kind: "handoff"; summary: string; done: string[]; next: string[]; files: string[]; pinned: boolean };
export interface Revision {
  id: string;
  kind: Kind;
  revision: string;
  origin: string;
  author: string;
  at: string;
  value: Value | null;
}
export interface Conflict {
  item: string;
  tips: Revision[];
  base: Revision | null;
}
export interface Peer {
  replica: string;
  revoked: number;
}
export interface Pending {
  item: string;
  revision: string;
}
interface Snapshot {
  counts: Partial<Record<Kind, number>>;
  blocked?: string[];
  summary?: string;
}
export interface Preview {
  local: Snapshot;
  hub?: Snapshot;
}
export interface Invitation {
  brain: string;
  invitation: string;
  expires: number;
}
export interface Pairing {
  categories: Kind[];
  hubId?: string;
  brain?: string;
  invitation?: string;
  pullOnly?: boolean;
}

function runtimeApi(id: string) {
  return "/control/v1/instances/" + encodeURIComponent(id) + "/runtime/api";
}
function runtime(id: string) {
  return runtimeApi(id) + "/projects";
}
export interface FolderListing {
  path: string;
  parent: string | null;
  projectId: string | null;
  roots: string[];
  entries: { name: string; path: string; projectId: string | null }[];
  truncated: boolean;
}
/** Browse folders on another instance; an empty path is its home. */
export const listFoldersOn = (instance: string, path = "", hidden = false) =>
  request<FolderListing>(runtimeApi(instance) + "/folders?" + new URLSearchParams({ path, ...(hidden ? { hidden: "1" } : {}) }));
export const listProjects = (instance: string) => request<{ projects: Project[] }>(runtime(instance));
/** Add a project on another instance. With `create`, the runtime makes the folder `name` inside `root`. */
export const createProjectOn = async (instance: string, { root, name, create }: { root: string; name: string; create: boolean }) =>
  (await postJson<{ project: Project }>(runtime(instance), { root, name, ...(create ? { create } : {}) })).project;

// Bind each request to the instance shown when the panel was opened.
export function brainApi(instance: string, project: string) {
  const url = runtime(instance) + "/" + encodeURIComponent(project) + "/brain/";
  const items = async <T>(path: string) => (await request<{ items: T[] }>(url + path)).items;
  return {
    status: () => request<Status>(url + "status"),
    review: () => request<{ notes: string[]; activity: { path: string }[] }>(url + "review"),
    memories: (q: string) => items<Memory>("memory?q=" + encodeURIComponent(q)),
    history: (kind: Kind, id: string, archive?: string) =>
      request<{ events: Revision[] }>(
        url + "history?" + new URLSearchParams({ kind, id, ...(archive ? { archive } : {}) }),
      ),
    archives: () => items<{ brain: string; total: number }>("archives"),
    memory: (entry: { id?: string; revision?: string; kind: Memory["kind"]; title?: string; status?: MemoryStatus; text: string | null }) =>
      postJson(url + "memory", entry),
    peers: () => items<Peer>("peers"),
    pending: () => items<Pending>("pending"),
    conflicts: () => items<Conflict>("conflicts"),
    preview: (input: Pairing) => postJson<Preview>(url + "preview", input),
    pair: (input: Pairing) => postJson<Status>(url + (input.hubId ? "join" : "hub"), { ...input, confirm: true }),
    invite: () => postJson<Invitation>(url + "invite", {}),
    retry: () => postJson(url + "retry", {}),
    recover: () => postJson(url + "recover", { confirm: true }),
    disconnect: () => postJson(url + "disconnect", { keepPending: true }),
    revoke: (replica: string) => postJson(url + "revoke", { replica }),
    resolve: (conflict: Conflict, value: Value | null) =>
      postJson(url + "resolve", {
        id: conflict.tips[0].id,
        kind: conflict.tips[0].kind,
        parents: conflict.tips.map((t) => t.revision),
        value,
      }),
  };
}
export type BrainApi = ReturnType<typeof brainApi>;
