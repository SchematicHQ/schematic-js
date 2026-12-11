import type {
  CreditUsageHistory,
  FeatureUsageHistory,
} from "@schematichq/schematic-react";

import { formatCredits, formatDate, formatNumber, usableDate } from "./format";

/**
 * `deriveCreditBurndown` and `deriveFeatureBurndown`: a usage history as the
 * burndown charts it. Values are formatted here and days are counted as the
 * server buckets them, in UTC; the element only maps them onto the plot.
 */

export type BurndownGroupBy = "feature" | "none";

/** Features drawn in their own colour; the rest share "Other". */
export const BURNDOWN_SERIES_LIMIT = 4;

/** The days the forecast rate is averaged over. */
export const FORECAST_WINDOW_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface BurndownSeries {
  /** A feature id, `"other"`, or `"total"` when the days are not split. */
  key: string;
  /** `null` for "Other" and the unsplit total, which the element names. */
  name: string | null;
  /** The colour slot, in order of each series' total; "Other" takes the last. */
  slot: number;
  /** Whether this is the "Other" fold. */
  other: boolean;
}

export interface BurndownSegment {
  amount: number;
  amountText: string;
  seriesKey: string;
}

export interface CreditBurndownDay {
  balance: number;
  balanceText: string;
  /**
   * Credits granted, less credits zeroed out, during the day: the part of
   * the balance's move that is not consumption. Zero on a day with neither.
   */
  change: number;
  /** Signed, as "+500" or "−120"; empty when `change` is zero. */
  changeText: string;
  consumed: number;
  consumedText: string;
  date: Date;
  dateText: string;
  /** In series order, the zero ones left out. */
  segments: BurndownSegment[];
}

export type CreditBurndownForecast =
  | {
      kind: "runsOut";
      /** The day the balance reaches zero at the trailing rate. */
      zeroAt: Date;
      zeroText: string;
      /** Days from today until zero, fractional. */
      daysLeft: number;
      ratePerDay: number;
      rateText: string;
      /** Zero lands before the credit's next reset. */
      beforeReset: boolean;
    }
  | {
      kind: "depleted";
      /** How far the balance is below zero; 0 when it sits at zero. */
      pastZero: number;
      pastZeroText: string;
    };

export interface CreditBurndownView {
  mode: "credit";
  days: CreditBurndownDay[];
  /** "Oct 30", the first day plotted. */
  rangeStartText: string;
  /** "Nov 19, 2026", today, with its year. */
  rangeEndText: string;
  /** "Nov 19", today without its year, for a narrow card. */
  rangeEndShortText: string;
  /**
   * Day slots plotted after today, so the axis reaches the forecast's zero.
   * Never more than the days already plotted, or seven.
   */
  extraDays: number;
  /** The axis's last label: the zero day when the axis reaches it. */
  endText: string;
  /** The axis ends on a zero day that comes before the reset. */
  endWarn: boolean;
  /** No consumption anywhere in the window. */
  empty: boolean;
  /** `null` when the trailing burn is zero. */
  forecast: CreditBurndownForecast | null;
  /** The highest balance plotted, opening and grant steps included; the balance axis's top. */
  maxBalance: number;
  /** The lowest balance plotted, never above zero; the balance axis's bottom. */
  minBalance: number;
  /** The largest day's consumption; the bars' axis top. */
  maxConsumed: number;
  openingBalance: number;
  openingBalanceText: string;
  resetsAt: Date | undefined;
  resetText: string | undefined;
  series: BurndownSeries[];
  totalConsumedText: string;
}

export interface FeatureBurndownDay {
  date: Date;
  dateText: string;
  periodToDate: number;
  periodToDateText: string;
  usage: number;
  usageText: string;
}

export interface FeatureBurndownForecast {
  /** The day the period total reaches the limit at the trailing rate. */
  reachAt: Date;
  reachText: string;
  /** Days from the end of today until the limit, fractional. */
  daysLeft: number;
  ratePerDay: number;
  /** The limit is reached before the metric period resets. */
  beforeReset: boolean;
}

export interface FeatureBurndownView {
  mode: "feature";
  days: FeatureBurndownDay[];
  /** As for credits: the first day plotted, and today with and without its year. */
  rangeStartText: string;
  rangeEndText: string;
  rangeEndShortText: string;
  /** Day slots plotted after today, to the forecast's limit day; capped as for credits. */
  extraDays: number;
  /** The axis's last label: the limit day when the axis reaches it. */
  endText: string;
  /** The axis ends on a limit day that comes before the reset. */
  endWarn: boolean;
  empty: boolean;
  /**
   * `null` with no limit, the limit already reached, no usage in the last
   * seven days, or a limit the rate reaches only after the period resets.
   */
  forecast: FeatureBurndownForecast | null;
  /** `undefined` when the allocation is unlimited. */
  limit: number | undefined;
  limitText: string | undefined;
  /** The highest period total plotted, or the limit when higher. */
  maxTotal: number;
  maxUsage: number;
  /** The latest period total has reached the limit. */
  overLimit: boolean;
  resetsAt: Date | undefined;
  resetText: string | undefined;
  usedText: string;
}

