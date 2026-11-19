import type {
  CreditBalanceEntry,
  SpendPolicy,
} from "@schematichq/schematic-react";

import { overdraftDebt } from "./creditUsage";
import {
  featureName,
  formatCredits,
  formatDateTime,
  usableDate,
} from "./format";

export type BalanceBadgeTone = "ok" | "warning" | "blocked";

/** The window a cap counts over, as the badge words it. */
export type BalanceBadgePeriod = "hourly" | "daily" | "weekly" | "monthly";

export interface BalanceBadgeCap {
  id: string;
  scope: "company" | "user";
  period: BalanceBadgePeriod;
  limit: string;
  consumed: string;
  /** Spent over limit, 0 to 1. */
  fraction: number;
  resetsAt: Date | null;
}

/** Usage past zero on a credit billed in arrears. */
export interface BalanceBadgeOverage {
  /**
   * Extra credits used, formatted, and the credit's name for that amount;
   * `null` at zero before any extra is used.
   */
  extra: { amount: string; units: string } | null;
  /** The overage limit, formatted; `null` when there is none. */
  limit: string | null;
  reached: boolean;
}

export interface BalanceBadgeView {
  creditId: string;
  name: string;
  /** What is left, formatted, and the credit's name for that amount. */
  remaining: { amount: string; units: string };
  total: string;
  tone: BalanceBadgeTone;
  /** Whether the balance, its overage, or a cap set `tone`, `percent` and `resetsAt`. */
  constraint:
    | { kind: "balance" }
    | { kind: "overage" }
    | { kind: "cap"; cap: BalanceBadgeCap };
  /** Used, 0 to 100, of whichever constraint is tightest. */
  percent: number;
  /** When the tightest constraint resets; `null` when it never does. */
  resetsAt: Date | null;
  /** When the balance itself resets, for the tooltip. */
  balanceResetsAt: Date | null;
  /** Window caps on the credit, tightest first. */
  caps: BalanceBadgeCap[];
  /** The smallest per-use cap; `null` when there is none. */
  perUse: { amount: string; units: string } | null;
  /** Set once a credit billed in arrears is used past zero. */
  overage: BalanceBadgeOverage | null;
  source: CreditBalanceEntry;
}

export interface DeriveBalanceBadgeOptions {
  locale: string;
  /** The credit to show; the company's only credit when absent. */
  creditId?: string;
  /** The company's spend policies, from `useCreditSpendPolicies`. */
  policies?: readonly SpendPolicy[];
  /** The viewer's user id. Without it only the company's own caps count. */
  userId?: string;
  /** Percent used that turns the badge amber. Default 80. */
  warnAt?: number;
}

export const BALANCE_BADGE_WARN_AT = 80;

/** `undefined` when there is nothing to show. */
export function pickBadgeCredit(
  balances: CreditBalanceEntry[],
  creditId?: string,
): CreditBalanceEntry | undefined {
  if (creditId !== undefined) {
    return balances.find((balance) => balance.creditId === creditId);
  }
  const held = balances.filter(isHeld);
  return held.length === 1 ? held[0] : undefined;
}

/** A credit the plan draws on but the company holds no grant of is not held. */
export function isHeld(balance: CreditBalanceEntry): boolean {
  return balance.grants.length > 0 || balance.total > 0;
}

interface Constraint {
  view: BalanceBadgeView["constraint"];
  /** Used, 0 to 1, for comparing constraints and filling the meter. */
  fraction: number;
  blocked: boolean;
  resetsAt: Date | null;
}

export function deriveBalanceBadge(
  balances: CreditBalanceEntry[],
  options: DeriveBalanceBadgeOptions,
): BalanceBadgeView | null {
  const balance = pickBadgeCredit(balances, options.creditId);
  if (balance === undefined || !isHeld(balance)) {
    return null;
  }
  const { locale } = options;
  const warnAt = Math.min(
    100,
    Math.max(0, options.warnAt ?? BALANCE_BADGE_WARN_AT),
  );
  const debt = overdraftDebt(balance);
  const remaining = Math.max(
    0,
    Math.min(balance.remaining, balance.remaining + debt),
  );
  const balanceResetsAt = usableDate(balance.resetsAt) ?? null;
  const overage = overageOf(balance, remaining, debt, locale);
  const base: Constraint =
    overage === null
      ? {
          view: { kind: "balance" },
          fraction: balanceFraction(balance.total, remaining),
          blocked: remaining <= 0,
          resetsAt: balanceResetsAt,
        }
      : {
          view: { kind: "overage" },
          fraction: overageFraction(balance, debt),
          blocked: overage.reached,
          // Paused overage resumes when the invoice is paid or the limit
          // raised, not on a date.
          resetsAt: overage.reached ? null : balanceResetsAt,
        };

  const policies = (options.policies ?? []).filter(
    (policy) =>
      policy.billingCreditId === balance.creditId &&
      bindsViewer(policy, options.userId),
  );
  const caps = policies
    .flatMap((policy) => {
      const cap = windowCap(policy, locale);
      return cap === null ? [] : [cap];
    })
    .sort(
      (a, b) => b.fraction - a.fraction || laterFirst(a.resetsAt, b.resetsAt),
    );
  const perUseLimits = policies.flatMap((policy) =>
    policy.maxPerDraw != null && policy.maxPerDraw > 0
      ? [policy.maxPerDraw]
      : [],
  );

  const constraints: Constraint[] = [
    base,
    ...caps.map((cap) => ({
      view: { kind: "cap" as const, cap },
      fraction: cap.fraction,
      blocked: cap.fraction >= 1,
      resetsAt: cap.resetsAt,
    })),
  ];
  const winner = pickConstraint(base, constraints, warnAt);

  return {
    creditId: balance.creditId,
    name: balance.creditName,
    remaining: {
      amount: formatCredits(remaining, locale),
      units: featureName(unitOf(balance), remaining, locale),
    },
    total: formatCredits(balance.total, locale),
    tone: winner.blocked
      ? "blocked"
      : winner.view.kind === "overage" || winner.fraction * 100 >= warnAt
        ? "warning"
        : "ok",
    constraint: winner.view,
    percent: Math.round(
      (winner.view.kind === "overage" && overage?.limit === null
        ? 1
        : winner.fraction) * 100,
    ),
    resetsAt: winner.resetsAt,
    balanceResetsAt,
    caps,
    perUse: perUseOf(balance, perUseLimits, locale),
    overage,
    source: balance,
  };
}

