import "~/index.css";
import { NodeId, PlanId, RunId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { ComposerTaskProgress } from "./ComposerTaskProgress";

it("keeps the current task visible as a long plan advances in a narrow window", async () => {
  await page.viewport(375, 650);
  const view = (active: number) => (
    <div className="dark w-80">
      <ComposerTaskProgress
        hidden={false}
        plan={{
          id: PlanId.make("plan"),
          threadId: ThreadId.make("thread"),
          runId: RunId.make("run"),
          nodeId: NodeId.make("node"),
          kind: "todo_list",
          status: "active",
          steps: Array.from({ length: 9 }, (_, i) => ({
            id: String(i),
            text: i === 0 ? "a".repeat(80) : `Task ${i + 1}`,
            status: i < active ? "completed" : i === active ? "running" : "pending",
          })),
        }}
      />
    </div>
  );
  await using screen = await render(view(0));
  const list = screen.getByRole("list", { name: "Tasks" }).element();
  expect(list.scrollWidth).toBe(list.clientWidth);
  await screen.rerender(view(8));
  expect(list.scrollTop).toBeGreaterThan(0);
  expect(
    list.querySelector('[aria-current="step"]')!.getBoundingClientRect().bottom,
  ).toBeLessThanOrEqual(list.getBoundingClientRect().bottom + 1);
  await screen.rerender(view(9));
  expect(list.querySelector('[aria-current="step"]')).toBeNull();
  expect(screen.getByRole("status").element().textContent).toContain("9/9");
});
