import {
  useCreditBalances,
  useFeatureUsage,
  useUsageHistory,
  type UsageHistoryPeriod,
} from "@schematichq/schematic-react";
import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";

import {
  StatusFrame,
  cx,
  useResolvedLocale,
  useTranslator,
  type ElementProps,
  type HeadingLevel,
} from "./common";
import {
  MIN_HISTORY_DAYS,
  capBurndownReach,
  deriveCreditBurndown,
  deriveFeatureBurndown,
  featureName,
  httpStatus,
  type BurndownGroupBy,
  type BurndownSeries,
  type CreditBurndownDay,
  type CreditBurndownForecast,
  type CreditBurndownView,
  type FeatureBurndownView,
} from "./model";
import type { StringKey, Translator } from "./strings";

interface CreditBurndownCommonProps extends ElementProps {
  /** `billing` (the default), `30d` or `7d`. */
  period?: UsageHistoryPeriod;
  /**
   * For a credit, each day's draws split by feature (`feature`, the default)
   * or as one bar (`none`). A feature's days are never split.
   */
  groupBy?: BurndownGroupBy;
  /** The projection from the last seven days: a credit's run-out or a feature's limit. Default true. */
  showForecast?: boolean;
  /** Days of history, today included, before the chart and forecast show. Default 3. */
  minHistoryDays?: number;
  /** A credit's key to the feature colours and the balance line. Default true. */
  showLegend?: boolean;
  /** The heading, naming the credit or feature, with the dates plotted. Default true. */
  showHeader?: boolean;
  /** Heading level, so the card fits the host's outline. Default 2. */
  headingLevel?: HeadingLevel;
  /**
   * "Add credits", shown when a credit has run out or will before the reset,
   * calls this. Without it or `addCreditsUrl` there is no link.
   */
  onAddCredits?: () => void;
  /** "Add credits" links here when there is no `onAddCredits`. */
  addCreditsUrl?: string;
  /** `target` for `addCreditsUrl`. */
  addCreditsTarget?: string;
}

export type CreditBurndownProps = CreditBurndownCommonProps &
  (
    | { creditId: string; featureId?: never }
    | { featureId: string; creditId?: never }
  );

/** Hues in the order features take them; "Other" is muted. */
const SLOT_CLASS = ["a", "b", "c", "d", "e"];

/**
 * One credit's balance by day, or one feature's usage against its limit.
 *
 * One plot draws each day's usage as bars, on their own scale, under a line:
 * a credit's balance, projected to zero at the last seven days' mean, or a
 * feature's period total against its limit. A credit kept on the billing
 * provider's ledger has no history here and renders nothing.
 */
export function CreditBurndown(props: CreditBurndownProps) {
  return props.creditId !== undefined ? (
    <CreditMode {...props} creditId={props.creditId} />
  ) : (
    <FeatureMode {...props} featureId={props.featureId} />
  );
}

function CreditMode({
  creditId,
  groupBy = "feature",
  minHistoryDays = MIN_HISTORY_DAYS,
  period,
  showForecast = true,
  ...rest
}: CreditBurndownCommonProps & { creditId: string }) {
  const handle = useUsageHistory({ credit: creditId, period });
  const { data: balances, isPending: balancesPending } = useCreditBalances();
  const locale = useResolvedLocale(rest.locale);
  const t = useTranslator(rest.strings, rest.locale);

  const balance = balances?.find((entry) => entry.creditId === creditId);
  const view = useMemo(
    () =>
      handle.data === undefined || handle.data.external
        ? undefined
        : deriveCreditBurndown(handle.data, {
            balance,
            groupBy,
            locale,
            minHistoryDays,
          }),
    [balance, groupBy, handle.data, locale, minHistoryDays],
  );

  // A child company drawing on its parent's pool holds none of the credit, so
  // its own history is a flat zero that would read as run out.
  const holdsNone =
    view !== undefined &&
    balances !== undefined &&
    (balance === undefined || balance.grants.length === 0) &&
    view.openingBalance === 0 &&
    view.days.every((day) => day.balance === 0 && day.change === 0);

  if (handle.data?.external === true && handle.error === undefined) {
    return null;
  }

  return (
    <Frame
      {...rest}
      error={handle.error}
      hasData={view !== undefined}
      isPending={handle.isPending || balancesPending}
      onRetry={handle.refetch}
      range={holdsNone ? undefined : view}
      t={t}
      title={
        balance === undefined
          ? t("creditBurndownHeader")
          : featureName(
              {
                name: balance.creditName,
                pluralName: balance.creditPluralName,
                singularName: balance.creditSingularName,
              },
              2,
              locale,
            )
      }
    >
      {holdsNone ? (
        <p className="schematic-muted schematic-small schematic-credit-burndown__caption">
          {t("creditBurndownNoCredits")}
        </p>
      ) : (
        view !== undefined && (
          <CreditChart
            {...rest}
            minHistoryDays={minHistoryDays}
            unitsFor={
              balance === undefined
                ? undefined
                : (amount: number) =>
                    featureName(
                      {
                        name: balance.creditName,
                        pluralName: balance.creditPluralName,
                        singularName: balance.creditSingularName,
                      },
                      amount,
                      locale,
                    )
            }
            resolvedLocale={locale}
            showForecast={showForecast}
            t={t}
            view={view}
          />
        )
      )}
    </Frame>
  );
}

