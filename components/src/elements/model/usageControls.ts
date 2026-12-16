import type {
  Company,
  CreditBalanceEntry,
  SpendPolicy,
  SpendWindowUnit,
} from "@schematichq/schematic-react";

import { featureName, formatCredits, usableDate } from "./format";

/**
 * `deriveUsageControls`: the company's spend policies as rows, ordered and
 * formatted, plus what the add/edit dialog needs to offer only caps the API
 * will accept. Period and status wording is the element's, keyed here.
 */

/** A cap's window. `month` is the calendar month; `billingPeriod` is the plan period, company caps only. */
export type UsagePeriod = "hour" | "day" | "week" | "month" | "billingPeriod";

export type UsageControlStatus = "ok" | "near" | "reached";

/** `null` userId is the whole company. */
export interface UsageScope {
  creditId: string;
  userId: string | null;
}

export interface UsageControlRow {
  id: string;
  creditId: string;
  /** The credit's plural name, for "500 AI credits"; inflected per amount by `unitName`. */
  creditName: string;
  creditNames: UsageCreditNames;
  /** The credit's name inflected for `limit`. */
  unitName: string;
  userId: string | null;
  /** `null` on a company row, and on a user the server could not name. */
  userName: string | null;
  kind: "window" | "perUse";
  /** Set on window rows only. */
  period: UsagePeriod | null;
  limit: number;
  limitText: string;
  /** Window rows only; `null` before the server has counted. */
  consumed: number | null;
  consumedText: string | null;
  /** 0–100, for the meter. */
  percent: number;
  status: UsageControlStatus;
  resetsAt: Date | null;
  policy: SpendPolicy;
}

export interface UsageCreditNames {
  name: string;
  pluralName?: string | null;
  singularName?: string | null;
}

export interface UsageCreditOption {
  id: string;
  /** Plural, for the credit picker and the heading. */
  name: string;
  /** For `featureName`, to inflect the credit per amount. */
  names: UsageCreditNames;
}

export interface UsageControlsView {
  rows: UsageControlRow[];
  /** The one credit every row and option is in; `null` when there are several. */
  credit: UsageCreditOption | null;
  /** The credits Add can cap: those the company holds, narrowed by `credits`. */
  creditOptions: UsageCreditOption[];
}

export interface DeriveUsageControlsOptions {
  /** Credit ids to keep; every credit when absent or empty. */
  credits?: readonly string[];
  locale: string;
}

/** The API's alert threshold for credit usage, as a fraction. */
export const NEAR_LIMIT = 0.8;

const PERIOD_ORDER: Record<UsagePeriod, number> = {
  hour: 0,
  day: 1,
  week: 2,
  month: 3,
  billingPeriod: 4,
};

export function deriveUsageControls(
  policies: readonly SpendPolicy[],
  balances: readonly CreditBalanceEntry[] | undefined,
  { credits, locale }: DeriveUsageControlsOptions,
): UsageControlsView {
  const wanted =
    credits === undefined || credits.length === 0
      ? undefined
      : new Set(credits);
  const keep = (creditId: string) =>
    wanted === undefined || wanted.has(creditId);

  const rows = policies
    .filter((policy) => keep(policy.billingCreditId))
    .map((policy) => policyRow(policy, balances, locale))
    .filter((row): row is UsageControlRow => row !== null)
    .sort(compareRows);

  const creditOptions = (balances ?? [])
    .filter((balance) => keep(balance.creditId))
    .map((balance) => {
      const names = balanceNames(balance);
      return {
        id: balance.creditId,
        name: featureName(names, 2, locale),
        names,
      };
    });

  const named = new Map<string, UsageCreditOption>();
  for (const option of creditOptions) named.set(option.id, option);
  for (const row of rows) named.set(row.creditId, rowCreditOption(row));
  const [only] = named.values();
  return {
    rows,
    credit: named.size === 1 && only !== undefined ? only : null,
    creditOptions,
  };
}

export function rowCreditOption(row: UsageControlRow): UsageCreditOption {
  return { id: row.creditId, name: row.creditName, names: row.creditNames };
}

/**
 * The periods and per-use cap a scope already has, so the dialog disables
 * them: the API keeps one window cap per period and one per-use cap per
 * scope and credit, and answers a second with a 409.
 */
export function takenCaps(
  rows: readonly UsageControlRow[],
  scope: UsageScope,
  exceptId?: string,
): { periods: Set<UsagePeriod>; perUse: boolean } {
  const periods = new Set<UsagePeriod>();
  let perUse = false;
  for (const row of rows) {
    if (
      row.id === exceptId ||
      row.creditId !== scope.creditId ||
      row.userId !== scope.userId
    ) {
      continue;
    }
    if (row.kind === "perUse") {
      perUse = true;
      continue;
    }
    if (row.period !== null) {
      periods.add(row.period);
    }
  }
  return { periods, perUse };
}

