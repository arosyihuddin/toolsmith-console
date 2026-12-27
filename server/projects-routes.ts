/** Shared project context and skill hub routes in the runtime proxy (Bun server and Worker). */
const ID = "[0-9a-f-]{36}";
const NAME = "[a-z0-9][a-z0-9._-]{0,63}";
const rules: [RegExp, string[]][] = [
  [/^\/api\/projects$/, ["GET", "POST"]],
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
  [new RegExp(`^/api/projects/${ID}/brain/(status|memory|history|conflicts|peers|pending|archives|review)$`), ["GET"]],
  [new RegExp(`^/api/projects/${ID}/brain/(memory|preview|hub|join|invite|retry|recover|disconnect|revoke|resolve)$`), ["POST"]],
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
