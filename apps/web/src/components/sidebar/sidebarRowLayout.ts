import {
  isDefaultSidebarRowLayout as isDefaultLayout,
  resolveSidebarRowLayout as resolveLayout,
  storedSidebarRowLayout as storedLayout,
  type SidebarRowLayout,
  type SidebarRowToken,
  type StoredSidebarRowLayout,
} from "@t3tools/client-runtime/thread-row-layout";
import { SIDEBAR_ROW_LINES } from "@t3tools/shared/sidebarRowLayout";
import { vertex } from "@t3tools/shared/vertexProduct";

export * from "@t3tools/client-runtime/thread-row-layout";

const defaults =
  vertex.stage === "Labs"
    ? {
        top: ["title", "time"],
        middle: [],
        bottom: [
          "projectIcon",
          "projectName",
          "environment:compact",
          "spacer",
          "terminals",
          "subagents",
          "pullRequest",
          "issues",
          "agents",
        ],
        hidden: ["branch:wide"],
      }
    : undefined;

export const resolveSidebarRowLayout = (stored: StoredSidebarRowLayout) =>
  resolveLayout(
    stored,
    SIDEBAR_ROW_LINES.some((line) => stored[line]?.length) ? undefined : defaults,
  );
export const DEFAULT_SIDEBAR_ROW_LAYOUT = resolveSidebarRowLayout({});
export const isDefaultSidebarRowLayout = (layout: SidebarRowLayout) =>
  isDefaultLayout(layout, defaults);
export const storedSidebarRowLayout = (layout: SidebarRowLayout) => storedLayout(layout, defaults);

const SHARED_TEXT_CLASS_NAME = "min-w-0 max-w-max basis-0 grow-[100]";

/**
 * Text items split a crowded line evenly and give back what they don't need, so a short branch
 * keeps its full width beside a long project name. Spacers get only what the text leaves over.
 */
export function sidebarRowItemFlexClassName(token: SidebarRowToken, titleStretches: boolean) {
  switch (token.id) {
    case "spacer":
      return "min-w-0 flex-1";
    case "title":
      // A crowded line still leaves the title a few characters.
      return titleStretches
        ? "min-w-12 basis-0 grow-[100]"
        : "min-w-12 max-w-max basis-0 grow-[100]";
    case "projectName":
      return SHARED_TEXT_CLASS_NAME;
    case "branch":
    case "environment":
      return token.form === "compact" ? "shrink-0" : SHARED_TEXT_CLASS_NAME;
    default:
      return "shrink-0";
  }
}