function FeatureMode({
  featureId,
  minHistoryDays = MIN_HISTORY_DAYS,
  period,
  showForecast = true,
  ...rest
}: CreditBurndownCommonProps & { featureId: string }) {
  const handle = useUsageHistory({ feature: featureId, period });
  const { data: features } = useFeatureUsage();
  const feature = features?.find((entry) => entry.featureId === featureId);
  const locale = useResolvedLocale(rest.locale);
  const t = useTranslator(rest.strings, rest.locale);

  const view = useMemo(
    () =>
      handle.data === undefined
        ? undefined
        : deriveFeatureBurndown(handle.data, {
            locale,
            minHistoryDays,
            resetsAt: feature?.resetsAt,
          }),
    [handle.data, locale, feature?.resetsAt, minHistoryDays],
  );

  return (
    <Frame
      {...rest}
      error={handle.error}
      hasData={view !== undefined}
      isPending={handle.isPending}
      onRetry={handle.refetch}
      range={view}
      t={t}
      title={
        feature === undefined
          ? t("creditBurndownFeatureHeader")
          : featureName(
              {
                name: feature.featureName,
                pluralName: feature.featurePluralName,
                singularName: feature.featureSingularName,
              },
              2,
              locale,
            )
      }
    >
      {view !== undefined && (
        <FeatureChart
          minHistoryDays={minHistoryDays}
          resolvedLocale={locale}
          showForecast={showForecast}
          t={t}
          view={view}
        />
      )}
    </Frame>
  );
}

function Frame({
  children,
  className,
  error,
  hasData,
  headingLevel = 2,
  isPending,
  onRetry,
  range,
  showHeader = true,
  t,
  title,
}: CreditBurndownCommonProps & {
  children: React.ReactNode;
  error: Error | undefined;
  hasData: boolean;
  isPending: boolean;
  range:
    | {
        rangeEndShortText: string;
        rangeEndText: string;
        rangeStartText: string;
      }
    | undefined;
  onRetry: () => void;
  t: Translator;
  title: string;
}) {
  const Heading = `h${headingLevel}` as const;
  const unavailable = !hasData && httpStatus(error) === 404;
  return (
    <StatusFrame
      className={cx("schematic-card", "schematic-credit-burndown", className)}
      error={error}
      errorMessage={
        error === undefined
          ? undefined
          : unavailable
            ? t("creditBurndownUnavailable")
            : t("creditBurndownError")
      }
      hasData={hasData}
      isPending={isPending}
      loadingLabel={t("creditBurndownLoading")}
      onRetry={onRetry}
      retryText={t("retry")}
      skeleton={<BurndownSkeleton showHeader={showHeader} />}
    >
      {showHeader && (
        <div className="schematic-header">
          <Heading className="schematic-header__title">{title}</Heading>
          {range !== undefined && range.rangeStartText !== "" && (
            <span className="schematic-muted schematic-small schematic-credit-burndown__range">
              <span className="schematic-credit-burndown__range-long">
                {t("creditBurndownRange", {
                  end: range.rangeEndText,
                  start: range.rangeStartText,
                })}
              </span>
              <span className="schematic-credit-burndown__range-short">
                {t("creditBurndownRange", {
                  end: range.rangeEndShortText,
                  start: range.rangeStartText,
                })}
              </span>
            </span>
          )}
        </div>
      )}
      {children}
    </StatusFrame>
  );
}

/** One column of the plot, as the tooltip and the table read it. */
interface Column {
  dateText: string;
  key: number;
  lines: ColumnLine[];
}

/** A tooltip line; `id` matches it to its table column, as labels can repeat. */
interface ColumnLine {
  id: string;
  label: string;
  slot?: string;
  value: string;
}

/** A labelled point over the plot, in plot units (x in days, y 0–100). */
interface Marker {
  dot?: boolean;
  /** The line's first value, which a narrow plot leaves unlabelled. */
  start?: boolean;
  /** A grant's step up in the line, or a zero-out's step down. */
  step?: "up" | "down";
  label: string;
  x: number;
  y: number;
}

/** The share of the plot's height the tallest bar takes, under the line. */
const BAR_SHARE = 0.55;

/** Past this share of the width, a marker's label ends at its point. */
const END_ZONE = 0.85;