export interface DeriveCreditBurndownOptions {
  locale: string;
  groupBy?: BurndownGroupBy;
}

export interface DeriveFeatureBurndownOptions {
  locale: string;
  /**
   * When the metric period resets, from the feature's usage. A `30d` or `7d`
   * history ends at the request, so only the `billing` one carries it.
   */
  resetsAt?: Date | null;
}

/**
 * The days by UTC date, oldest first, with each day's draws split by feature
 * when `groupBy` is `feature`. The forecast takes the mean consumption over
 * the last seven days plotted, today's so far included, and runs the latest
 * balance down to zero along it.
 */
export function deriveCreditBurndown(
  history: CreditUsageHistory,
  { groupBy = "feature", locale }: DeriveCreditBurndownOptions,
): CreditBurndownView {
  const sorted = [...history.days].sort(
    (a, b) => a.date.getTime() - b.date.getTime(),
  );
  const series = creditSeries(sorted, groupBy);
  const slotOf = new Map(series.map((one) => [one.key, one]));

  const changes = new Map<number, number>();
  for (const event of history.events) {
    if (event.kind !== "grant" && event.kind !== "zero_out") {
      continue;
    }
    const day = startOfUtcDay(event.eventAt).getTime();
    changes.set(day, (changes.get(day) ?? 0) + event.amount);
  }

  const days = sorted.map((day): CreditBurndownDay => {
    const change = changes.get(startOfUtcDay(day.date).getTime()) ?? 0;
    const amounts = new Map<string, number>();
    if (groupBy === "none") {
      amounts.set("total", day.consumed);
    } else {
      let named = 0;
      for (const part of day.byFeature) {
        const key = slotOf.has(part.featureId) ? part.featureId : "other";
        amounts.set(key, (amounts.get(key) ?? 0) + part.amount);
        named += part.amount;
      }
      // Draws sent without a feature count toward the day but not the split.
      const unsplit = day.consumed - named;
      if (unsplit > 1e-9) {
        amounts.set("other", (amounts.get("other") ?? 0) + unsplit);
      }
    }
    return {
      balance: day.balance,
      balanceText: formatCredits(day.balance, locale),
      change,
      changeText:
        change === 0
          ? ""
          : `${change > 0 ? "+" : "−"}${formatCredits(Math.abs(change), locale)}`,
      consumed: day.consumed,
      consumedText: formatCredits(day.consumed, locale),
      date: day.date,
      dateText: formatUtcDay(day.date, locale),
      segments: series
        .filter((one) => (amounts.get(one.key) ?? 0) > 0)
        .map((one) => {
          const amount = amounts.get(one.key) ?? 0;
          return {
            amount,
            amountText: formatCredits(amount, locale),
            seriesKey: one.key,
          };
        }),
    };
  });

  const today = history.endTime;
  const resetsAt = futureDate(history.resetsAt, today);
  const balance = days[days.length - 1]?.balance ?? history.openingBalance;
  const trailing = days.slice(-FORECAST_WINDOW_DAYS);
  const rate =
    trailing.length === 0
      ? 0
      : trailing.reduce((sum, day) => sum + day.consumed, 0) / trailing.length;

  let forecast: CreditBurndownForecast | null = null;
  if (balance <= 0 && days.length > 0) {
    const pastZero = Math.max(0, -balance);
    forecast = {
      kind: "depleted",
      pastZero,
      pastZeroText: formatCredits(pastZero, locale),
    };
  } else if (rate > 0) {
    const daysLeft = balance / rate;
    const zeroAt = new Date(today.getTime() + daysLeft * DAY_MS);
    forecast = {
      beforeReset:
        resetsAt !== undefined && zeroAt.getTime() < resetsAt.getTime(),
      daysLeft,
      kind: "runsOut",
      ratePerDay: rate,
      rateText: formatCredits(roundRate(rate), locale),
      zeroAt,
      zeroText: formatUtcDay(zeroAt, locale),
    };
  }

  const lastPlotted = days[days.length - 1]?.date ?? today;
  const reach =
    forecast?.kind === "runsOut" ? daysAfter(forecast.zeroAt, lastPlotted) : 0;
  const extraDays = capExtra(reach, days.length);
  const reached = forecast?.kind === "runsOut" && reach <= extraDays;
  const totalConsumed = days.reduce((sum, day) => sum + day.consumed, 0);
  const plotted = [history.openingBalance, 0];
  days.forEach((day, i) => {
    plotted.push(day.balance);
    if (day.change !== 0 && (i > 0 || history.openingBalance !== 0)) {
      const before = i === 0 ? history.openingBalance : days[i - 1].balance;
      plotted.push(before + day.change);
    }
  });

  return {
    days,
    rangeStartText: rangeStart(days[0]?.date, today, locale),
    rangeEndText: formatUtcDay(today, locale, { withYear: true }),
    rangeEndShortText: formatUtcDay(today, locale),
    empty: totalConsumed <= 0,
    endText: endLabel(
      days,
      extraDays,
      reached && forecast?.kind === "runsOut" ? forecast.zeroText : undefined,
      locale,
    ),
    endWarn: reached && forecast?.kind === "runsOut" && forecast.beforeReset,
    extraDays,
    forecast,
    maxBalance: Math.max(...plotted),
    minBalance: Math.min(...plotted),
    maxConsumed: Math.max(0, ...days.map((day) => day.consumed)),
    mode: "credit",
    openingBalance: history.openingBalance,
    openingBalanceText: formatCredits(history.openingBalance, locale),
    resetsAt,
    resetText:
      resetsAt === undefined ? undefined : formatUtcDay(resetsAt, locale),
    series,
    totalConsumedText: formatCredits(totalConsumed, locale),
  };
}

