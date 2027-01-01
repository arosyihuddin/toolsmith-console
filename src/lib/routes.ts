import {
  Activity,
  Download,
  Boxes,
  Cable,
  Code2,
  Gauge,
  Logs as LogsIcon,
  Folder,
  Keyboard,
  FolderGit2,
  KeyRound,
  LayoutDashboard,
  MonitorSmartphone,
  Network,
  Plug,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Star,
  Terminal as TerminalIcon,
  Wrench,
  CalendarClock,
  HardDrive,
  ShieldHalf,
  type LucideIcon,
} from '@lucide/svelte';

export type RouteId =
  | 'overview' | 'install' | 'tools' | 'upstream' | 'approvals' | 'credentials' | 'remote-desktop' | 'projects' | 'skills' | 'shortcuts'
  | 'terminal' | 'logs' | 'tunnels' | 'processes'
  | 'server-services' | 'server-logs' | 'server-resources' | 'server-ports' | 'server-schedule' | 'server-disk' | 'server-security'
  | 'workspace-favorites' | 'workspace-files' | 'workspace-editor';

export interface RouteDef {
  id: RouteId;
  path: string;
  title: string;
  icon: LucideIcon;
}

/** Single source of truth for URLs, titles and navigation icons. */
export const routes: Record<RouteId, RouteDef> = {
  overview: { id: 'overview', path: '/overview', title: 'Overview', icon: LayoutDashboard },
  install: { id: 'install', path: '/install', title: 'Install', icon: Download },
  tools: { id: 'tools', path: '/tools', title: 'Tools', icon: Wrench },
  upstream: { id: 'upstream', path: '/upstream', title: 'Upstream MCP', icon: Plug },
  approvals: { id: 'approvals', path: '/approvals', title: 'Approvals', icon: ShieldCheck },
  credentials: { id: 'credentials', path: '/credentials', title: 'Akun browser', icon: KeyRound },
  projects: { id: 'projects', path: '/projects', title: 'Proyek', icon: FolderGit2 },
  skills: { id: 'skills', path: '/skills', title: 'Skill', icon: Sparkles },
  shortcuts: { id: 'shortcuts', path: '/shortcuts', title: 'Shortcut', icon: Keyboard },
  'remote-desktop': { id: 'remote-desktop', path: '/remote-desktop', title: 'Remote Desktop', icon: MonitorSmartphone },
  terminal: { id: 'terminal', path: '/terminal', title: 'Terminal', icon: TerminalIcon },
  logs: { id: 'logs', path: '/logs', title: 'Logs', icon: ScrollText },
  tunnels: { id: 'tunnels', path: '/tunnels', title: 'Tunnels', icon: Network },
  processes: { id: 'processes', path: '/processes', title: 'Processes', icon: Activity },
  'server-services': { id: 'server-services', path: '/server/services', title: 'Services', icon: Boxes },
  'server-logs': { id: 'server-logs', path: '/server/logs', title: 'Log server', icon: LogsIcon },
  'server-resources': { id: 'server-resources', path: '/server/resources', title: 'Resources', icon: Gauge },
  'server-ports': { id: 'server-ports', path: '/server/ports', title: 'Port', icon: Cable },
  'server-schedule': { id: 'server-schedule', path: '/server/schedule', title: 'Jadwal', icon: CalendarClock },
  'server-disk': { id: 'server-disk', path: '/server/disk', title: 'Disk', icon: HardDrive },
  'server-security': { id: 'server-security', path: '/server/security', title: 'Keamanan', icon: ShieldHalf },
  'workspace-favorites': { id: 'workspace-favorites', path: '/workspace/favorites', title: 'Favorites', icon: Star },
  'workspace-files': { id: 'workspace-files', path: '/workspace/files', title: 'Files', icon: Folder },
  'workspace-editor': { id: 'workspace-editor', path: '/workspace/editor', title: 'Editor', icon: Code2 },
};

export const mainNav: RouteId[] = ['overview', 'install', 'projects', 'skills', 'shortcuts', 'tools', 'upstream', 'approvals', 'credentials', 'remote-desktop', 'terminal', 'processes', 'logs', 'tunnels'];
export const workspaceNav: RouteId[] = ['workspace-favorites', 'workspace-files', 'workspace-editor'];
/** Server pages; in Full mode they form their own sidebar group. */
export const serverPages: RouteId[] = ['server-services', 'server-logs', 'server-resources', 'server-disk', 'server-ports', 'server-schedule', 'server-security'];
/** Server Mode navigation: managing the machine, no agent features. */
export const serverNav: RouteId[] = [...serverPages, 'terminal', 'processes', 'tunnels'];
export const isServerRoute = (id: RouteId) => id.startsWith('server-');

/** Full mode shows every page; Server mode only the server ones and the workspace. */
export function routeInMode(id: RouteId, mode: 'full' | 'server'): boolean {
  if (mode === 'full' || isWorkspaceRoute(id)) return true;
  return serverNav.includes(id);
}

const byPath = new Map<string, RouteId>(Object.values(routes).map((route) => [route.path, route.id]));
byPath.set('/workspace', 'workspace-files');

export function resolveRoute(pathname: string): RouteId {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return byPath.get(normalized) ?? 'overview';
}

export const isWorkspaceRoute = (id: RouteId) => id.startsWith('workspace-');