/** Today's axis label is left out when it would crowd the last one. */
const LABEL_GAP = 0.25;

/** Stand-ins for the bold parts of a caption, swapped back after `t`. */
const BOLD_OPEN = "\uE000";
const BOLD_CLOSE = "\uE001";

/**
 * A sentence from `t` with each value in `bold` set in `<strong>`. The values
 * go through `t` wrapped in private-use marks, so a translation can move them.
 */
function rich(
  t: Translator,
  key: StringKey,
  vars: Record<string, string | undefined>,
  bold: string[],
): React.ReactNode {
  const marked = Object.fromEntries(
    Object.entries(vars).map(([name, value]) => [
      name,
      bold.includes(name) && value !== undefined
        ? `${BOLD_OPEN}${value}${BOLD_CLOSE}`
        : value,
    ]),
  );
  return t(key, marked)
    .split(new RegExp(`(${BOLD_OPEN}[^${BOLD_CLOSE}]*${BOLD_CLOSE})`))
    .map((part, i) =>
      part.startsWith(BOLD_OPEN) ? (
        <strong key={i}>{part.slice(1, -1)}</strong>
      ) : (
        part
      ),
    );
}

function CreditChart({
  addCreditsTarget,
  addCreditsUrl,
  minHistoryDays = MIN_HISTORY_DAYS,
  onAddCredits,
  showForecast,
  resolvedLocale,
  showLegend = true,
  t,
  unitsFor,
  view,
}: CreditBurndownCommonProps & {
  resolvedLocale: string;
  showForecast: boolean;
  t: Translator;
  unitsFor: ((amount: number) => string) | undefined;
  view: CreditBurndownView;
}) {
  const { days, forecast, series } = view;
  const [ref, narrow] = useNarrow();
  const axis = axisFor(view, showForecast, narrow, resolvedLocale);
  const { extraDays } = axis;
  const slots = days.length + extraDays;
  const scale = lineScale(view.minBalance, view.maxBalance);
  const barTop = view.maxConsumed > 0 ? view.maxConsumed / BAR_SHARE : 1;
  const seriesName = (one: BurndownSeries): string =>
    one.name ?? t(one.other ? "creditBurndownOther" : "creditBurndownTotal");
  const byKey = new Map(series.map((one) => [one.key, one]));
  const last = days[days.length - 1];

  // A window that opens on its first grant starts the line at that day, not
  // at the empty balance before it.
  const fromOpening = view.openingBalance !== 0 || days.length === 0;
  const linePoints: (readonly [number, number])[] = fromOpening
    ? [[0, view.openingBalance]]
    : [];
  // A grant or zero-out steps the line at the day's start, so a top-up reads
  // as credits added rather than as usage running backwards.
  const steps: Marker[] = [];
  days.forEach((day, i) => {
    const before = i === 0 ? view.openingBalance : days[i - 1].balance;
    if (day.change !== 0 && (i > 0 || fromOpening)) {
      const after = before + day.change;
      linePoints.push([i, before], [i, after]);
      steps.push({
        label: day.changeText,
        step: day.change > 0 ? "up" : "down",
        x: i,
        y: yOf((before + after) / 2, scale),
      });
    }
    linePoints.push([i + 0.5, day.balance]);
  });
  const points = linePoints
    .map(([x, value]) => `${x},${yOf(value, scale)}`)
    .join(" ");

  const overageLimit =
    view.arrears?.enabled === true && (view.arrears.limit ?? 0) > 0
      ? view.arrears.limit
      : undefined;
  const floor = overageLimit === undefined ? 0 : -overageLimit;
  let forecastPoints: string | undefined;
  if (showForecast && forecast?.kind === "runsOut" && last !== undefined) {
    const from = days.length - 0.5;
    const span = Math.min(forecast.daysLeft, slots - from);
    const end = Math.max(floor, last.balance - forecast.ratePerDay * span);
    forecastPoints = `${from},${yOf(last.balance, scale)} ${from + span},${yOf(end, scale)}`;
  }

  const first = linePoints[0];
  const markers: Marker[] = [];
  if (first !== undefined && last !== undefined) {
    if (first[0] !== days.length - 0.5) {
      markers.push({
        label: fromOpening ? view.openingBalanceText : days[0].balanceText,
        start: true,
        x: first[0],
        y: yOf(first[1], scale),
      });
    }
    markers.push(...steps);
    markers.push({
      dot: true,
      label: last.balanceText,
      x: days.length - 0.5,
      y: yOf(last.balance, scale),
    });
  }

  const columns: Column[] = days.map((day) => ({
    dateText: day.dateText,
    key: day.date.getTime(),
    lines: [
      {
        id: "balance",
        label: t("creditBurndownBalance"),
        value: day.balanceText,
      },
      {
        id: "consumed",
        label: t("creditBurndownUsedPerDay"),
        value: day.consumedText,
      },
      ...(day.change === 0
        ? []
        : [
            {
              id: day.changeReason ?? (day.change > 0 ? "added" : "removed"),
              label: t(
                day.changeReason !== undefined
                  ? changeLabel(day.changeReason)
                  : day.change > 0
                    ? "creditBurndownAdded"
                    : "creditBurndownRemoved",
              ),
              value: day.changeText,
            },
          ]),
      ...(series.length > 1
        ? day.segments.map((segment) => {
            const one = byKey.get(segment.seriesKey);
            return {
              id: `series:${segment.seriesKey}`,
              label: one === undefined ? "" : seriesName(one),
              slot: one === undefined ? undefined : slotClass(one),
              value: segment.amountText,
            };
          })
        : []),
    ],
  }));
  const heads = [
    { id: "balance", label: t("creditBurndownBalance") },
    { id: "consumed", label: t("creditBurndownUsedPerDay") },
    ...(days.some((day) => day.change > 0 && day.changeReason === undefined)
      ? [{ id: "added", label: t("creditBurndownAdded") }]
      : []),
    ...(days.some((day) => day.change < 0)
      ? [{ id: "removed", label: t("creditBurndownRemoved") }]
      : []),
    ...(["settled", "forgiven"] as const)
      .filter((reason) => days.some((day) => day.changeReason === reason))
      .map((reason) => ({ id: reason, label: t(changeLabel(reason)) })),
    ...(series.length > 1
      ? series.map((one) => ({
          id: `series:${one.key}`,
          label: seriesName(one),
        }))
      : []),
  ];

  const caption = creditCaption(view, showForecast, t, unitsFor);

  return (
    <div className="schematic-credit-burndown__body" ref={ref}>
      {view.enoughHistory ? (
        <>
          <Plot
            columns={columns}
            heads={heads}
            endText={axis.endText}
            endWarn={axis.endWarn}
            extraDays={extraDays}
            limit={
              overageLimit === undefined || showLegend
                ? undefined
                : {
                    label: t("creditBurndownOverageLimit", {
                      limit: view.arrears?.limitText,
                    }),
                    y: yOf(-overageLimit, scale),
                  }
            }
            markers={markers}
            startText={days[0]?.dateText ?? ""}
            t={t}
          >
            {days.map((day, i) => {
              let base = 0;
              return day.segments.map((segment) => {
                const one = byKey.get(segment.seriesKey);
                const height = (segment.amount / barTop) * 100;
                base += height;
                return (
                  <rect
                    className={cx(
                      "schematic-credit-burndown__bar",
                      one !== undefined &&
                        `schematic-credit-burndown__bar--${slotClass(one)}`,
                    )}
                    height={height}
                    key={segment.seriesKey}
                    width={0.8}
                    x={i + 0.1}
                    y={100 - base}
                  />
                );
              });
            })}
            {overageLimit !== undefined && (
              <line
                className="schematic-credit-burndown__limit"
                x1={0}
                x2={slots}
                y1={yOf(-overageLimit, scale)}
                y2={yOf(-overageLimit, scale)}
              />
            )}
            {view.minBalance < 0 && (
              <line
                className="schematic-credit-burndown__zero"
                x1={0}
                x2={slots}
                y1={yOf(0, scale)}
                y2={yOf(0, scale)}
              />
            )}
            <polyline
              className="schematic-credit-burndown__line"
              points={points}
            />
            {forecastPoints !== undefined && (
              <polyline
                className="schematic-credit-burndown__forecast"
                points={forecastPoints}
              />
            )}
          </Plot>
          {showLegend && (
            <ul className="schematic-credit-burndown__legend">
              {(series.length > 1 ? series : []).map((one) => (
                <li
                  className="schematic-credit-burndown__legend-item"
                  key={one.key}
                >
                  <span
                    aria-hidden="true"
                    className={`schematic-credit-burndown__swatch schematic-credit-burndown__swatch--${slotClass(one)}`}
                  />
                  {seriesName(one)}
                </li>
              ))}
              <li className="schematic-credit-burndown__legend-item">
                <span
                  aria-hidden="true"
                  className="schematic-credit-burndown__swatch schematic-credit-burndown__swatch--line"
                />
                {t("creditBurndownBalance")}
              </li>
              {overageLimit !== undefined && (
                <li className="schematic-credit-burndown__legend-item">
                  <span
                    aria-hidden="true"
                    className="schematic-credit-burndown__swatch schematic-credit-burndown__swatch--limit"
                  />
                  {t("creditBurndownOverageLimit", {
                    limit: view.arrears?.limitText,
                  })}
                </li>
              )}
            </ul>
          )}
        </>
      ) : (
        <Gathering count={minHistoryDays} t={t} />
      )}
      {caption.sentences.length > 0 && (
        <p
          className={cx(
            "schematic-small",
            "schematic-credit-burndown__caption",
            caption.muted && "schematic-muted",
            caption.tone === "warning" &&
              "schematic-credit-burndown__caption--warning",
            caption.tone === "danger" &&
              "schematic-credit-burndown__caption--danger",
          )}
        >
          {caption.sentences.map((sentence, i) => (
            <Fragment key={i}>
              {i > 0 && " "}
              {sentence}
            </Fragment>
          ))}
          {caption.addCredits && (
            <AddCredits
              label={t("creditBurndownAddCredits")}
              onAddCredits={onAddCredits}
              target={addCreditsTarget}
              url={addCreditsUrl}
            />
          )}
        </p>
      )}
    </div>
  );
}

