import type {
  CreditBalanceEntry,
  CreditOverdraft,
  OverageCredit,
} from "@schematichq/schematic-react";

import {
  featureName,
  formatCredits,
  formatCurrency,
  formatDate,
  resolveLocale,
  usableDate,
} from "./format";

/**
 * `deriveOverageLimit`: one credit's overage limit as the card shows it,
 * with credits, money and dates formatted here. The wording is the
 * element's, keyed by `tone`, `source` and the input's `error`.
 */

export type OverageLimitTone = "ok" | "warning" | "blocked";

/** Who set the limit in force, as the card words it. */
export type OverageLimitSource =
  "planDefault" | "plan" | "company" | "provider" | "contract";

/** What a reset lands on once the company's own limit is gone. */
export type OverageLimitResetTarget = "plan" | "provider" | "none";

export type OverageAmount = {
  amount: string;
  /** The credit's name for `amount`: "AI credit" or "AI credits". */
  units: string;
  /** What `amount` costs in the plan's currency; `null` without a rate. */
  money: string | null;
};

export interface OverageLimitView {
  creditId: string;
  name: string;
  /** One extra credit's price, "$0.02"; `null` without a rate. */
  rate: string | null;
  /** The credit's singular name, to follow `rate`. */
  unit: string;
  /** The credit's plural name, beside the input. */
  units: string;
  /** False once the company turned billing in arrears off: usage stops at zero. */
  postpaidEnabled: boolean;
  /** `allowEdit`, and the plan lets the company turn overages off, or they are off. */
  canTogglePostpaid: boolean;
  /** The limit in force, or while off the one that comes back; `null` is no limit. */
  limit: OverageAmount | null;
  limitValue: number | null;
  source: OverageLimitSource;
  /** `allowEdit`, and the plan lets the company set its own limit. */
  editable: boolean;
  /** `editable`, the contract isn't what holds the limit, and the maximum leaves room above what is used. */
  canRaise: boolean;
  /** The plan sets the limit and the company cannot change it. */
  planLocked: boolean;
  used: OverageAmount;
  hasUsage: boolean;
  /** Credits before the limit, never below zero; `null` without a limit. */
  left: string | null;
  /** Used of the limit, 0 to 100; 0 without a limit. */
  percent: number;
  tone: OverageLimitTone;
  /** The plan's own limit, for "Use plan default"; `null` is no limit. */
  planDefault: OverageAmount | null;
  /** The highest limit the company may set; `null` is no maximum. */
  max: OverageAmount | null;
  maxValue: number | null;
  /** `max` is a cap the provider set for this company, not the plan's. */
  maxFromProvider: boolean;
  /** The company has a limit of its own, so reset has somewhere to go. */
  canReset: boolean;
  resetTarget: OverageLimitResetTarget;
  /** "Dec 13", when the balance resets; `null` when it does not. */
  resetsOn: string | null;
}

export interface DeriveOverageLimitOptions {
  locale: string;
  /** Default true. */
  allowEdit?: boolean;
  /** Percent of the limit used that turns the card amber. Default 80. */
  warnAt?: number;
}

export const OVERAGE_LIMIT_WARN_AT = 80;

/** Mirrors the API's bound on an overdraft limit. */
export const OVERAGE_LIMIT_CEILING = 9_999_999_999;

