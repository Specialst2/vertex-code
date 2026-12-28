import { Toolbar } from "@base-ui/react/toolbar";
import type { ProviderInstanceId } from "@t3tools/contracts";
import { memo, type ReactNode } from "react";
import { msg, useMessages } from "gt-react";
import { LayoutGridIcon, PlusIcon, StarIcon } from "lucide-react";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import type { ModelPickerScope } from "./modelPickerKeys";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { cn } from "~/lib/utils";
import type { MessageResolver } from "../../i18n/messages";
import {
  isProviderInstancePickerReady,
  shouldShowInstanceBadge,
  type ProviderInstanceEntry,
} from "../../providerInstances";

function describeUnavailableInstance(
  entry: ProviderInstanceEntry,
  resolve: MessageResolver,
): string {
  const label = entry.displayName;
  // An unavailable instance (a driver this build lacks or the policy leaves out) says why instead.
  if ((!entry.enabled && entry.isAvailable) || entry.status === "disabled") {
    return resolve(msg`${{ label }}: Disabled in settings.`);
  }
  if (entry.status === "ready" && entry.isAvailable) {
    return label;
  }
  const message = entry.snapshot.message?.trim();
  if (message) {
    return resolve(
      entry.status === "error"
        ? msg`${{ label }}: Unavailable. ${{ message }}`
        : entry.status === "warning"
          ? msg`${{ label }}: Limited. ${{ message }}`
          : msg`${{ label }}: Not ready. ${{ message }}`,
    );
  }
  return resolve(
    entry.status === "error"
      ? msg`${{ label }}: Unavailable.`
      : entry.status === "warning"
        ? msg`${{ label }}: Limited.`
        : msg`${{ label }}: Not ready.`,
  );
}

function SidebarButton(props: {
  label: string;
  children: ReactNode;
  onClick: () => void;
  selected?: boolean;
  disabled?: boolean;
  tooltip?: string;
  provider?: string;
  accentColor?: string | undefined;
}) {
  const tooltip = props.tooltip ?? props.label;
  const button = (
    <Toolbar.Button
      type="button"
      className={cn(
        "relative flex h-9 w-full items-center justify-center gap-1.5 rounded-md text-left text-xs transition-colors sm:justify-start sm:pr-2 sm:pl-1.5",
        "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        "aria-pressed:bg-primary/10 aria-pressed:font-medium aria-pressed:text-foreground",
        props.selected === undefined && "text-muted-foreground hover:text-foreground",
        props.disabled ? "pointer-events-none opacity-50" : "cursor-pointer hover:bg-foreground/8",
      )}
      data-provider-accent-color={props.accentColor}
      onClick={props.disabled ? undefined : props.onClick}
      disabled={props.disabled}
      focusableWhenDisabled={!props.disabled}
      aria-pressed={props.selected}
      aria-label={tooltip}
    >
      <span className="flex size-6 shrink-0 items-center justify-center">{props.children}</span>
      <span className="hidden truncate sm:block" dir="auto">
        {props.label}
      </span>
      {props.selected && (
        <span
          data-model-picker-selected-indicator="true"
          aria-hidden
          className="absolute right-0 h-5 w-0.75 rounded-full bg-primary forced-colors:bg-[Highlight]"
        />
      )}
    </Toolbar.Button>
  );
  const trigger = props.disabled ? (
    <span className="block cursor-not-allowed">{button}</span>
  ) : (
    button
  );

  return (
    <div className="w-full shrink-0" data-model-picker-provider={props.provider}>
      <Tooltip>
        <TooltipTrigger render={trigger} />
        <TooltipPopup side="left" sideOffset={8}>
          {tooltip}
        </TooltipPopup>
      </Tooltip>
    </div>
  );
}

export const ModelPickerSidebar = memo(function ModelPickerSidebar(props: {
  scope: ModelPickerScope;
  onSelectScope: (scope: ModelPickerScope) => void;
  onFocusSearch: () => void;
  instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  /** Resolved over the picker's full instance list, so the rail matches the rows and trigger. */
  badgeTextByInstanceId: ReadonlyMap<ProviderInstanceId, string>;
  showAll: boolean;
  disabledInstanceIds?: ReadonlySet<ProviderInstanceId>;
  selectableUnavailableInstanceIds?: ReadonlySet<ProviderInstanceId>;
  getDisabledInstanceTooltip?: (entry: ProviderInstanceEntry) => string;
  /** Pins an Add provider action under the scrolling provider list. */
  onAddProvider?: () => void;
}) {
  const m = useMessages();

  return (
    <Toolbar.Root
      className="flex w-11 shrink-0 flex-col overflow-hidden bg-muted/30 sm:w-35"
      data-model-picker-sidebar="true"
      aria-label={m(msg("Providers"))}
      orientation="vertical"
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key === "ArrowRight") {
          event.preventDefault();
          props.onFocusSearch();
        }
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {props.showAll && (
          <SidebarButton
            provider="all"
            label={m(msg("All models"))}
            selected={props.scope.kind === "all"}
            onClick={() => props.onSelectScope({ kind: "all" })}
          >
            <LayoutGridIcon className="size-4.5" aria-hidden />
          </SidebarButton>
        )}
        <SidebarButton
          provider="favorites"
          label={m(msg("Favorites"))}
          selected={props.scope.kind === "favorites"}
          onClick={() => props.onSelectScope({ kind: "favorites" })}
        >
          <StarIcon className="size-4.5 fill-current" aria-hidden />
        </SidebarButton>
        {props.instanceEntries.length > 0 && (
          <div className="mx-1 my-0.5 border-b border-border/70" aria-hidden />
        )}
        {props.instanceEntries.map((entry) => {
          const { instanceId } = entry;
          const unavailable = !isProviderInstancePickerReady(entry);
          const locked = props.disabledInstanceIds?.has(instanceId) ?? false;
          const disabled =
            locked || (unavailable && !props.selectableUnavailableInstanceIds?.has(instanceId));
          const tooltip = unavailable
            ? describeUnavailableInstance(entry, m)
            : locked
              ? (props.getDisabledInstanceTooltip?.(entry) ?? entry.displayName)
              : entry.displayName;

          return (
            <SidebarButton
              key={instanceId}
              provider={instanceId}
              label={entry.displayName}
              accentColor={entry.accentColor}
              tooltip={tooltip}
              disabled={disabled}
              selected={props.scope.kind === "provider" && props.scope.instanceId === instanceId}
              onClick={() => props.onSelectScope({ kind: "provider", instanceId })}
            >
              <ProviderInstanceIcon
                driverKind={entry.driverKind}
                displayName={entry.displayName}
                accentColor={entry.accentColor}
                acpRegistryAgentId={entry.acpRegistryAgentId}
                acpRegistryIconUrl={entry.acpRegistryIconUrl}
                showBadge={shouldShowInstanceBadge(entry, props.instanceEntries)}
                badgeText={props.badgeTextByInstanceId.get(instanceId)}
                className="size-6"
                iconClassName="size-5"
              />
            </SidebarButton>
          );
        })}
      </div>
      {props.onAddProvider && (
        <div className="shrink-0 border-t border-border/70 p-1">
          <SidebarButton label={m(msg("Add provider"))} onClick={props.onAddProvider}>
            <PlusIcon className="size-4.5" aria-hidden />
          </SidebarButton>
        </div>
      )}
    </Toolbar.Root>
  );
});