/**
 * A blocked constraint wins, the one that unlocks last first, since the
 * pill's unlock time must hold. Otherwise a cap wins once it is tighter
 * than the balance and at `warnAt`.
 */
function pickConstraint(
  base: Constraint,
  constraints: Constraint[],
  warnAt: number,
): Constraint {
  const blocked = constraints
    .filter((constraint) => constraint.blocked)
    .sort((a, b) => laterFirst(a.resetsAt, b.resetsAt));
  if (blocked.length > 0) {
    return blocked[0];
  }
  const tightest = constraints
    .filter((constraint) => constraint !== base)
    .sort((a, b) => b.fraction - a.fraction)[0];
  return tightest !== undefined &&
    tightest.fraction > base.fraction &&
    tightest.fraction * 100 >= warnAt
    ? tightest
    : base;
}

/** `null` never resets, so it counts as later than every date. */
function laterFirst(a: Date | null, b: Date | null): number {
  if (a === null || b === null) {
    return a === b ? 0 : a === null ? -1 : 1;
  }
  return b.getTime() - a.getTime();
}

function balanceFraction(total: number, remaining: number): number {
  if (total > 0) {
    return clamp((total - remaining) / total);
  }
  return remaining > 0 ? 0 : 1;
}

function overageOf(
  balance: CreditBalanceEntry,
  remaining: number,
  debt: number,
  locale: string,
): BalanceBadgeOverage | null {
  const overdraft = balance.overdraft;
  if (overdraft?.postpaidEnabled !== true || remaining > 0) {
    return null;
  }
  const limit = overdraft.overdraftLimit ?? null;
  return {
    extra:
      debt > 0
        ? {
            amount: formatCredits(debt, locale),
            units: featureName(unitOf(balance), debt, locale),
          }
        : null,
    limit: limit === null ? null : formatCredits(limit, locale),
    reached: limit !== null && debt >= limit,
  };
}

function overageFraction(balance: CreditBalanceEntry, debt: number): number {
  const limit = balance.overdraft?.overdraftLimit ?? null;
  if (limit === null) {
    return 0;
  }
  return limit > 0 ? clamp(debt / limit) : 1;
}

export function creditUnits(
  balance: CreditBalanceEntry,
  count: number,
  locale: string,
): string {
  return featureName(unitOf(balance), count, locale);
}

function perUseOf(
  balance: CreditBalanceEntry,
  limits: number[],
  locale: string,
): BalanceBadgeView["perUse"] {
  if (limits.length === 0) {
    return null;
  }
  const limit = Math.min(...limits);
  return {
    amount: formatCredits(limit, locale),
    units: creditUnits(balance, limit, locale),
  };
}

function unitOf(balance: CreditBalanceEntry) {
  return {
    name: balance.creditName,
    singularName: balance.creditSingularName,
    pluralName: balance.creditPluralName,
  };
}

const PERIODS: Record<string, BalanceBadgePeriod> = {
  hour: "hourly",
  day: "daily",
  week: "weekly",
  month: "monthly",
  // A company's billing period reads as monthly, as UsageControls shows it.
  billing_period: "monthly",
};

function bindsViewer(policy: SpendPolicy, userId: string | undefined): boolean {
  switch (policy.scopeType) {
    case "company":
      return true;
    case "user":
      return userId !== undefined && policy.userId === userId;
    default:
      return false;
  }
}

function windowCap(
  policy: SpendPolicy,
  locale: string,
): BalanceBadgeCap | null {
  const limit = policy.windowAmount;
  const period =
    policy.windowUnit == null ? undefined : PERIODS[policy.windowUnit];
  if (limit == null || limit <= 0 || period === undefined) {
    return null;
  }
  const consumed = policy.consumed ?? 0;
  return {
    id: policy.id,
    scope: policy.scopeType === "user" ? "user" : "company",
    period,
    limit: formatCredits(limit, locale),
    consumed: formatCredits(consumed, locale),
    fraction: clamp(consumed / limit),
    resetsAt: usableDate(policy.resetsAt) ?? null,
  };
}

function clamp(fraction: number): number {
  return Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
}

const DAY = 24 * 60 * 60 * 1000;

export function isWithinDay(at: Date, now: Date): boolean {
  return at.getTime() - now.getTime() < DAY;
}

export function formatResetExact(at: Date, now: Date, locale: string): string {
  return formatDateTime(at, locale, {
    timeOnly: isWithinDay(at, now),
    timeZoneName: true,
  });
}