/**
 * The days by UTC date, oldest first, through today. The forecast takes the
 * mean usage over the last seven days and runs the period total up to the
 * limit along it; the period ends at `endTime` for the billing period.
 */
export function deriveFeatureBurndown(
  history: FeatureUsageHistory,
  { locale, resetsAt: periodResetsAt }: DeriveFeatureBurndownOptions,
): FeatureBurndownView {
  const days = [...history.days]
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .map((day): FeatureBurndownDay => ({
      date: day.date,
      dateText: formatUtcDay(day.date, locale),
      periodToDate: day.periodToDate,
      periodToDateText: formatNumber(day.periodToDate, locale),
      usage: day.usage,
      usageText: formatNumber(day.usage, locale),
    }));
  const limit = history.limit ?? undefined;
  const used = days[days.length - 1]?.periodToDate ?? 0;
  const lastDay = days[days.length - 1]?.date;
  const resetsAt =
    lastDay === undefined
      ? undefined
      : futureDate(
          periodResetsAt ?? history.endTime,
          new Date(lastDay.getTime() + DAY_MS - 1),
        );

  const trailing = days.slice(-FORECAST_WINDOW_DAYS);
  const rate =
    trailing.length === 0
      ? 0
      : trailing.reduce((sum, day) => sum + day.usage, 0) / trailing.length;
  let forecast: FeatureBurndownForecast | null = null;
  if (
    limit !== undefined &&
    lastDay !== undefined &&
    used < limit &&
    rate > 0
  ) {
    const daysLeft = (limit - used) / rate;
    const reachAt = new Date(lastDay.getTime() + (1 + daysLeft) * DAY_MS);
    // The count starts again at the reset, so a limit it reaches after it is
    // never reached.
    if (resetsAt === undefined || reachAt.getTime() < resetsAt.getTime()) {
      forecast = {
        beforeReset: resetsAt !== undefined,
        daysLeft,
        ratePerDay: rate,
        reachAt,
        reachText: formatUtcDay(reachAt, locale),
      };
    }
  }
  const reach =
    forecast === null || lastDay === undefined
      ? 0
      : daysAfter(forecast.reachAt, lastDay);
  const extraDays = capExtra(reach, days.length);
  const reached = forecast !== null && reach <= extraDays;

  return {
    days,
    rangeStartText: rangeStart(days[0]?.date, lastDay, locale),
    rangeEndText:
      lastDay === undefined
        ? ""
        : formatUtcDay(lastDay, locale, { withYear: true }),
    rangeEndShortText:
      lastDay === undefined ? "" : formatUtcDay(lastDay, locale),
    empty: days.every((day) => day.usage <= 0),
    endText: endLabel(
      days,
      extraDays,
      reached ? forecast?.reachText : undefined,
      locale,
    ),
    endWarn: reached && forecast?.beforeReset === true,
    extraDays,
    forecast,
    limit,
    limitText: limit === undefined ? undefined : formatNumber(limit, locale),
    maxTotal: Math.max(limit ?? 0, ...days.map((day) => day.periodToDate), 0),
    maxUsage: Math.max(0, ...days.map((day) => day.usage)),
    mode: "feature",
    overLimit: limit !== undefined && used >= limit,
    resetsAt,
    resetText:
      resetsAt === undefined ? undefined : formatUtcDay(resetsAt, locale),
    usedText: formatNumber(used, locale),
  };
}