function changeLabel(
  reason: NonNullable<CreditBurndownDay["changeReason"]>,
): StringKey {
  return reason === "settled"
    ? "creditBurndownInvoicePaid"
    : "creditBurndownForgiven";
}

function runOutSentence(
  t: Translator,
  forecast: Extract<CreditBurndownForecast, { kind: "runsOut" }>,
  resetText: string | undefined,
): React.ReactNode {
  return forecast.beforeReset
    ? rich(
        t,
        "creditBurndownForecastBeforeReset",
        { date: forecast.zeroText, reset: resetText },
        ["date"],
      )
    : resetText !== undefined
      ? rich(t, "creditBurndownForecastAfterReset", { reset: resetText }, [
          "reset",
        ])
      : rich(t, "creditBurndownForecast", { date: forecast.zeroText }, [
          "date",
        ]);
}

/**
 * The credit's caption. Billing in arrears is read from the company's
 * effective state: while it's on, the floor is the overage limit below zero;
 * with it off, usage stops at zero and what ran past it is still billed.
 */
function creditCaption(
  view: CreditBurndownView,
  showForecast: boolean,
  t: Translator,
  unitsFor: ((amount: number) => string) | undefined,
): {
  addCredits: boolean;
  muted: boolean;
  sentences: React.ReactNode[];
  tone: "warning" | "danger" | undefined;
} {
  const { arrears, forecast } = view;
  const sentences: React.ReactNode[] = [];
  let tone: "warning" | "danger" | undefined;
  let addCredits = false;

  if (arrears?.enabled === true) {
    const units = unitsFor?.(arrears.debt);
    if (arrears.debt > 0 && units !== undefined) {
      sentences.push(
        arrears.debtMoney === null
          ? t("creditBurndownExtraUsed", {
              amount: arrears.debtText,
              units,
            })
          : t("creditBurndownExtraUsedMoney", {
              amount: arrears.debtText,
              money: arrears.debtMoney,
              units,
            }),
      );
    }
    if (forecast?.kind === "depleted") {
      sentences.push(
        t(
          arrears.canChangeLimit
            ? "creditBurndownOverageBlocked"
            : "creditBurndownOverageBlockedLocked",
        ),
      );
      tone = "danger";
      addCredits = true;
    } else if (showForecast && forecast?.kind === "runsOut") {
      // A zero limit leaves no room past zero, so the credit runs out as one
      // paid up front would.
      sentences.push(
        !forecast.beforeReset && view.resetText !== undefined
          ? rich(
              t,
              "creditBurndownForecastAfterReset",
              { reset: view.resetText },
              ["reset"],
            )
          : arrears.limit === 0
            ? runOutSentence(t, forecast, view.resetText)
            : rich(
                t,
                "creditBurndownForecastLimit",
                { date: forecast.zeroText },
                ["date"],
              ),
      );
      addCredits = forecast.warn;
      if (arrears.limit === 0 && forecast.warn) {
        tone = "warning";
      }
    }
    // Red says usage is paused, which it isn't while credits remain.
    if (tone === undefined && arrears.tone !== "ok") {
      tone = "warning";
    }
  } else if (forecast?.kind === "depleted") {
    const units = unitsFor?.(forecast.pastZero);
    if (forecast.pastZero > 0 && units !== undefined) {
      const vars = { amount: forecast.pastZeroText, units };
      sentences.push(
        arrears === null
          ? t("creditBurndownPastZero", vars)
          : arrears.debtMoney === null
            ? t("creditBurndownExtraBilled", vars)
            : t("creditBurndownExtraBilledMoney", {
                ...vars,
                money: arrears.debtMoney,
              }),
      );
    } else {
      sentences.push(t("creditBurndownDepleted"));
    }
    tone = "warning";
    addCredits = true;
  } else if (!view.empty && showForecast && forecast?.kind === "runsOut") {
    sentences.push(runOutSentence(t, forecast, view.resetText));
    if (forecast.warn) {
      tone = "warning";
      addCredits = true;
    }
  }

  if (sentences.length === 0 && view.empty && view.enoughHistory) {
    return {
      addCredits: false,
      muted: true,
      sentences: [t("creditBurndownEmpty")],
      tone: undefined,
    };
  }
  return { addCredits, muted: false, sentences, tone };
}

