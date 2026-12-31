import type {
  BrowserCredential,
  BrowserCredentialInput,
  RemoteDesktopStatus,
  Project,
  ProjectDetail,
  ProjectNote,
  ProjectTodo,
  ProjectTodoStatus,
  Skill,
  SkillDetail, KeyboardShortcut,
  DiscoveredSkill,
  ProjectSkill,
  SkillFileContent,
  Approval,
  EditorSession,
  FavoriteEntry,
  PinEntry,
  Profile,
  RecentEntry,
  WorkspaceState,
  WorkspaceStat,
  ApprovalDecision,
  DashboardSnapshot,
  TerminalInfo,
  Tool,
  ToolCustomRule,
  ToolCallLog,
  UpstreamServer,
  UpstreamServerInput,
  UpstreamTestResult,
  UpstreamTool,
  WorkspaceItem,
} from '$lib/types';
import { postJson, request } from './http';
import { runtimeUrl } from './runtime-url';

export { errorMessage } from './http';

const enc = encodeURIComponent;


type TunnelStatus = 'starting' | 'active' | 'stopping' | 'stopped' | 'error';
export interface TunnelInfo {
  id: string;
  targetUrl: string;
  status: TunnelStatus;
  publicUrl: string | null;
  createdAt: string;
  logs: string[];
  error: string | null;
}
export interface CloudflaredStatus { installed: boolean; path: string | null; version: string | null; available?: boolean; reason?: string; }
interface RuntimeTunnel {
  id: string;
  target: string;
  state: 'starting' | 'running' | 'stopping' | 'stopped' | 'error';
  publicUrl?: string;
  createdAt: string;
  logs: string[];
  error?: string;
}
export function normalizeTunnelInfo(tunnel: RuntimeTunnel): TunnelInfo {
  return {
    id: tunnel.id,
    targetUrl: tunnel.target,
    status: tunnel.state === 'running' ? 'active' : tunnel.state,
    publicUrl: tunnel.publicUrl ?? null,
    createdAt: tunnel.createdAt,
    logs: tunnel.logs ?? [],
    error: tunnel.error ?? null,
  };
}
export const tunnelsApi = {
  list: async () => (await request<{ tunnels: RuntimeTunnel[] }>('/api/tunnels')).tunnels.map(normalizeTunnelInfo),
  status: () => request<CloudflaredStatus>('/api/tunnels/status'),
  eventsUrl: () => runtimeUrl('/api/tunnels/events'),
  start: async (targetUrl: string) => normalizeTunnelInfo((await postJson<{ tunnel: RuntimeTunnel }>('/api/tunnels', { target: targetUrl })).tunnel),
  stop: async (id: string) => normalizeTunnelInfo((await postJson<{ tunnel: RuntimeTunnel }>('/api/tunnels/' + enc(id) + '/stop')).tunnel),
};


export type ManagedProcessStatus = 'running' | 'stopping' | 'stopped' | 'exited' | 'failed';
export interface ManagedProcess {
  id: string; pid: number; source: 'bash' | 'eval' | 'sudo' | 'terminal' | 'tunnel';
  kind: 'command' | 'terminal' | 'service'; label: string; cwd?: string;
  status: ManagedProcessStatus; startedAt: string; endedAt?: string; exitCode?: number;
  memoryRssBytes?: number; cpuPercent?: number; cpuTimeSeconds?: number; processName?: string; stoppable: boolean;
}
export interface CgroupProcess {
  pid: number; ppid: number; name: string; command: string; memoryRssBytes: number; startedAt?: string;
  relation: 'self' | 'attached' | 'detached'; managed: boolean;
}
export interface MemoryGroup {
  unit: string; kind: 'service' | 'scope'; description?: string;
  totalBytes: number; anonBytes: number; fileBytes: number; kernelBytes: number; shmemBytes: number;
  processes: CgroupProcess[];
}
export interface MemoryBreakdown {
  supported: boolean; reason?: string; service?: MemoryGroup; scopes: MemoryGroup[];
  totals?: { runtime: number; attached: number; detached: number; cache: number; other: number; all: number };
}
export const processesApi = {
  list: async () => (await request<{ processes: ManagedProcess[]; scope: string }>('/api/processes')).processes ?? [],
  stop: (id: string) => request<{ stopped: boolean }>('/api/processes/' + enc(id), { method: 'DELETE' }),
  /** Memory systemd charges to the Toolsmith service, split into runtime, children, leftovers and cache. */
  memory: () => request<MemoryBreakdown>('/api/processes/memory'),
  /** Stop a detached leftover by pid, or a whole leftover command scope. */
  stopLeftover: (target: { pid: number } | { scope: string }) => request<{ stopped: boolean; forced: boolean }>('/api/processes/leftovers/stop', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(target) }),
};

