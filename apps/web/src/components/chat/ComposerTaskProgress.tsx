import { useGT, useMessages } from "gt-react";
import { CheckIcon, ChevronDownIcon, CircleDashedIcon, LoaderCircleIcon } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";

import { cn } from "../../lib/utils";
import { taskListProgress, type TaskListPlan } from "../../session-logic";
import { ComposerBanner } from "./ComposerBanner";
import { TASK_STATUS_LABEL } from "./ThreadDetailsTasks";

export function ComposerTaskProgress({
  plan,
  hidden,
}: {
  readonly plan: TaskListPlan;
  readonly hidden: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const listId = useId();
  const listRef = useRef<HTMLOListElement>(null);
  const [expanded, setExpanded] = useState(true);
  const { current, done } = taskListProgress(plan.steps);
  const total = plan.steps.length;
  const currentIndex = current ? plan.steps.indexOf(current) : -1;
  const summary = current?.text ?? gt`All done`;
  const heading = expanded && current ? plan.explanation?.trim() || gt`Task progress` : summary;

  // Keep the active row in view without moving the conversation or following every text edit.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scroll only the checklist after a step change
  useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.children[currentIndex];
    if (hidden || !expanded || !list || !(row instanceof HTMLElement)) return;
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < list.scrollTop || row.offsetHeight > list.clientHeight) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight)
      list.scrollTop = bottom - list.clientHeight;
  }, [expanded, hidden, currentIndex]);

  if (hidden) return null;
  return (
    <ComposerBanner.Surface detached className="mb-2 min-w-0 p-1.5 text-xs/4">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-label={
          expanded
            ? gt`Collapse tasks, ${{ done }} of ${{ total }} completed`
            : gt`Expand tasks, ${{ done }} of ${{ total }} completed`
        }
        onClick={() => setExpanded(!expanded)}
        className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-start outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span
          dir="auto"
          className="line-clamp-2 min-w-0 flex-1 font-medium text-foreground wrap-anywhere"
        >
          {heading}
        </span>
        <span className="shrink-0 text-muted-foreground tabular-nums">
          {done}/{total}
        </span>
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground motion-safe:transition-transform",
            !expanded && "-rotate-90",
          )}
        />
      </button>
      <span className="sr-only" role="status">
        {done}/{total} · {summary}
      </span>
      <ol
        id={listId}
        ref={listRef}
        hidden={!expanded}
        aria-label={gt`Tasks`}
        className="relative max-h-[min(7.5rem,22dvh)] overflow-y-auto overscroll-contain rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {plan.steps.map((step) => (
          <li
            key={step.id}
            aria-current={step.status === "running" ? "step" : undefined}
            className={cn(
              "flex min-w-0 items-start gap-2 px-2 py-1",
              step.status === "running" ? "font-medium text-foreground" : "text-muted-foreground",
            )}
          >
            <span aria-hidden className="flex h-4 w-3.5 shrink-0 items-center justify-center">
              {step.status === "completed" ? (
                <span className="rounded-full bg-muted-foreground p-0.5 text-background">
                  <CheckIcon className="size-2.5" strokeWidth={3} />
                </span>
              ) : step.status === "running" ? (
                <LoaderCircleIcon className="size-3.5 motion-safe:animate-spin" />
              ) : (
                <CircleDashedIcon className="size-3.5 opacity-65" />
              )}
            </span>
            <span className="min-w-0 wrap-anywhere">
              <span className="sr-only">{m(TASK_STATUS_LABEL[step.status])}: </span>
              <bdi>{step.text}</bdi>
            </span>
          </li>
        ))}
      </ol>
    </ComposerBanner.Surface>
  );
}
