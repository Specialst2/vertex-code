import { useEffect, useState } from "react";
import { BoxIcon, ChevronDownIcon } from "lucide-react";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";

export function StudioStatus() {
  const probe = window.desktopBridge?.getStudioCount;
  const [count, setCount] = useState<number | null>(null);
  // Refresh on return from Studio without polling while the user types.
  useEffect(() => {
    if (!probe) return;
    let stale = false;
    const check = () =>
      void probe()
        .then((n) => {
          if (!stale) setCount(n);
        })
        .catch(() => {
          if (!stale) setCount(-1);
        });
    check();
    window.addEventListener("focus", check);
    return () => {
      stale = true;
      window.removeEventListener("focus", check);
    };
  }, [probe]);
  if (!probe || count === null) return null;
  return (
    <Popover>
      <PopoverTrigger className="mt-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
        <BoxIcon aria-hidden className="size-3.5" />
        Roblox Studio
        {count > 0 && <span className="size-1.5 rounded-full bg-emerald-500" />}
        {count > 0 ? (count === 1 ? "1 place open" : `${count} places open`) : "Setup"}
        <ChevronDownIcon aria-hidden className="size-3" />
      </PopoverTrigger>
      <PopoverPopup className="w-72 p-3 text-left text-sm leading-relaxed">
        {count > 0
          ? "Describe your game in a Codex chat. Confirm the place to share it read only for that turn. Review each edit, screenshot and playtest in chat."
          : "Open a place in Roblox Studio. In Assistant → … → Settings → MCP Servers, enable Studio as MCP server. Return here and start a new Codex chat."}
      </PopoverPopup>
    </Popover>
  );
}