export const dashboardApi = {
  snapshot: () => request<DashboardSnapshot>('/api/dashboard'),
};

export const toolsApi = {
  list: async () => (await request<{ tools: Tool[] }>('/api/tools')).tools ?? [],
  setExposed: async (name: string, exposed: boolean) =>
    (await request<{ tool: Tool }>(`/api/tools/${enc(name)}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ exposed }),
    })).tool,
  setPermission: async (name: string, permission: Tool['permission'] | null, customRule?: ToolCustomRule) =>
    (await request<{ tool: Tool }>(`/api/tools/${enc(name)}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ permission, ...(customRule ? { customRule } : {}) }),
    })).tool,
  /** Turn many tools on or off at once (e.g. a whole category). */
  setBulkExposed: async (names: string[], exposed: boolean) =>
    (await request<{ tools: Tool[] }>('/api/tools/bulk', {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ names, exposed }),
    })).tools,
  /** Change many tools at once (e.g. a whole category); null restores their defaults. */
  setBulkPermission: async (names: string[], permission: Exclude<Tool['permission'], 'custom'> | null) =>
    (await request<{ tools: Tool[] }>('/api/tools/bulk', {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ names, permission }),
    })).tools,
  setSectionPermission: async (section: Tool['section'], permission: Tool['permission'], customRule?: ToolCustomRule) =>
    request<{ tools: Tool[]; sectionPermissions: Record<Tool['section'], Tool['permission']>; sectionCustomRules: Record<Tool['section'], ToolCustomRule> }>(`/api/tools/sections/${section}/permission`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ permission, ...(customRule ? { customRule } : {}) }),
    }),
};

export const upstreamApi = {
  list: async () => (await request<{ servers: UpstreamServer[] }>('/api/upstream')).servers ?? [],
  get: async (id: string) =>
    request<{ server: UpstreamServer; tools: UpstreamTool[] }>('/api/upstream/' + enc(id)),
  create: async (input: UpstreamServerInput) =>
    (await postJson<{ server: UpstreamServer }>('/api/upstream', input)).server,
  /** Test connection tanpa menyimpan. `:id` di path diabaikan backend;
   *  form tambah belum punya id, jadi pakai 'test' sebagai placeholder. */
  test: (input: UpstreamServerInput) =>
    postJson<UpstreamTestResult>('/api/upstream/' + enc(input.id ?? 'test') + '/test', input),
  update: async (id: string, patch: Partial<UpstreamServerInput>) =>
    (await request<{ server: UpstreamServer }>('/api/upstream/' + enc(id), {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch),
    })).server,
  remove: (id: string) => request<{ deleted: boolean; id: string }>('/api/upstream/' + enc(id), { method: 'DELETE' }),
  reconnect: async (id: string) =>
    (await postJson<{ server: UpstreamServer }>('/api/upstream/' + enc(id) + '/reconnect')).server,
  setToolExposed: async (serverId: string, toolName: string, exposed: boolean) =>
    (await request<{ tool: UpstreamTool }>(`/api/upstream/${enc(serverId)}/tools/${enc(toolName)}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ exposed }),
    })).tool,
  setToolPermission: async (serverId: string, toolName: string, permission: Tool['permission'] | null, customRule?: ToolCustomRule) =>
    (await request<{ tool: UpstreamTool }>(`/api/upstream/${enc(serverId)}/tools/${enc(toolName)}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ permission, ...(customRule ? { customRule } : {}) }),
    })).tool,
};