function FeatureChart({
  minHistoryDays,
  resolvedLocale,
  showForecast,
  t,
  view,
}: {
  minHistoryDays: number;
  resolvedLocale: string;
  showForecast: boolean;
  t: Translator;
  view: FeatureBurndownView;
}) {
  const { days, forecast } = view;
  const [ref, narrow] = useNarrow();
  const axis = axisFor(view, showForecast, narrow, resolvedLocale);
  const { extraDays } = axis;
  const slots = days.length + extraDays;
  const scale = lineScale(0, view.maxTotal);
  const barTop = view.maxUsage > 0 ? view.maxUsage / BAR_SHARE : 1;
  const last = days[days.length - 1];
  const points = days
    .map((day, i) => `${i + 0.5},${yOf(day.periodToDate, scale)}`)
    .join(" ");

  let forecastPoints: string | undefined;
  if (showForecast && forecast !== null && last !== undefined) {
    const from = days.length - 0.5;
    const span = Math.min(forecast.daysLeft + 0.5, slots - from);
    const end = last.periodToDate + forecast.ratePerDay * span;
    forecastPoints = `${from},${yOf(last.periodToDate, scale)} ${from + span},${yOf(Math.min(end, view.limit ?? end), scale)}`;
  }

  const markers: Marker[] =
    last === undefined
      ? []
      : [
          {
            dot: true,
            label: last.periodToDateText,
            x: days.length - 0.5,
            y: yOf(last.periodToDate, scale),
          },
        ];

  const columns: Column[] = days.map((day) => ({
    dateText: day.dateText,
    key: day.date.getTime(),
    lines: [
      {
        id: "periodToDate",
        label: t("creditBurndownPeriodTotal"),
        value: day.periodToDateText,
      },
      {
        id: "usage",
        label: t("creditBurndownUsedPerDay"),
        value: day.usageText,
      },
    ],
  }));
  const heads = [
    { id: "periodToDate", label: t("creditBurndownPeriodTotal") },
    { id: "usage", label: t("creditBurndownUsedPerDay") },
  ];

  const sentences: React.ReactNode[] = [];
  if (!view.empty) {
    sentences.push(
      view.limitText === undefined
        ? t("creditBurndownFeatureUsedUnlimited", { used: view.usedText })
        : t("creditBurndownFeatureUsed", {
            limit: view.limitText,
            used: view.usedText,
          }),
    );
  } else if (view.enoughHistory) {
    sentences.push(t("creditBurndownEmpty"));
  }
  if (view.overLimit) {
    sentences.push(t("creditBurndownLimitReached"));
  } else if (showForecast && forecast !== null) {
    sentences.push(
      forecast.beforeReset
        ? rich(
            t,
            "creditBurndownFeatureForecastBeforeReset",
            { date: forecast.reachText, reset: view.resetText },
            ["date"],
          )
        : rich(
            t,
            "creditBurndownFeatureForecast",
            { date: forecast.reachText },
            ["date"],
          ),
    );
  }

  return (
    <div className="schematic-credit-burndown__body" ref={ref}>
      {view.enoughHistory ? (
        <Plot
          columns={columns}
          heads={heads}
          endText={axis.endText}
          endWarn={axis.endWarn}
          extraDays={extraDays}
          limit={
            view.limit === undefined || view.limitText === undefined
              ? undefined
              : {
                  label: t("creditBurndownLimit", { limit: view.limitText }),
                  y: yOf(view.limit, scale),
                }
          }
          markers={markers}
          startText={days[0]?.dateText ?? ""}
          t={t}
        >
          {days.map((day, i) => {
            const height = (day.usage / barTop) * 100;
            return (
              <rect
                className="schematic-credit-burndown__bar schematic-credit-burndown__bar--a"
                height={height}
                key={day.date.getTime()}
                width={0.8}
                x={i + 0.1}
                y={100 - height}
              />
            );
          })}
          {view.limit !== undefined && (
            <line
              className="schematic-credit-burndown__limit"
              x1={0}
              x2={slots}
              y1={yOf(view.limit, scale)}
              y2={yOf(view.limit, scale)}
            />
          )}
          <polyline
            className="schematic-credit-burndown__line"
            points={points}
          />
          {forecastPoints !== undefined && (
            <polyline
              className="schematic-credit-burndown__forecast"
              points={forecastPoints}
            />
          )}
        </Plot>
      ) : (
        <Gathering count={minHistoryDays} t={t} />
      )}
      <p
        className={cx(
          "schematic-small",
          "schematic-credit-burndown__caption",
          view.overLimit && "schematic-credit-burndown__caption--warning",
        )}
      >
        {sentences.map((sentence, i) => (
          <span key={i}>
            {i > 0 && " "}
            {sentence}
          </span>
        ))}
      </p>
    </div>
  );
}

