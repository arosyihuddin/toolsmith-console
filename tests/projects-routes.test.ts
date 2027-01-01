import { expect, test } from "bun:test";
import { projectsRouteAllowed } from "../server/projects-routes";

const id = "11111111-1111-4111-8111-111111111111";

test("runtime proxy permits browsing folders but not writing to them", () => {
  expect(projectsRouteAllowed("/api/folders", "GET")).toBe(true);
  expect(projectsRouteAllowed("/api/folders", "POST")).toBe(false);
});

test("runtime proxy permits the Console project detail request", () => {
  expect(projectsRouteAllowed(`/api/projects/${id}`, "GET")).toBe(true);
  expect(projectsRouteAllowed(`/api/projects/${id}`, "PATCH")).toBe(true);
  expect(projectsRouteAllowed(`/api/projects/${id}`, "DELETE")).toBe(true);
  expect(projectsRouteAllowed(`/api/projects/${id}/activity`, "GET")).toBe(true);
  expect(projectsRouteAllowed(`/api/projects/${id}`, "POST")).toBe(false);
});
