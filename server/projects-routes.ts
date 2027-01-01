/** Shared project context and skill hub routes in the runtime proxy (Bun server and Worker). */
const ID = "[0-9a-f-]{36}";
const NAME = "[a-z0-9][a-z0-9._-]{0,63}";
const rules: [RegExp, string[]][] = [
  [/^\/api\/projects$/, ["GET", "POST"]],
  // Folder picker for new projects (Go runtime).
  [/^\/api\/folders$/, ["GET"]],
  [new RegExp(`^/api/projects/${ID}$`), ["GET", "PATCH", "DELETE"]],
  [new RegExp(`^/api/projects/${ID}/agents-md$`), ["POST"]],
  [new RegExp(`^/api/projects/${ID}/activity$`), ["GET"]],
  [new RegExp(`^/api/projects/${ID}/notes$`), ["POST"]],
  [new RegExp(`^/api/projects/${ID}/notes/${ID}$`), ["PATCH", "DELETE"]],
  [new RegExp(`^/api/projects/${ID}/todos$`), ["POST"]],
  [new RegExp(`^/api/projects/${ID}/todos/${ID}$`), ["PATCH", "DELETE"]],
  [new RegExp(`^/api/projects/${ID}/skills$`), ["GET"]],
  [new RegExp(`^/api/projects/${ID}/skills/${NAME}$`), ["PUT"]],
  // Project Brain: memory and sync between runtimes (Toolsmith MCP 0.10+)
  [new RegExp(`^/api/projects/${ID}/brain/(status|review|archives|history|pending|peers|conflicts)$`), ["GET"]],
  [new RegExp(`^/api/projects/${ID}/brain/memory$`), ["GET", "POST"]],
  [new RegExp(`^/api/projects/${ID}/brain/(preview|hub|join|invite|retry|recover|disconnect|revoke|resolve)$`), ["POST"]],
  // Skill hub
  [/^\/api\/skills$/, ["GET", "POST"]],
  [/^\/api\/skills\/discover$/, ["GET"]],
  [/^\/api\/skills\/import$/, ["POST"]],
  [/^\/api\/skills\/upload$/, ["POST"]],
  [new RegExp(`^/api/skills/${NAME}$`), ["GET", "PATCH", "DELETE"]],
  [new RegExp(`^/api/skills/${NAME}/file$`), ["GET"]],
  // MCP client connection history.
  [/^\/api\/mcp\/connections$/, ["GET"]],
];

export function projectsRouteAllowed(path: string, method: string): boolean {
  return rules.some(([pattern, methods]) => pattern.test(path) && methods.includes(method));
}

/** Loopback, Tailscale and private LAN/ULA addresses, where the runtime also accepts plain HTTP for a hub. */
function privateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "::1" || /^f[cd][0-9a-f]{2}:/.test(host)) return true;
  const parts = host.split(".");
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)) return false;
  const [a, b] = parts.map(Number) as [number, number];
  return a === 127 || a === 10 || (a === 100 && b >= 64 && b <= 127) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

// Only the owner's registry can supply a replication endpoint.
export async function pairingBody(req: Request, path: string, lookup: (id: string) => Promise<string | undefined>) {
  const data = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!data || typeof data !== "object" || "endpoint" in data) return null;
  const { hubId, categories, brain, invitation, confirm, pullOnly } = data;
  if (!hubId && path.endsWith("/preview")) return JSON.stringify({ categories });
  if (typeof hubId !== "string") return null;
  const base = await lookup(hubId);
  if (!base) return null;
  const url = new URL(base);
  if (url.pathname !== "/" || url.username || url.password || url.search || url.hash) return null;
  if (url.protocol !== "https:" && !(url.protocol === "http:" && privateHost(url.hostname))) return null;
  return JSON.stringify({ endpoint: url.origin, categories, brain, invitation, confirm, pullOnly });
}
