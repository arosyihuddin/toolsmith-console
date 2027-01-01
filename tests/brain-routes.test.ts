import { expect, test } from "bun:test";
import { pairingBody, projectsRouteAllowed } from "../server/projects-routes";

const base = "/api/projects/" + crypto.randomUUID() + "/brain/";
test("Brain proxy exposes only project operations on the intended methods", () => {
  for (const name of ["status", "review", "pending", "peers", "history", "conflicts", "archives"]) {
    expect(projectsRouteAllowed(base + name, "GET")).toBe(true);
    expect(projectsRouteAllowed(base + name, "POST")).toBe(false);
  }
  for (const name of ["preview", "invite", "join", "hub", "retry", "disconnect", "recover", "resolve", "revoke"]) {
    expect(projectsRouteAllowed(base + name, "POST")).toBe(true);
    expect(projectsRouteAllowed(base + name, "GET")).toBe(false);
  }
  for (const method of ["POST", "GET"]) expect(projectsRouteAllowed(base + "memory", method)).toBe(true);
  for (const path of [base + "exchange", base + "status/extra", base + "../join", "/brain/v1/exchange"]) {
    expect(projectsRouteAllowed(path, "POST")).toBe(false);
  }
});

test("pairing resolves an owned hub and never forwards browser-supplied endpoints", async () => {
  const lookup = async (id: string) => (id === "registered" ? "https://hub.example/" : undefined);
  function pair(body: object) {
    const req = new Request("https://console.example", { method: "POST", body: JSON.stringify(body) });
    return pairingBody(req, base + "join", lookup);
  }
  expect(await pair({ hubId: "other" })).toBeNull();
  expect(await pair({ hubId: "registered", endpoint: "https://other.example" })).toBeNull();
  const allCategories = ["summary", "handoff", "todo", "decision", "knowledge"];
  expect(JSON.parse((await pair({ hubId: "registered", categories: allCategories, pullOnly: true, extra: true }))!)).toEqual({
    endpoint: "https://hub.example",
    categories: allCategories,
    pullOnly: true,
  });
});

test("Worker forwards preview only between two instances owned by the session", async () => {
  const worker = (await import("../cloudflare/worker")).default;
  const env = {
    DB: {
      prepare(sql: string) {
        return {
          bind(...args: string[]) {
            return {
              async first() {
                if (sql.includes("auth_sessions")) return { id: "owner" };
                if (args[1] !== "owner" || !["hub", "client"].includes(args[0])) return null;
                return { base_url: "https://" + args[0] + ".example.com", credential: "fixture" };
              },
            };
          },
        };
      },
    },
  } as unknown as Parameters<typeof worker.fetch>[1];
  const original = globalThis.fetch;
  let sends = 0;
  try {
    globalThis.fetch = Object.assign(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        sends++;
        expect(String(input)).toBe("https://client.example.com" + base + "preview");
        expect(JSON.parse(String(init?.body)).endpoint).toBe("https://hub.example.com");
        return Response.json({ ok: true });
      },
      { preconnect: original.preconnect },
    ) as typeof fetch;
    const preview = (hubId: string) =>
      worker.fetch(
        new Request("https://console.example.com/control/v1/instances/client/runtime" + base + "preview", {
          method: "POST",
          headers: { cookie: "toolsmith_console_session=test", "content-type": "application/json" },
          body: JSON.stringify({ hubId, categories: ["decision"] }),
        }),
        env,
      );
    expect((await preview("foreign")).status).toBe(400);
    expect((await preview("hub")).status).toBe(200);
    expect(sends).toBe(1);
  } finally {
    globalThis.fetch = original;
  }
});
