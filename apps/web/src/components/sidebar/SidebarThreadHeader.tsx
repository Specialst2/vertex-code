import { useGT } from "gt-react";
import { useNavigate } from "@tanstack/react-router";
import { vertex } from "@t3tools/shared/vertexProduct";
import {
  FolderPlusIcon,
  PlugIcon,
  SearchIcon,
  SquarePenIcon,
  SquareTerminalIcon,
  WorkflowIcon,
  XIcon,
} from "lucide-react";
import {
  type ComponentProps,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { SidebarInput, SidebarMenuButton, useSidebarMobile } from "../ui/sidebar";
import { useHasMcpGatewayEnvironment } from "../settings/useAvailableSettingsSearchItems";
import { useWorkflowEnvironmentIds } from "../workflows/useWorkflowEnvironmentIds";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { textDirection } from "~/textDirection";

export interface SidebarThreadHeaderProps {
  hasProjects: boolean;
  projectScope: ReactNode;
  onOpenAddProject: () => void;
  onOpenCommandPalette: () => void;
  commandPaletteShortcutLabel: string | null | undefined;
  onNewThread: (event: ReactMouseEvent) => void;
  newThreadDisabled: boolean;
  newThreadShortcutLabel: string | null | undefined;
  newThreadInProjectShortcutLabel: string | null | undefined;
  showNewThreadInProjectHint: boolean;
  searchInputRef: RefObject<HTMLInputElement | null>;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  onSearchFocus: () => void;
  onSearchKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  isSearching: boolean;
  searchResultCount: number;
  activeSearchResultIndex: number;
  onClearSearch: () => void;
}

export function SidebarThreadHeader({
  hasProjects,
  projectScope,
  onOpenAddProject,
  onOpenCommandPalette,
  commandPaletteShortcutLabel,
  onNewThread,
  newThreadDisabled,
  newThreadShortcutLabel,
  newThreadInProjectShortcutLabel,
  showNewThreadInProjectHint,
  searchInputRef,
  searchQuery,
  onSearchQueryChange,
  onSearchFocus,
  onSearchKeyDown,
  isSearching,
  searchResultCount,
  activeSearchResultIndex,
  onClearSearch,
}: SidebarThreadHeaderProps) {
  const gt = useGT();
  const labs = vertex.stage === "Labs";
  const resultsVisible = searchResultCount > 0;
  // Shrinking results can remove the active option; never leave aria-activedescendant pointing at it.
  const activeResultExists =
    activeSearchResultIndex >= 0 && activeSearchResultIndex < searchResultCount;
  const newThreadLabel = newThreadShortcutLabel
    ? gt`New thread (${{ shortcut: newThreadShortcutLabel }})`
    : gt`New thread`;

  const newThreadTooltip = showNewThreadInProjectHint ? (
    <span className="flex flex-col gap-0.5">
      <span>{newThreadLabel}</span>
      <span className="text-muted-foreground">
        {newThreadInProjectShortcutLabel
          ? gt`New thread in current project: Shift+click (${{ shortcut: newThreadInProjectShortcutLabel }})`
          : gt`New thread in current project: Shift+click`}
      </span>
    </span>
  ) : (
    newThreadLabel
  );
  const search = (
    <div
      className={cn(
        "flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-within:bg-sidebar-row-hover focus-within:text-sidebar-foreground focus-within:ring-1 focus-within:ring-inset focus-within:ring-ring/70",
        labs && "relative flex-none py-0 ps-0 pointer-coarse:h-10",
      )}
    >
      <SearchIcon
        className={cn(
          "size-4 shrink-0 text-(--sidebar-icon-color)",
          labs && "pointer-events-none absolute start-(--sidebar-row-content-inset)",
        )}
      />
      <SidebarInput
        ref={searchInputRef}
        nativeInput
        type="search"
        dir={textDirection(searchQuery) ?? "auto"}
        value={searchQuery}
        onChange={(event) => onSearchQueryChange(event.currentTarget.value)}
        onFocus={onSearchFocus}
        onKeyDown={onSearchKeyDown}
        placeholder={gt({ context: "search field placeholder" })`Search`}
        aria-label={gt`Search threads`}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={resultsVisible}
        aria-controls={resultsVisible ? "sidebar-thread-search-results" : undefined}
        aria-activedescendant={
          activeResultExists ? `sidebar-thread-search-result-${activeSearchResultIndex}` : undefined
        }
        variant={labs ? "navigation" : "default"}
        className="min-w-0 flex-1"
      />
      {isSearching ? (
        <Button
          type="button"
          size="icon-micro"
          variant="ghost-muted"
          className="shrink-0"
          aria-label={gt`Clear thread search`}
          onClick={() => {
            onClearSearch();
            searchInputRef.current?.focus();
          }}
        >
          <XIcon className="size-3" />
        </Button>
      ) : null}
    </div>
  );

  if (labs) {
    const shortcutClass =
      "ms-auto shrink-0 font-sans text-xs text-sidebar-muted-foreground pointer-coarse:hidden";
    return (
      <div className="isolate flex flex-col gap-0.5">
        <SharedTooltipTrigger
          render={
            <SidebarMenuButton
              type="button"
              variant="navigation"
              disabled={newThreadDisabled}
              onClick={onNewThread}
              aria-label={gt`New thread`}
            />
          }
          label={newThreadTooltip}
          side="right"
        >
          <SquarePenIcon />
          <span className="truncate">{gt`New thread`}</span>
          {newThreadShortcutLabel && (
            <kbd aria-hidden className={shortcutClass}>
              {newThreadShortcutLabel}
            </kbd>
          )}
        </SharedTooltipTrigger>
        {search}
        <SidebarMenuButton type="button" variant="navigation" onClick={onOpenCommandPalette}>
          <SquareTerminalIcon />
          <span className="truncate">{gt`Command palette`}</span>
          {commandPaletteShortcutLabel && (
            <kbd aria-hidden className={shortcutClass}>
              {commandPaletteShortcutLabel}
            </kbd>
          )}
        </SidebarMenuButton>
        <SidebarExtensionLinks />
        {hasProjects ? (
          <div className="mt-3 flex items-center gap-1 ps-(--sidebar-row-content-inset) pointer-coarse:gap-3">
            <h2 className="me-auto truncate text-xs font-medium text-sidebar-muted-foreground">{gt`Threads`}</h2>
            {projectScope}
            <SidebarHeaderIconButton label={gt`Add project`} onClick={onOpenAddProject}>
              <FolderPlusIcon />
            </SidebarHeaderIconButton>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="isolate flex items-center gap-1">
      {search}
      <div className="flex shrink-0 items-center">
        {hasProjects ? projectScope : null}
        <SidebarHeaderIconButton
          label={gt`New thread`}
          tooltip={newThreadTooltip}
          disabled={newThreadDisabled}
          onClick={onNewThread}
        >
          <SquarePenIcon />
        </SidebarHeaderIconButton>
      </div>
    </div>
  );
}

function SidebarExtensionLinks() {
  const gt = useGT();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const workflows = useWorkflowEnvironmentIds();
  const showTools = useHasMcpGatewayEnvironment();
  const open = (to: "/settings/tools" | "/workflows") => {
    if (isMobile) setOpenMobile(false);
    void navigate({ to });
  };
  return (
    <>
      {workflows.length > 0 && (
        <SidebarMenuButton type="button" variant="navigation" onClick={() => open("/workflows")}>
          <WorkflowIcon />
          <span>{gt`Workflows`}</span>
        </SidebarMenuButton>
      )}
      {showTools && (
        <SidebarMenuButton
          type="button"
          variant="navigation"
          onClick={() => open("/settings/tools")}
        >
          <PlugIcon />
          <span>{gt`Tools`}</span>
        </SidebarMenuButton>
      )}
    </>
  );
}

export function SidebarHeaderIconButton({
  label,
  tooltip = label,
  className,
  children,
  ...rest
}: {
  label: string;
  tooltip?: ReactNode;
  className?: string | undefined;
  children?: ReactNode;
} & Omit<
  ComponentProps<typeof SidebarMenuButton>,
  "children" | "className" | "tooltip" | "isActive" | "aria-label"
>) {
  return (
    <SharedTooltipTrigger
      render={
        <SidebarMenuButton
          size="icon"
          type="button"
          aria-label={label}
          {...rest}
          className={cn("relative size-7 shrink-0 not-pointer-fine:overflow-visible", className)}
        />
      }
      label={tooltip}
    >
      {children}
      <span
        aria-hidden
        className="absolute left-1/2 top-1/2 -z-10 size-[max(100%,3rem)] -translate-1/2 pointer-fine:hidden"
      />
    </SharedTooltipTrigger>
  );
}
