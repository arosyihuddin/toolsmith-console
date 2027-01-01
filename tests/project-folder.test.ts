import { expect, test } from "bun:test";
import { planProjectFolder } from "../src/lib/utils/workspace";

const listing = (path: string, entries: { name: string; path: string; projectId: string | null }[] = [], projectId: string | null = null) =>
  ({ path, entries, projectId });

test("a missing project folder is created inside the browsed one", () => {
  expect(planProjectFolder(listing("/home/u"), "app")).toEqual({ path: "/home/u/app", root: "/home/u", name: "app", create: true, exists: false, projectId: null });
  expect(planProjectFolder(listing("C:\\Users\\u"), "app").path).toBe("C:\\Users\\u\\app");
});

test("existing and registered folders are recognised", () => {
  expect(planProjectFolder(listing("/srv", [{ name: "app", path: "/srv/app", projectId: "p1" }]), "app")).toMatchObject({ exists: true, projectId: "p1" });
  expect(planProjectFolder(listing("/srv/app", [], "p2"), "app")).toMatchObject({ root: "/srv/app", create: false, exists: true, projectId: "p2" });
});

test("unsafe names stay one folder", () => {
  expect(planProjectFolder(listing("/srv"), "a/b").name).toBe("a-b");
  expect(planProjectFolder(listing("/srv"), "..").name).toBe("project");
});
