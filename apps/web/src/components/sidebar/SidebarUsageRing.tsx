import type {
  ProviderInstanceId,
  ServerProvider,
  UsageLimitSourceSnapshots,
} from "@t3tools/contracts";
import { usageLimitDisplayPercent } from "@t3tools/shared/usageLimits";
import { useGT } from "gt-react";
import { use } from "react";
import { createPortal } from "react-dom";

import { useNowMinute } from "../../hooks/useNowMinute";
import { useClientSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarMenuButton, useSidebarMobile } from "../ui/sidebar";
import { SidebarUsageTargetContext } from "./sidebarUsage";
import {
  sidebarLimitWindow,
  resolveThreadDetailsLimits,
  threadLimitBalance,
} from "../chat/ThreadDetailsUsage.logic";

export function SidebarUsageRing(props: {
  readonly instanceId: ProviderInstanceId;
  readonly model: string | null;
  readonly providers: readonly ServerProvider[];
  readonly sources: UsageLimitSourceSnapshots;
  readonly expanded: boolean;
  readonly onToggle: () => void;
}) {
  const gt = useGT();
  const target = use(SidebarUsageTargetContext);
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const now = Date.parse(`${useNowMinute()}:00Z`);
  const { instanceId, model, providers, sources } = props;
  const provider = providers.find((entry) => entry.instanceId === instanceId);
  if (!target || !provider) return null;
  const limits = resolveThreadDetailsLimits(instanceId, model, providers, sources, now);
  const window = sidebarLimitWindow(limits, provider.driver, model, now);
  if (!window) return null;

  const { left } = threadLimitBalance(window);
  const percent = usageLimitDisplayPercent(left, showUsed);
  const label =
    window.kind === "weekly" &&
    (window.id === "secondary" ||
      window.id === "seven_day" ||
      window.label.toLowerCase() === "weekly")
      ? gt`Weekly limit`
      : window.label;
  const summary = showUsed
    ? gt`${{ label }} · ${{ percent }}% used`
    : gt`${{ label }} · ${{ percent }}% remaining`;

  return createPortal(
    <SharedTooltipTrigger
      label={summary}
      render={
        <SidebarMenuButton
          type="button"
          size="icon"
          aria-label={summary}
          aria-expanded={props.expanded}
          isActive={props.expanded}
          onClick={() => {
            if (isMobile) setOpenMobile(false);
            props.onToggle();
          }}
        />
      }
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className={cn("size-5", left <= 10 && "text-error-foreground!")}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <circle cx="12" cy="12" r="10" opacity=".2" />
        <circle
          cx="12"
          cy="12"
          r="10"
          transform="rotate(-90 12 12)"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={100 - percent}
          strokeLinecap={percent === 0 ? "butt" : "round"}
          className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-300"
        />
        <rect
          x="9"
          y="9"
          width="6"
          height="6"
          rx="1"
          transform="rotate(45 12 12)"
          fill="currentColor"
          stroke="none"
          opacity=".6"
        />
      </svg>
    </SharedTooltipTrigger>,
    target,
  );
}