function Gathering({ count, t }: { count: number; t: Translator }) {
  return (
    <p className="schematic-muted schematic-small schematic-credit-burndown__gathering">
      {t("creditBurndownGathering", { count: String(count) })}
    </p>
  );
}

/**
 * Daily bars with the running line over them. The bars take the lower part
 * of the plot on a scale of their own, and their values are read from the
 * tooltip; only the line's values are labelled. Each day is one unit wide
 * and the plot stretches to the card, so strokes are kept from stretching
 * with it and the points and labels sit over it in HTML.
 */
function Plot({
  children,
  columns,
  endText,
  endWarn,
  extraDays,
  heads,
  limit,
  markers,
  startText,
  t,
}: {
  children: React.ReactNode;
  columns: Column[];
  endText: string;
  endWarn: boolean;
  extraDays: number;
  heads: { id: string; label: string }[];
  limit?: { label: string; y: number };
  markers: Marker[];
  startText: string;
  t: Translator;
}) {
  const [active, setActive] = useState<number | undefined>(undefined);
  const [announced, setAnnounced] = useState("");
  const tipId = useId();
  const slots = Math.max(1, columns.length + extraDays);
  const today = columns.length;
  const shown = active === undefined ? undefined : columns[active];
  const label = t("creditBurndownChartLabel", {
    end: columns[columns.length - 1]?.dateText ?? endText,
    start: startText,
  });
  const at = (x: number) => `${(x / slots) * 100}%`;

  return (
    <figure className="schematic-credit-burndown__figure">
      <div
        aria-describedby={shown === undefined ? undefined : tipId}
        aria-label={label}
        className="schematic-credit-burndown__chart"
        dir="ltr"
        role="group"
        tabIndex={0}
        onBlur={() => {
          setActive(undefined);
          setAnnounced("");
        }}
        onFocus={() => setActive(columns.length - 1)}
        onKeyDown={(event) => {
          if (
            columns.length > 0 &&
            (event.key === "ArrowLeft" || event.key === "ArrowRight")
          ) {
            event.preventDefault();
            const step = event.key === "ArrowLeft" ? -1 : 1;
            const next = Math.min(
              columns.length - 1,
              Math.max(0, (active ?? columns.length - 1) + step),
            );
            setActive(next);
            const column = columns[next];
            setAnnounced(
              [
                column.dateText,
                ...column.lines.map((line) => `${line.label} ${line.value}`),
              ].join(", "),
            );
          }
        }}
        onMouseLeave={() => setActive(undefined)}
        onMouseMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          if (box.width === 0) {
            return;
          }
          const slot = Math.floor(
            ((event.clientX - box.left) / box.width) * slots,
          );
          setActive(slot >= 0 && slot < columns.length ? slot : undefined);
        }}
      >
        <svg
          aria-hidden="true"
          className="schematic-credit-burndown__plot"
          preserveAspectRatio="none"
          viewBox={`0 0 ${slots} 100`}
        >
          <line
            className="schematic-credit-burndown__baseline"
            x1={0}
            x2={slots}
            y1={100}
            y2={100}
          />
          {active !== undefined && (
            <rect
              className="schematic-credit-burndown__hover"
              height={100}
              width={1}
              x={active}
              y={0}
            />
          )}
          {children}
        </svg>
        {limit !== undefined && (
          <span
            aria-hidden="true"
            className="schematic-small schematic-credit-burndown__limit-label"
            style={{ top: `${limit.y}%` }}
          >
            {limit.label}
          </span>
        )}
        {markers.map((marker, i) => (
          <span
            aria-hidden="true"
            className={cx(
              "schematic-credit-burndown__marker",
              marker.dot && "schematic-credit-burndown__marker--dot",
              marker.start && "schematic-credit-burndown__marker--start",
              marker.step !== undefined &&
                "schematic-credit-burndown__marker--step",
              marker.step === "up" && "schematic-credit-burndown__marker--up",
              marker.x / slots > END_ZONE &&
                "schematic-credit-burndown__marker--end",
            )}
            key={i}
            style={{ insetInlineStart: at(marker.x), top: `${marker.y}%` }}
          >
            <span className="schematic-small schematic-credit-burndown__marker-label">
              {marker.label}
            </span>
          </span>
        ))}
        {shown !== undefined && active !== undefined && (
          <div
            className={cx(
              "schematic-credit-burndown__tooltip",
              (active + 0.5) / slots > 0.5 &&
                "schematic-credit-burndown__tooltip--start",
            )}
            id={tipId}
            role="tooltip"
            style={{ insetInlineStart: at(active + 0.5) }}
          >
            <span className="schematic-credit-burndown__tooltip-date">
              {shown.dateText}
            </span>
            {shown.lines.map((line) => (
              <span
                className="schematic-credit-burndown__tooltip-line"
                key={line.id}
              >
                {line.slot !== undefined && (
                  <span
                    aria-hidden="true"
                    className={`schematic-credit-burndown__swatch schematic-credit-burndown__swatch--${line.slot}`}
                  />
                )}
                <span className="schematic-muted">{line.label}</span>
                <span className="schematic-credit-burndown__tooltip-value">
                  {line.value}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>
      <div
        aria-hidden="true"
        className="schematic-muted schematic-small schematic-credit-burndown__axis"
        dir="ltr"
      >
        <span className="schematic-credit-burndown__axis-label">
          {startText}
        </span>
        {extraDays > 0 &&
          columns.length > 1 &&
          extraDays / slots > LABEL_GAP && (
            <span
              className="schematic-credit-burndown__axis-label schematic-credit-burndown__axis-today"
              style={{ insetInlineStart: at(today - 0.5) }}
            >
              {columns[columns.length - 1].dateText}
            </span>
          )}
        <span
          className={cx(
            "schematic-credit-burndown__axis-label",
            endWarn && "schematic-credit-burndown__axis-label--warning",
          )}
        >
          {endText}
        </span>
      </div>
      <div aria-live="polite" className="schematic-hidden">
        {announced}
      </div>
      {/* Hidden by its wrapper: Firefox draws a table's caption outside the
          table box, so hiding the table itself leaves the caption showing. */}
      <div className="schematic-hidden">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{t("creditBurndownColumnDate")}</th>
              {heads.map((head) => (
                <th key={head.id} scope="col">
                  {head.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {columns.map((column) => (
              <tr key={column.key}>
                <th scope="row">{column.dateText}</th>
                {heads.map((head) => (
                  <td key={head.id}>
                    {column.lines.find((line) => line.id === head.id)?.value ??
                      ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

function AddCredits({
  label,
  onAddCredits,
  target,
  url,
}: {
  label: string;
  onAddCredits?: () => void;
  target?: string;
  url?: string;
}) {
  if (onAddCredits !== undefined) {
    return (
      <button
        className="schematic-link-button schematic-credit-burndown__add"
        type="button"
        onClick={onAddCredits}
      >
        {label}
      </button>
    );
  }
  if (url === undefined) {
    return null;
  }
  return (
    <a
      className="schematic-link-button schematic-credit-burndown__add"
      href={url}
      rel={target === "_blank" ? "noreferrer" : undefined}
      target={target}
    >
      {label}
    </a>
  );
}

function BurndownSkeleton({ showHeader }: { showHeader: boolean }) {
  return (
    <div className="schematic-skeleton">
      {showHeader && <div className="schematic-skeleton__heading" />}
      <div className="schematic-skeleton__cell schematic-credit-burndown__skeleton-plot" />
    </div>
  );
}

/** Below this width the plot keeps most of its axis for history. */
const NARROW_PX = 384;

/** A ref for the chart's box, and whether that box is narrow. */
function useNarrow(): [React.RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (node === null || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      setNarrow(entry.contentRect.width < NARROW_PX);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, narrow];
}

/**
 * The axis past today: none without the forecast, and at most a quarter of
 * the axis on a narrow plot, so the history keeps the width.
 */
function axisFor(
  view: CreditBurndownView | FeatureBurndownView,
  showForecast: boolean,
  narrow: boolean,
  locale: string,
): { endText: string; endWarn: boolean; extraDays: number } {
  const last = view.days[view.days.length - 1];
  if (!showForecast) {
    return { endText: last?.dateText ?? "", endWarn: false, extraDays: 0 };
  }
  return narrow
    ? capBurndownReach(view, Math.ceil(view.days.length / 3), locale)
    : {
        endText: view.endText,
        endWarn: view.endWarn,
        extraDays: view.extraDays,
      };
}

function slotClass(one: BurndownSeries): string {
  return one.other ? "other" : (SLOT_CLASS[one.slot] ?? "other");
}

interface LineScale {
  bottom: number;
  top: number;
}

/** The y of `value` on a 0–100 plot, 0 at the top. */
function yOf(value: number, { bottom, top }: LineScale): number {
  return 100 - ((Math.max(bottom, value) - bottom) / (top - bottom)) * 100;
}

/** The line's scale: its highest point a little under the top, for its label. */
function lineScale(min: number, max: number): LineScale {
  const span = max - min;
  return span > 0
    ? { bottom: min, top: max + span * 0.15 }
    : { bottom: min, top: min + 1 };
}

/** What the element reads, for `fetchBillingData` on a server-rendered page. */
CreditBurndown.resources = ["creditBalances", "featureUsage"] as const;

export default CreditBurndown;
