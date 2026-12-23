import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  type ServerProviderUsageLimits,
  type UsageLimitSourceSnapshot,
  UsageLimitSourceId,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  composerLimitWindow,
  poolSources,
  resolveThreadDetailsLimits,
  threadLimitBalance,
} from "./ThreadDetailsUsage.logic";

const now = Date.parse("2026-10-30T12:00:00.000Z");
const checkedAt = "2026-10-30T11:59:00.000Z";
const claude = ProviderDriverKind.make("claudeAgent");
const codex = ProviderDriverKind.make("codex");
const instanceId = ProviderInstanceId.make("claudeAgent");

function limitsAt(usedPercent: number): ServerProviderUsageLimits {
  return {
    checkedAt,
    windows: [
      {
        id: "five_hour",
        kind: "session",
        label: "Session",
        usedPercent,
        windowDurationMins: 300,
        resetsAt: "2026-10-30T13:17:00.000Z",
      },
    ],
  };
}

const unsupported: ServerProviderUsageLimits = {
  checkedAt,
  windows: [],
  unavailable: { reason: "unsupported" },
};

function claudeInstance(usageLimits: ServerProviderUsageLimits): ServerProvider {
  return {
    instanceId,
    driver: claude,
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: {
      status: "authenticated",
      type: "customEndpoint",
      label: "Custom API endpoint",
      endpoint: "http://127.0.0.1:8317",
    },
    checkedAt,
    models: [],
    slashCommands: [],
    skills: [],
    usageLimits,
  };
}

interface HubAccountInput {
  readonly id: string;
  readonly driver?: ProviderDriverKind;
  readonly models?: readonly string[];
  readonly limits: ServerProviderUsageLimits;
}

function hub(
  label: string,
  accounts: readonly HubAccountInput[],
  origin = "http://127.0.0.1:8317",
): UsageLimitSourceSnapshot {
  return {
    id: UsageLimitSourceId.make(label),
    kind: "cliproxy",
    label,
    origin,
    checkedAt,
    accounts: accounts.map((account) => ({
      id: account.id,
      driver: account.driver ?? claude,
      ...(account.models ? { models: account.models } : {}),
      usageLimits: account.limits,
    })),
  };
}

function shown(
  own: ServerProviderUsageLimits,
  sources: readonly UsageLimitSourceSnapshot[],
  model: string | null,
) {
  const resolved = resolveThreadDetailsLimits(
    instanceId,
    model,
    [claudeInstance(own)],
    sources,
    now,
  );
  if (resolved?.kind !== "pool") return resolved;
  return {
    kind: resolved.kind,
    rows: resolved.windows.map((window) => ({
      label: window.label,
      left: window.remainingPercent,
      accounts: window.members.length,
      from: poolSources(window),
    })),
  };
}

describe("composerLimitWindow", () => {
  const week = { id: "seven_day", label: "Weekly", kind: "weekly", usedPercent: 76 } as const;
  const session = limitsAt(12).windows[0]!;
  const select = (limits: ServerProviderUsageLimits) =>
    composerLimitWindow({ kind: "instance", limits }, claude, "claude-opus-4-6", now);

  it("prefers a general week and keeps an exhausted allowance visible", () => {
    const scoped = { ...week, id: "seven_day_opus", usedPercent: 9 };
    const selected = select({ checkedAt, windows: [session, scoped, week] });
    expect(selected).toBe(week);
    expect(threadLimitBalance(selected!).left).toBe(24);
    expect(threadLimitBalance(select(limitsAt(100))!).left).toBe(0);
  });

  it("falls back to a current session without showing unrelated or stale quotas", () => {
    expect(
      select({
        checkedAt,
        windows: [
          { ...week, id: "seven_day_sonnet" },
          { ...week, modelIds: ["other"] },
          { ...week, resetsAt: checkedAt },
          session,
        ],
      }),
    ).toBe(session);
    expect(select({ ...unsupported, windows: [week] })).toBeNull();
    expect(select({ checkedAt, windows: [] })).toBeNull();
    expect(composerLimitWindow(null, codex, null, now)).toBeNull();
  });

  it("does not use a different login's weekly quota", () => {
    const other = {
      ...claudeInstance({ checkedAt, windows: [week] }),
      instanceId: ProviderInstanceId.make("other"),
    };
    const own = resolveThreadDetailsLimits(
      instanceId,
      null,
      [other, claudeInstance(limitsAt(12))],
      [],
      now,
    );
    expect(composerLimitWindow(own, claude, null, now)?.id).toBe("five_hour");
  });
});

describe("resolveThreadDetailsLimits", () => {
  it("pools only the accounts the hub routes the model to, even of another driver", () => {
    const sources = [
      hub("Hub", [
        { id: "a.json", models: ["claude-opus-5-5"], limits: limitsAt(10) },
        { id: "c.json", driver: codex, models: ["gpt-5.6-sol"], limits: limitsAt(30) },
      ]),
    ];
    expect(shown(unsupported, sources, "gpt-5.6-sol[1m]")).toEqual({
      kind: "pool",
      rows: [{ label: "Session", left: 70, accounts: 1, from: { hubs: ["Hub"], signedIn: false } }],
    });
  });
});