export interface RootCommandRule { command: string; args: string[]; enabled: boolean; }
export interface RootCommandConfig { rules: RootCommandRule[]; passwordConfigured: boolean; encryptionConfigured: boolean; }
export const rootCommandsApi = {
  get: () => request<RootCommandConfig>("/api/root-commands"),
  save: (body: { rules: RootCommandRule[]; password?: string; clearPassword?: boolean }) =>
    request<RootCommandConfig>("/api/root-commands", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  savePassword: (body: { password?: string; clearPassword?: boolean }) =>
    request<RootCommandConfig>("/api/root-commands/password", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
};

export const approvalsApi = {
  list: async () => (await request<{ approvals: Approval[] }>('/api/approvals')).approvals ?? [],
  decide: (id: string, decision: ApprovalDecision) => postJson(`/api/approvals/${enc(id)}/${decision}`),
  clear: () => postJson('/api/approvals/clear'),
};

export interface ToolCallLogPage { logs: ToolCallLog[]; total: number; page: number; pageSize: number; pages: number }
export const logsApi = {
  list: async (limit = 200) => (await request<{ logs: ToolCallLog[] }>(`/api/logs?limit=${limit}`)).logs ?? [],
  /** One page of tool calls with the total. Older runtimes without paging return the newest calls only. */
  page: async (input: { page: number; pageSize: number; status?: string; query?: string }): Promise<ToolCallLogPage> => {
    const params = new URLSearchParams({ page: String(input.page), pageSize: String(input.pageSize), limit: String(input.pageSize) });
    if (input.status && input.status !== 'all') params.set('status', input.status);
    if (input.query) params.set('q', input.query);
    const result = await request<Partial<ToolCallLogPage> & { logs?: ToolCallLog[] }>('/api/logs?' + params);
    const logs = result.logs ?? [];
    if (typeof result.total === 'number') return { logs, total: result.total, page: result.page ?? input.page, pageSize: result.pageSize ?? input.pageSize, pages: result.pages ?? 1 };
    return { logs, total: logs.length, page: 1, pageSize: input.pageSize, pages: 1 };
  },
};

export interface McpConnection {
  id: string;
  transport: 'http' | 'stdio' | string;
  clientName: string | null;
  clientVersion: string | null;
  protocolVersion: string | null;
  userAgent: string | null;
  origin: string | null;
  remoteAddress: string | null;
  auth: 'local' | 'oauth' | 'token' | string;
  oauthClientId: string | null;
  oauthClientName: string | null;
  connectedAt: string;
  lastActivityAt: string | null;
  disconnectedAt: string | null;
  closeReason: string | null;
  toolCalls: number;
  active: boolean;
}

export interface McpConnectionPage {
  connections: McpConnection[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
  /** Clients connected right now. */
  active: number;
}

type ConnectionQuery = { page: number; pageSize: number; active?: boolean; query?: string };
export const connectionsApi = {
  /** The route for one page, also usable as a watched topic. */
  path: (input: ConnectionQuery) => {
    const params = new URLSearchParams({ page: String(input.page), pageSize: String(input.pageSize) });
    if (input.active) params.set('active', '1');
    if (input.query) params.set('query', input.query);
    return '/api/mcp/connections?' + params;
  },
  page: (input: ConnectionQuery) => request<McpConnectionPage>(connectionsApi.path(input)),
};

export type TerminalScope = 'general' | 'project';

export const terminalsApi = {
  list: async (scope: TerminalScope, workspaceRoot?: string) => {
    const params = new URLSearchParams({ scope });
    if (workspaceRoot) params.set('workspaceRoot', workspaceRoot);
    return (await request<{ terminals: TerminalInfo[] }>(`/api/terminals?${params.toString()}`)).terminals ?? [];
  },
  create: async (input: { scope: TerminalScope; cwd?: string; title?: string; workspaceRoot?: string }) =>
    (await postJson<{ terminal: TerminalInfo }>('/api/terminals', input)).terminal,
  close: (id: string) => request(`/api/terminals/${enc(id)}`, { method: 'DELETE' }),
  socketUrl: (id: string) => (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + runtimeUrl('/api/terminal/socket?id=' + enc(id)),
};

export interface GitChangeFile { path: string; name: string; status: string; kind: 'modified' | 'added' | 'deleted' | 'untracked'; }
export interface GitFileDiff { path: string; before: string; after: string; }

export const workspaceApi = {
  list: (path: string) => request<{ path: string; items: WorkspaceItem[] }>(`/api/workspace?path=${enc(path)}`),
  gitStatus: (path: string) => request<{ repo: string; files: GitChangeFile[] }>(`/api/workspace/git-status?path=${enc(path)}`),
  gitDiff: (path: string) => request<GitFileDiff>(`/api/workspace/git-diff?path=${enc(path)}`),
  remove: (path: string) => request(`/api/workspace?path=${enc(path)}`, { method: 'DELETE' }),
  readFile: async (path: string) =>
    (await request<{ content?: string }>(`/api/workspace/file?path=${enc(path)}`)).content ?? '',
  writeFile: (path: string, content: string) =>
    request(`/api/workspace/file?path=${enc(path)}`, {
      method: 'PUT',
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: content,
    }),
  previewUrl: (path: string) => runtimeUrl('/api/workspace/preview?path=' + enc(path)),
  create: (path: string, type: 'file' | 'directory') => postJson<{ path: string }>('/api/workspace/create', { path, type }),
  rename: (path: string, newName: string) => postJson<{ path: string; name: string }>('/api/workspace/rename', { path, newName }),
  duplicate: (path: string) => postJson<{ path: string; name: string }>('/api/workspace/duplicate', { path }),
  move: (path: string, destDir: string) => postJson<{ path: string }>('/api/workspace/move', { path, destDir }),
  stat: (path: string) => request<WorkspaceStat>(`/api/workspace/stat?path=${enc(path)}`),
  downloadUrl: (path: string) => runtimeUrl('/api/workspace/download?path=' + enc(path)),
};

export const profileApi = {
  get: () => request<Profile>('/api/profile'),
  update: (input: Partial<Pick<Profile, 'displayName' | 'avatarColor'>>) =>
    request<Profile>('/api/profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),
};

export const accountApi = {
  verifyRecoveryToken: (token: string) =>
    postJson<{ verified: boolean; challenge: string; expiresIn: number }>('/control/v1/auth/recovery/verify', { token }),
  changePasswordWithRecovery: (input: { challenge: string; currentPassword: string; newPassword: string }) =>
    postJson<{ changed: boolean; message: string }>('/control/v1/account/password/recovery', input),
  changePassword: (input: { currentPassword: string; newPassword: string }) => postJson<{ changed: boolean; message: string }>('/control/v1/account/password', input),
  unlinkGoogle: () => request<{ unlinked: boolean }>('/control/v1/account/google', { method: 'DELETE' }),
};

const put = <T>(url: string, body: unknown) =>
  request<T>(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const workspaceStateApi = {
  state: () => request<WorkspaceState>('/api/workspace/state'),
  addPin: (path: string, name: string) => postJson<{ pins: PinEntry[] }>('/api/workspace/pins', { path, name }),
  removePin: (path: string) => request<{ pins: PinEntry[] }>(`/api/workspace/pins?path=${enc(path)}`, { method: 'DELETE' }),
  reorderPins: (paths: string[]) => put<{ pins: PinEntry[] }>('/api/workspace/pins/order', { paths }),
  addFavorite: (path: string, name: string, type: 'file' | 'directory') =>
    postJson<{ favorites: FavoriteEntry[] }>('/api/workspace/favorites', { path, name, type }),
  removeFavorite: (path: string) =>
    request<{ favorites: FavoriteEntry[] }>(`/api/workspace/favorites?path=${enc(path)}`, { method: 'DELETE' }),
  touchRecent: (path: string, name: string) => postJson<{ recents: RecentEntry[] }>('/api/workspace/recents', { path, name }),
  clearRecents: () => request<{ recents: RecentEntry[] }>('/api/workspace/recents', { method: 'DELETE' }),
  setPref: (key: string, value: string) => put<{ prefs: Record<string, string> }>('/api/workspace/prefs', { key, value }),
  getEditorSession: async (root: string) =>
    (await request<{ session: EditorSession | null }>(`/api/workspace/editor-session?root=${enc(root)}`)).session,
  saveEditorSession: (root: string, tabs: string[], activePath: string | null) =>
    put<{ session: EditorSession | null }>('/api/workspace/editor-session', { root, tabs, activePath }),
};

export const credentialsApi = {
  list: () => request<{ credentials: BrowserCredential[]; encryptionConfigured: boolean }>('/api/credentials'),
  create: async (input: BrowserCredentialInput) =>
    (await request<{ credential: BrowserCredential }>('/api/credentials', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input),
    })).credential,
  update: async (id: string, input: BrowserCredentialInput) =>
    (await request<{ credential: BrowserCredential }>('/api/credentials/' + enc(id), {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input),
    })).credential,
  remove: (id: string) => request<{ deleted: boolean }>('/api/credentials/' + enc(id), { method: 'DELETE' }),
};

export const remoteDesktopApi = {
  status: async () => (await request<{ remoteDesktop: RemoteDesktopStatus }>('/api/remote-desktop')).remoteDesktop,
  start: async () => (await request<{ remoteDesktop: RemoteDesktopStatus }>('/api/remote-desktop/start', { method: 'POST' })).remoteDesktop,
  stop: async () => (await request<{ remoteDesktop: RemoteDesktopStatus }>('/api/remote-desktop/stop', { method: 'POST' })).remoteDesktop,
  /** The proxied TailRemote viewer on the console's own origin. */
  viewUrl: () => runtimeUrl('/api/remote-desktop/view/'),
  /**
   * One-time ticket (60 s) that opens the viewer without the API token, for
   * WebViews that cannot add it to the viewer's own requests. Toolsmith MCP 0.9.3+.
   */
  viewTicket: () => request<{ ticket: string; path: string; expiresInSeconds: number }>('/api/remote-desktop/view-ticket', { method: 'POST' }),
};

const jsonInit = (method: string, data: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });

export const projectsApi = {
  list: async () => (await request<{ projects: Project[] }>('/api/projects')).projects,
  create: async (root: string, name?: string, create?: boolean) => (await request<{ project: Project }>('/api/projects', jsonInit('POST', { root, ...(name ? { name } : {}), ...(create ? { create } : {}) }))).project,
  get: (id: string) => request<ProjectDetail>('/api/projects/' + enc(id)),
  update: async (id: string, patch: { name?: string; summary?: string }) => (await request<{ project: Project }>('/api/projects/' + enc(id), jsonInit('PATCH', patch))).project,
  remove: (id: string) => request<void>('/api/projects/' + enc(id), { method: 'DELETE' }),
  saveToAgentsMd: (id: string) => request<{ file: string; created: boolean }>('/api/projects/' + enc(id) + '/agents-md', { method: 'POST' }),
  addNote: async (id: string, note: { summary: string; next?: string[]; done?: string[] }) => (await request<{ note: ProjectNote }>('/api/projects/' + enc(id) + '/notes', jsonInit('POST', note))).note,
  updateNote: async (id: string, noteId: string, patch: { summary?: string; pinned?: boolean }) => (await request<{ note: ProjectNote }>('/api/projects/' + enc(id) + '/notes/' + enc(noteId), jsonInit('PATCH', patch))).note,
  removeNote: (id: string, noteId: string) => request<void>('/api/projects/' + enc(id) + '/notes/' + enc(noteId), { method: 'DELETE' }),
  addTodo: async (id: string, title: string) => (await request<{ todo: ProjectTodo }>('/api/projects/' + enc(id) + '/todos', jsonInit('POST', { title }))).todo,
  updateTodo: async (id: string, todoId: string, patch: { title?: string; status?: ProjectTodoStatus }) => (await request<{ todo: ProjectTodo }>('/api/projects/' + enc(id) + '/todos/' + enc(todoId), jsonInit('PATCH', patch))).todo,
  removeTodo: (id: string, todoId: string) => request<void>('/api/projects/' + enc(id) + '/todos/' + enc(todoId), { method: 'DELETE' }),
};

export const skillsApi = {
  list: async () => (await request<{ skills: Skill[]; root: string }>('/api/skills')),
  get: async (name: string) => (await request<{ skill: SkillDetail }>('/api/skills/' + enc(name))).skill,
  create: async (input: { name: string; description: string; body: string }) => (await request<{ skill: Skill }>('/api/skills', jsonInit('POST', input))).skill,
  update: async (name: string, patch: { content?: string; enabledByDefault?: boolean }) => (await request<{ skill: SkillDetail }>('/api/skills/' + enc(name), jsonInit('PATCH', patch))).skill,
  remove: (name: string) => request<void>('/api/skills/' + enc(name), { method: 'DELETE' }),
  file: async (name: string, path: string) => (await request<{ file: SkillFileContent }>('/api/skills/' + enc(name) + '/file?path=' + enc(path))).file,
  discover: async (roots: string[] = []) => (await request<{ skills: DiscoveredSkill[] }>('/api/skills/discover' + (roots.length ? '?' + roots.map((r) => 'root=' + enc(r)).join('&') : ''))).skills,
  importFolders: async (paths: string[], overwrite = false) => (await request<{ results: { path: string; ok: boolean; skill?: string; error?: string }[] }>('/api/skills/import', jsonInit('POST', { paths, overwrite }))).results,
  upload: async (filename: string, data: string, overwrite = false) => (await request<{ skill: Skill }>('/api/skills/upload', jsonInit('POST', { filename, data, overwrite }))).skill,
  forProject: async (projectId: string) => (await request<{ skills: ProjectSkill[] }>('/api/projects/' + enc(projectId) + '/skills')).skills,
  setForProject: async (projectId: string, name: string, enabled: boolean | null) => (await request<{ skill: ProjectSkill }>('/api/projects/' + enc(projectId) + '/skills/' + enc(name), jsonInit('PUT', { enabled }))).skill,
};
export const shortcutsApi = {
  list: async () => (await request<{ shortcuts: KeyboardShortcut[] }>('/api/shortcuts')).shortcuts,
  create: (input: { name: string; keys: string }) => request<{ shortcut: KeyboardShortcut }>('/api/shortcuts', jsonInit('POST', input)),
  update: (id: string, input: { name: string; keys: string }) => request<{ shortcut: KeyboardShortcut }>('/api/shortcuts/' + enc(id), jsonInit('PATCH', input)),
  remove: (id: string) => request<{ deleted: boolean }>('/api/shortcuts/' + enc(id), { method: 'DELETE' }),
};
export * from './server';