/**
 * Each feature that drew in the window, heaviest first, the lightest folded
 * into "Other" past `BURNDOWN_SERIES_LIMIT`. Feature order is by total over
 * the window, so a feature keeps its colour from day to day.
 */
function creditSeries(
  days: CreditUsageHistory["days"],
  groupBy: BurndownGroupBy,
): BurndownSeries[] {
  if (groupBy === "none") {
    return [{ key: "total", name: null, other: false, slot: 0 }];
  }
  const totals = new Map<string, { amount: number; name: string }>();
  let unsplit = false;
  for (const day of days) {
    let named = 0;
    for (const part of day.byFeature) {
      const held = totals.get(part.featureId);
      totals.set(part.featureId, {
        amount: (held?.amount ?? 0) + part.amount,
        name: part.featureName,
      });
      named += part.amount;
    }
    if (day.consumed - named > 1e-9) {
      unsplit = true;
    }
  }
  const ranked = [...totals.entries()]
    .filter(([, total]) => total.amount > 0)
    .sort(
      ([aId, a], [bId, b]) => b.amount - a.amount || aId.localeCompare(bId),
    );
  const fold = ranked.length > BURNDOWN_SERIES_LIMIT + 1 || unsplit;
  const shown = fold ? ranked.slice(0, BURNDOWN_SERIES_LIMIT) : ranked;
  const series: BurndownSeries[] = shown.map(([key, total], slot) => ({
    key,
    name: total.name,
    other: false,
    slot,
  }));
  if (fold) {
    series.push({
      key: "other",
      name: null,
      other: true,
      slot: BURNDOWN_SERIES_LIMIT,
    });
  }
  return series;
}

/** "Nov 9", or "Nov 9, 2026" `withYear`, for a date the server bucketed in UTC. */
function rangeStart(
  start: Date | undefined,
  end: Date | undefined,
  locale: string,
): string {
  if (start === undefined) {
    return "";
  }
  return formatUtcDay(start, locale, {
    withYear:
      end !== undefined && start.getUTCFullYear() !== end.getUTCFullYear(),
  });
}

export function formatUtcDay(
  date: Date,
  locale: string,
  { withYear = false }: { withYear?: boolean } = {},
): string {
  return formatDate(date, locale, {
    month: "short",
    timeZone: "UTC",
    year: withYear ? "numeric" : undefined,
  });
}

/**
 * The axis with its reach past today cut to `maxExtraDays`, for a plot too
 * narrow to give the forecast its full span. The end label falls back to the
 * last slot's day when the forecast's day is cut off.
 */
export function capBurndownReach(
  view: CreditBurndownView | FeatureBurndownView,
  maxExtraDays: number,
  locale: string,
): { endText: string; endWarn: boolean; extraDays: number } {
  if (view.extraDays <= maxExtraDays) {
    return {
      endText: view.endText,
      endWarn: view.endWarn,
      extraDays: view.extraDays,
    };
  }
  const extraDays = Math.max(0, maxExtraDays);
  return {
    endText: endLabel(view.days, extraDays, undefined, locale),
    endWarn: false,
    extraDays,
  };
}

/** The forecast's day when the axis reaches it, else the axis's last day. */
function endLabel(
  days: { date: Date; dateText: string }[],
  extraDays: number,
  forecastText: string | undefined,
  locale: string,
): string {
  if (forecastText !== undefined) {
    return forecastText;
  }
  const last = days[days.length - 1];
  if (last === undefined) {
    return "";
  }
  return extraDays === 0
    ? last.dateText
    : formatUtcDay(new Date(last.date.getTime() + extraDays * DAY_MS), locale);
}

function futureDate(
  date: Date | null | undefined,
  after: Date,
): Date | undefined {
  const usable = usableDate(date);
  return usable !== undefined && usable.getTime() > after.getTime()
    ? usable
    : undefined;
}

/** Whole UTC days from `day`'s to `date`'s, so a date later today is 0. */
function daysAfter(date: Date, day: Date): number {
  return Math.max(
    0,
    Math.round(
      (startOfUtcDay(date).getTime() - startOfUtcDay(day).getTime()) / DAY_MS,
    ),
  );
}

function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function capExtra(reach: number, plotted: number): number {
  return Math.max(0, Math.min(reach, Math.max(FORECAST_WINDOW_DAYS, plotted)));
}

/** A rate to two significant places past the point, so "12.33" not "12.333…". */
function roundRate(rate: number): number {
  return rate >= 1 ? Math.round(rate * 100) / 100 : Number(rate.toPrecision(2));
}