export function deriveOverageLimit(
  { balance, overdraft }: OverageCredit,
  options: DeriveOverageLimitOptions,
): OverageLimitView {
  const { locale } = options;
  const warnAt = options.warnAt ?? OVERAGE_LIMIT_WARN_AT;
  const rate = ratePerCredit(overdraft);
  const credits = (value: number) =>
    overageAmount(value, balance, overdraft, locale);

  const postpaidEnabled = overdraft.postpaidEnabled !== false;
  const limitValue = orNull(
    postpaidEnabled ? overdraft.overdraftLimit : limitWhenOn(overdraft),
  );
  const planDefaultValue = orNull(overdraft.planDefaultLimit);
  const maxValue = orNull(overdraft.maxLimit);
  const adminValue = orNull(overdraft.adminLimit);
  const planMaxValue = orNull(overdraft.planMaxLimit);
  const debt = Math.max(0, overdraft.debt);
  const debtUnits = storedUnits(debt);
  const limitUnits = limitValue === null ? null : storedUnits(limitValue);
  const percent =
    limitUnits === null || limitUnits <= ZERO
      ? 0
      : Math.min(100, Number((debtUnits * HUNDRED) / limitUnits));
  const blocked = limitValue !== null && debt > 0 && debt >= limitValue;
  const allowEdit = options.allowEdit ?? true;
  const editable = allowEdit && postpaidEnabled && overdraft.canChangeLimit;
  const source = limitSource(overdraft);

  let tone: OverageLimitTone = "ok";
  if (blocked) {
    tone = "blocked";
  } else if (
    limitUnits !== null &&
    debt > 0 &&
    Number.isFinite(warnAt) &&
    debtUnits * HUNDRED * UNITS_PER_CREDIT >= storedUnits(warnAt) * limitUnits
  ) {
    tone = "warning";
  }

  const resetsAt = usableDate(balance.resetsAt);

  return {
    creditId: balance.creditId,
    name: balance.creditName,
    rate:
      rate === null || !hasCurrency(overdraft)
        ? null
        : formatCurrency(rate, overdraft.currency, locale),
    unit: featureName(unitOf(balance), 1, locale),
    units: featureName(unitOf(balance), 2, locale),
    postpaidEnabled,
    canTogglePostpaid:
      allowEdit && (overdraft.canDisablePostpaid === true || !postpaidEnabled),
    limit: limitValue === null ? null : credits(limitValue),
    limitValue,
    source,
    editable,
    canRaise:
      editable &&
      source !== "contract" &&
      (maxValue === null || maxValue > debt),
    planLocked: !overdraft.canChangeLimit,
    used: credits(debt),
    hasUsage: debt > 0,
    left:
      limitValue === null
        ? null
        : formatCredits(Math.max(0, limitValue - debt), locale),
    percent,
    tone,
    planDefault: planDefaultValue === null ? null : credits(planDefaultValue),
    max: maxValue === null ? null : credits(maxValue),
    maxValue,
    // Mirrors the API's CompanyMaxLimit, which credits a tie to the plan.
    maxFromProvider:
      adminValue !== null &&
      (planMaxValue === null || adminValue < planMaxValue),
    canReset: editable && orNull(overdraft.companyLimit) !== null,
    resetTarget: resetTarget(planDefaultValue, adminValue),
    resetsOn:
      resetsAt === undefined
        ? null
        : formatDate(resetsAt, locale, { month: "short", year: undefined }),
  };
}

const STORED_DECIMALS = 10;
const ZERO = BigInt(0);
const HUNDRED = BigInt(100);
const UNITS_PER_CREDIT = BigInt(10) ** BigInt(STORED_DECIMALS);

// Whole units of 1e-10, as the API stores credits, so maths on them can't drift
// as doubles do. Rounds on the decimal digits, as the API's RoundOverdraftLimit.
function storedUnits(value: number): bigint {
  const [mantissa, exponent = "0"] = String(value).split("e");
  const negative = mantissa.startsWith("-");
  const [whole, fraction = ""] = mantissa.replace("-", "").split(".");
  let digits = whole + fraction;
  let point = whole.length + Number(exponent);
  if (point <= 0) {
    digits = "0".repeat(1 - point) + digits;
    point = 1;
  }
  digits = digits.padEnd(point + STORED_DECIMALS + 1, "0");
  const units =
    BigInt(digits.slice(0, point + STORED_DECIMALS)) +
    BigInt(digits[point + STORED_DECIMALS] >= "5" ? 1 : 0);
  return negative ? -units : units;
}

