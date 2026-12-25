import { expect, it } from "vite-plus/test";
import { vertex } from "@t3tools/shared/vertexProduct";
import { sidebarRowLayoutProblem } from "@t3tools/shared/sidebarRowLayout";
import {
  DEFAULT_SIDEBAR_ROW_LAYOUT,
  isDefaultSidebarRowLayout,
  resolveSidebarRowLayout,
  storedSidebarRowLayout,
} from "./sidebarRowLayout";

it("restores the channel's default row after a reset", () => {
  const saved = storedSidebarRowLayout(DEFAULT_SIDEBAR_ROW_LAYOUT);
  expect(saved).toEqual({});
  const layout = resolveSidebarRowLayout(saved);
  expect(isDefaultSidebarRowLayout(layout)).toBe(true);
  expect(layout.top.map((item) => item.id)).toEqual(
    vertex.stage === "Labs" ? ["title", "time"] : ["projectIcon", "projectName", "spacer", "time"],
  );
  expect(layout.middle.map((item) => item.id)).toEqual(vertex.stage === "Labs" ? [] : ["title"]);
});

it("keeps missing fields in their original positions for older custom rows", () => {
  const layout = resolveSidebarRowLayout({ top: ["title", "time"], bottom: ["branch"] });
  expect(layout.top.map((token) => token.id)).toContain("projectName");
  expect(layout.bottom.map((token) => token.id)).not.toContain("projectName");
});

it("preserves a custom layout through save and reload", () => {
  const layout = resolveSidebarRowLayout({
    top: ["projectIcon", "title:wrap", "time"],
    bottom: ["branch:compact", "environment:wide"],
    hidden: ["projectName", "agents", "terminals", "subagents", "issues", "pullRequest"],
  });
  const saved = storedSidebarRowLayout(layout);
  expect(sidebarRowLayoutProblem(saved)).toBeNull();
  expect(saved.top).toEqual(["projectIcon", "title:wrap", "time"]);
  expect(saved.bottom).toEqual(["branch:compact", "environment:wide"]);
  expect(resolveSidebarRowLayout(saved)).toEqual(layout);
});
