import { createContext, type RefCallback } from "react";

// The sidebar owns the destination. The active chat owns the limits and their toggle.
export const SidebarUsageRefContext = createContext<RefCallback<HTMLLIElement> | null>(null);
export const SidebarUsageTargetContext = createContext<HTMLLIElement | null>(null);