export function windowUnitFor(period: UsagePeriod): SpendWindowUnit {
  return period === "billingPeriod" ? "billing_period" : period;
}

/**
 * When a cap created now would first reset. Windows run on UTC: an hour or
 * day from its start, a week from Monday, a month from the 1st. A billing
 * period cap follows the plan period, falling back to the calendar month
 * without a subscription, as the API does.
 */
export function nextReset(
  period: UsagePeriod,
  company: Company | undefined,
  now: Date,
): Date {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  switch (period) {
    case "hour":
      return new Date(Date.UTC(y, m, d, now.getUTCHours() + 1));
    case "day":
      return new Date(Date.UTC(y, m, d + 1));
    case "week": {
      const sinceMonday = (now.getUTCDay() + 6) % 7;
      return new Date(Date.UTC(y, m, d - sinceMonday + 7));
    }
    case "month":
      return new Date(Date.UTC(y, m + 1, 1));
    case "billingPeriod": {
      const periodEnd = usableDate(company?.subscription?.periodEnd);
      if (periodEnd !== undefined && periodEnd > now) {
        return periodEnd;
      }
      return new Date(Date.UTC(y, m + 1, 1));
    }
  }
}

function policyRow(
  policy: SpendPolicy,
  balances: readonly CreditBalanceEntry[] | undefined,
  locale: string,
): UsageControlRow | null {
  const perUse = policy.maxPerDraw != null;
  const limit = perUse ? policy.maxPerDraw : policy.windowAmount;
  if (limit == null) {
    return null;
  }
  const named = creditNames(policy, balances);
  const consumed = perUse ? null : (policy.consumed ?? null);
  const fraction = consumed === null || limit <= 0 ? 0 : consumed / limit;
  return {
    id: policy.id,
    creditId: policy.billingCreditId,
    creditName: featureName(named, 2, locale),
    creditNames: named,
    unitName: featureName(named, limit, locale),
    userId: policy.scopeType === "user" ? (policy.userId ?? null) : null,
    userName: policy.user?.name ?? null,
    kind: perUse ? "perUse" : "window",
    period: perUse ? null : rowPeriod(policy),
    limit,
    limitText: formatCredits(limit, locale),
    consumed,
    consumedText: consumed === null ? null : formatCredits(consumed, locale),
    percent: Math.min(100, Math.max(0, fraction * 100)),
    status:
      consumed === null
        ? "ok"
        : fraction >= 1
          ? "reached"
          : fraction >= NEAR_LIMIT
            ? "near"
            : "ok",
    resetsAt: perUse ? null : (usableDate(policy.resetsAt) ?? null),
    policy,
  };
}

/** The embedded credit, else the balance, else the id: a row is never nameless. */
function creditNames(
  policy: SpendPolicy,
  balances: readonly CreditBalanceEntry[] | undefined,
): UsageCreditNames {
  if (policy.credit != null) {
    return {
      name: policy.credit.name,
      pluralName: policy.credit.pluralName,
      singularName: policy.credit.singularName,
    };
  }
  const balance = balances?.find((b) => b.creditId === policy.billingCreditId);
  return balance === undefined
    ? { name: policy.billingCreditId }
    : balanceNames(balance);
}

function balanceNames(balance: CreditBalanceEntry): UsageCreditNames {
  return {
    name: balance.creditName,
    pluralName: balance.creditPluralName,
    singularName: balance.creditSingularName,
  };
}

function rowPeriod(policy: SpendPolicy): UsagePeriod | null {
  switch (policy.windowUnit) {
    case "hour":
    case "day":
    case "week":
    case "month":
      return policy.windowUnit;
    case "billing_period":
      return "billingPeriod";
    default:
      return null;
  }
}

/** Company first, then users by name; shortest window first, per-use last. */
function compareRows(a: UsageControlRow, b: UsageControlRow): number {
  if ((a.userId === null) !== (b.userId === null)) {
    return a.userId === null ? -1 : 1;
  }
  const byUser = (a.userName ?? a.userId ?? "").localeCompare(
    b.userName ?? b.userId ?? "",
  );
  if (byUser !== 0) {
    return byUser;
  }
  const byId = (a.userId ?? "").localeCompare(b.userId ?? "");
  if (byId !== 0) {
    return byId;
  }
  const byCredit = a.creditName.localeCompare(b.creditName);
  if (byCredit !== 0) {
    return byCredit;
  }
  return rank(a) - rank(b);
}

function rank(row: UsageControlRow): number {
  return row.period === null ? 5 : PERIOD_ORDER[row.period];
}
