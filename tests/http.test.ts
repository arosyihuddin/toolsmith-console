import { expect, test } from "bun:test";
import { request } from "../src/lib/api/http";

test("request rejects a successful SPA HTML fallback instead of treating it as an empty JSON object", async () => {
  const original = globalThis.fetch;
  let requested = "";
  try {
    globalThis.fetch = Object.assign(async (input: RequestInfo | URL) => {
      requested = String(input);
      return new Response("<!doctype html><div id=app></div>", {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }, { preconnect: original.preconnect }) as typeof fetch;

    let message = "";
    try {
      await request("/api/server/overview");
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(requested).toBe("/api/server/overview");
    expect(message).toContain("Expected JSON");
    expect(message).toContain("text/html");
  } finally {
    globalThis.fetch = original;
  }
});

test("request still returns valid JSON responses", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = Object.assign(async () => Response.json({ services: [{ id: "systemd:system:sshd.service" }] }), {
      preconnect: original.preconnect,
    }) as typeof fetch;
    const result = await request<{ services: { id: string }[] }>("/api/server/overview");
    expect(result.services[0]?.id).toBe("systemd:system:sshd.service");
  } finally {
    globalThis.fetch = original;
  }
});

test("request preserves successful empty 204 responses", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = Object.assign(async () => new Response(null, { status: 204 }), {
      preconnect: original.preconnect,
    }) as typeof fetch;
    const result = await request<unknown>("/api/test");
    expect(result).toEqual({});
  } finally {
    globalThis.fetch = original;
  }
});