function fromStoredUnits(units: bigint): number {
  const sign = units < ZERO ? "-" : "";
  const text = (units < ZERO ? -units : units)
    .toString()
    .padStart(STORED_DECIMALS + 1, "0");
  return Number(
    `${sign}${text.slice(0, -STORED_DECIMALS)}.${text.slice(-STORED_DECIMALS)}`,
  );
}

function roundAsStored(limit: number): number {
  return Number.isFinite(limit) ? fromStoredUnits(storedUnits(limit)) : limit;
}

// Mirrors the API's LEAST(plan default, admin limit), which skips NULLs.
function resetTarget(
  planDefault: number | null,
  admin: number | null,
): OverageLimitResetTarget {
  if (admin !== null && (planDefault === null || admin < planDefault)) {
    return "provider";
  }
  return planDefault === null ? "none" : "plan";
}

function limitSource(overdraft: CreditOverdraft): OverageLimitSource {
  switch (overdraft.limitSource) {
    case "admin":
      return "provider";
    case "company":
      return "company";
    case "contract":
      return "contract";
    default:
      // A company limit the plan's maximum holds down is the plan's doing.
      return overdraft.canChangeLimit && orNull(overdraft.companyLimit) === null
        ? "planDefault"
        : "plan";
  }
}

/** What `value` credits come to at the credit's rate; `null` without one. */
export function overageMoney(
  value: number,
  overdraft: CreditOverdraft,
  locale: string,
): string | null {
  const rate = ratePerCredit(overdraft);
  if (rate === null || !hasCurrency(overdraft)) {
    return null;
  }
  return formatCurrency(value * rate, overdraft.currency, locale, {
    preserveSubUnitPrecision: false,
  });
}

export type OverageLimitInputError = "invalid" | "aboveMax";

export type OverageLimitInput =
  | { value: number; error?: undefined }
  | { error: OverageLimitInputError; value?: undefined };

/**
 * The limit typed into the form, read as the locale writes numbers ("2,000"
 * in English, "2.000" in German). It must be above zero and at most the
 * plan's maximum, or OVERAGE_LIMIT_CEILING without one.
 */
export function validateOverageLimit(
  text: string,
  overdraft: CreditOverdraft,
  locale: string,
): OverageLimitInput {
  const value = parseCredits(text, locale);
  if (value === null) {
    return { error: "invalid" };
  }
  const stored = roundAsStored(value);
  if (stored <= 0) {
    return { error: "invalid" };
  }
  const max = orNull(overdraft.maxLimit) ?? OVERAGE_LIMIT_CEILING;
  if (stored > max) {
    return { error: "aboveMax" };
  }
  return { value };
}

/**
 * The input's starting text: the limit in force, or empty for no limit. Under a
 * contract the limit in force is debt plus room, which moves with every draw, so
 * the form starts from the credit's own limit instead.
 */
export function overageLimitInputText(
  overdraft: CreditOverdraft,
  locale: string,
): string {
  const limit =
    overdraft.limitSource === "contract"
      ? ownLimit(overdraft)
      : orNull(limitWhenOn(overdraft));
  return limit === null ? "" : formatCredits(limit, locale);
}

// Mirrors the API's limit resolution before the contract bound: the company's
// own limit under the plan's maximum, or the plan's default, then any admin cap.
function ownLimit(overdraft: CreditOverdraft): number | null {
  const company = orNull(overdraft.companyLimit);
  const planMax = orNull(overdraft.planMaxLimit);
  const base =
    overdraft.canChangeLimit && company !== null
      ? planMax === null
        ? company
        : Math.min(company, planMax)
      : orNull(overdraft.planDefaultLimit);
  const admin = orNull(overdraft.adminLimit);
  if (admin === null) {
    return base;
  }
  return base === null ? admin : Math.min(base, admin);
}

