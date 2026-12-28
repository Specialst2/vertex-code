import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts";
import { DEFAULT_RESOLVED_KEYBINDINGS } from "@t3tools/shared/keybindings";
import { useState } from "react";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { render } from "../../../test/render";
import { __setClientSettingsForTests, getClientSettings } from "../../hooks/useSettings";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { ComposerEffortColumn } from "./ComposerModelEffort";
import { ProviderModelPicker } from "./ProviderModelPicker";

const catalog = [
  { driver: "codex", displayName: "Codex", slug: "gpt", name: "GPT" },
  { driver: "claudeAgent", displayName: "Claude Code", slug: "sonnet", name: "Claude Sonnet" },
  { driver: "antigravity", displayName: "Antigravity", slug: "gemini", name: "Gemini Pro" },
  { driver: "opencode", displayName: "Local models", slug: "local/qwen", name: "Qwen Coder" },
];

const entries = deriveProviderInstanceEntries(
  catalog.map(({ driver, displayName }) => ({
    instanceId: ProviderInstanceId.make(driver),
    driver: ProviderDriverKind.make(driver),
    displayName,
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-01-01T00:00:00.000Z",
    models: [],
    slashCommands: [],
    skills: [],
  })),
);

const models = new Map(
  catalog.map(({ driver, slug, name }) => [
    ProviderInstanceId.make(driver),
    driver === "codex"
      ? [
          { slug, name },
          { slug: "mini", name: "Mini" },
        ]
      : [{ slug, name }],
  ]),
);

function Picker({ locked = false, docked = false }: { locked?: boolean; docked?: boolean }) {
  const [selection, select] = useState({
    instanceId: ProviderInstanceId.make("codex"),
    model: "gpt",
  });
  return (
    <>
      <output aria-label="Selection">
        {selection.instanceId}/{selection.model}
      </output>
      <ProviderModelPicker
        environmentId={null}
        activeInstanceId={selection.instanceId}
        model={selection.model}
        lockedProvider={locked ? ProviderDriverKind.make("codex") : null}
        instanceEntries={entries}
        keybindings={DEFAULT_RESOLVED_KEYBINDINGS}
        modelOptionsByInstance={models}
        effortColumn={docked ? <ComposerEffortColumn traits={null} /> : undefined}
        triggerAriaLabel="Choose model"
        onInstanceModelChange={(instanceId, model) => select({ instanceId, model })}
      />
    </>
  );
}

const button = (name: string) => page.getByRole("button", { name, exact: true });
const search = () => page.getByPlaceholder("Search models...");

it("switches directly between providers and keeps the exact model identifier", async () => {
  await using screen = await render(<Picker />);
  for (const { driver, name, slug } of [...catalog.slice(1), catalog[0]!]) {
    await button("Choose model").click();
    await expect.element(button("All models")).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("option", { name: new RegExp(name) }).click();
    await expect
      .element(screen.getByRole("status", { name: "Selection" }))
      .toHaveTextContent(`${driver}/${slug}`);
    await expect.element(search()).not.toBeInTheDocument();
  }
});

it("puts favorites first and gives each provider a place before the remaining models", async () => {
  const settings = getClientSettings();
  __setClientSettingsForTests({
    ...settings,
    favorites: [{ provider: ProviderInstanceId.make("opencode"), model: "local/qwen" }],
  });
  try {
    await using _screen = await render(<Picker />);
    await button("Choose model").click();
    const options = page.getByRole("option");
    await expect.element(options.nth(0)).toHaveAccessibleName(/Qwen Coder.*Local models/);
    await expect.element(options.nth(3)).toHaveAccessibleName(/Gemini Pro.*Antigravity/);
    await expect.element(options.nth(4)).toHaveAccessibleName(/Mini.*Codex/);
    await button("Favorites").click();
    await expect.element(options.nth(0)).toHaveAccessibleName(/Qwen Coder.*Local models/);
    await expect.element(options.nth(1)).not.toBeInTheDocument();
    await button("All models").click();
    await expect.element(options.nth(4)).toHaveAccessibleName(/Mini.*Codex/);
  } finally {
    __setClientSettingsForTests(settings);
  }
});

it.each([390, 648])("fits the composer picker and effort controls at %ipx", async (width) => {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(width, 680);
  await using _viewport = {
    [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
  };
  await using screen = await render(<Picker docked />);
  await button("Choose model").click();
  const effort = page.getByText("Effort", { exact: true });
  await expect.element(effort).toBeVisible();
  const popup = page.getByRole("dialog", { name: "Choose model" });
  await page.getByRole("option", { name: /Qwen Coder/ }).click();
  await expect
    .element(screen.getByRole("status", { name: "Selection" }))
    .toHaveTextContent("opencode/local/qwen");
  await expect.element(effort).toBeVisible();
  await expect
    .poll(() => {
      const bounds = popup.element().getBoundingClientRect();
      const label = popup
        .getByText("Qwen Coder", { exact: true })
        .last()
        .element()
        .getBoundingClientRect();
      return (
        bounds.left >= 0 &&
        bounds.right <= window.innerWidth &&
        label.right <= bounds.right &&
        label.bottom <= bounds.bottom
      );
    })
    .toBe(true);
});

it("searches globally and lets a provider button clear the query and restore keyboard selection", async () => {
  await using screen = await render(<Picker />);
  await button("Choose model").click();
  await button("Claude Code").click();
  await expect.element(page.getByRole("option", { name: /Gemini/ })).not.toBeInTheDocument();
  await search().fill("Qwen");
  await expect.element(page.getByRole("option", { name: /Qwen/ })).toBeVisible();
  await button("Antigravity").click();
  await expect.element(search()).toHaveValue("");
  await expect.element(search()).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await expect
    .element(screen.getByRole("status", { name: "Selection" }))
    .toHaveTextContent("antigravity/gemini");
});

it("cycles through All models, Favorites and providers with the picker shortcuts", async () => {
  await using _screen = await render(<Picker />);
  await button("Choose model").click();
  await expect.element(search()).toHaveFocus();
  const mod = navigator.platform.startsWith("Mac") ? "Meta" : "Control";
  const cycle = (key: "ArrowUp" | "ArrowDown") =>
    userEvent.keyboard(`{${mod}>}{Shift>}{${key}}{/Shift}{/${mod}}`);
  await cycle("ArrowDown");
  await expect.element(button("Favorites")).toHaveAttribute("aria-pressed", "true");
  await cycle("ArrowDown");
  await expect.element(button("Codex")).toHaveAttribute("aria-pressed", "true");
  await cycle("ArrowUp");
  await cycle("ArrowUp");
  await expect.element(button("All models")).toHaveAttribute("aria-pressed", "true");
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(button("All models")).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(search()).toHaveFocus();
});

it("keeps another provider out of a locked thread even during search", async () => {
  await using _screen = await render(<Picker locked />);
  await button("Choose model").click();
  await expect.element(button("Codex")).toHaveAttribute("aria-pressed", "true");
  await expect.element(page.getByRole("button", { name: /Claude Code/ })).toBeDisabled();
  await search().fill("Qwen");
  await expect.element(page.getByText("No models found")).toBeVisible();
  await expect.element(page.getByRole("option", { name: /Qwen/ })).not.toBeInTheDocument();
});