// ICU builds disagree on whether de-CH groups with ' or ’, and people type either.
const APOSTROPHE = /['’]/;

export function parseCredits(text: string, locale: string): number | null {
  const resolved = resolveLocale(locale);
  const parts = new Intl.NumberFormat(resolved).formatToParts(1234567890.1);
  const group = parts.find((part) => part.type === "group")?.value ?? ",";
  const decimal = parts.find((part) => part.type === "decimal")?.value ?? ".";
  const groupSizes = parts
    .filter((part) => part.type === "integer")
    .map((part) => part.value.length);
  const localDigits = Array.from(
    new Intl.NumberFormat(resolved, { useGrouping: false }).format(9876543210),
  );
  const latin = new Map(
    localDigits.map((digit, index) => [digit, String(9 - index)]),
  );
  const latinText = Array.from(text.trim())
    .map((char) => latin.get(char) ?? char)
    .join("");
  const decimalAt = latinText.indexOf(decimal);
  const whole = decimalAt < 0 ? latinText : latinText.slice(0, decimalAt);
  const fraction = decimalAt < 0 ? "" : latinText.slice(decimalAt + 1);
  const wholeDigits =
    whole === "" && fraction !== ""
      ? "0"
      : groupedDigits(
          /\s/.test(group)
            ? whole.replace(/\s/g, group)
            : APOSTROPHE.test(group)
              ? whole.replace(new RegExp(APOSTROPHE, "g"), group)
              : whole,
          group,
          groupSizes,
        );
  if (wholeDigits === null || !/^\d+$/.test(wholeDigits)) {
    return null;
  }
  if (fraction !== "" && !/^\d+$/.test(fraction)) {
    return null;
  }
  return Number(fraction === "" ? wholeDigits : `${wholeDigits}.${fraction}`);
}

// Separators count only where the locale puts them, so "1.5" typed in German,
// where "." groups thousands, is refused rather than read as 15.
function groupedDigits(
  whole: string,
  group: string,
  sizes: number[],
): string | null {
  if (!whole.includes(group)) {
    return whole;
  }
  const primary = sizes[sizes.length - 1] ?? 3;
  const secondary =
    sizes.length > 2 ? (sizes[sizes.length - 2] ?? primary) : primary;
  const segments = whole.split(group);
  const last = segments.pop() ?? "";
  const first = segments.shift() ?? "";
  if (
    last.length !== primary ||
    first.length === 0 ||
    first.length > secondary ||
    segments.some((segment) => segment.length !== secondary)
  ) {
    return null;
  }
  return [first, ...segments, last].join("");
}

function overageAmount(
  value: number,
  balance: CreditBalanceEntry,
  overdraft: CreditOverdraft,
  locale: string,
): OverageAmount {
  return {
    amount: formatCredits(value, locale),
    units: featureName(unitOf(balance), value, locale),
    money: overageMoney(value, overdraft, locale),
  };
}

/** Minor units per credit; the decimal carries rates finer than one. */
function ratePerCredit(overdraft: CreditOverdraft): number | null {
  const decimal = overdraft.postpaidRatePerUnitDecimal;
  if (decimal !== undefined && decimal !== null && decimal !== "") {
    const parsed = Number(decimal);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  const rate = overdraft.postpaidRatePerUnit;
  return rate === undefined || rate === null ? null : rate;
}

function hasCurrency(
  overdraft: CreditOverdraft,
): overdraft is CreditOverdraft & { currency: string } {
  return overdraft.currency !== undefined && overdraft.currency !== null;
}

function unitOf(balance: CreditBalanceEntry) {
  return {
    name: balance.creditName,
    singularName: balance.creditSingularName,
    pluralName: balance.creditPluralName,
  };
}

// An API older than the field sends none; null is no limit.
function limitWhenOn(overdraft: CreditOverdraft): number | null | undefined {
  return overdraft.overdraftLimitWhenOn === undefined
    ? overdraft.overdraftLimit
    : overdraft.overdraftLimitWhenOn;
}

function orNull(value: number | null | undefined): number | null {
  return value === undefined || value === null ? null : value;
}
