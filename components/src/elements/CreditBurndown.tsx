import {
  useCreditBalances,
  useFeatureUsage,
  useUsageHistory,
  type UsageHistoryPeriod,
} from "@schematichq/schematic-react";
import { useId, useMemo, useState } from "react";

import {
  StatusFrame,
  cx,
  useResolvedLocale,
  useTranslator,
  type ElementProps,
  type HeadingLevel,
} from "./common";
import {
  deriveCreditBurndown,
  deriveFeatureBurndown,
  featureName,
  httpStatus,
  type BurndownGroupBy,
  type BurndownSeries,
  type CreditBurndownView,
  type FeatureBurndownView,
} from "./model";
import type { Translator } from "./strings";

interface CreditBurndownCommonProps extends ElementProps {
  /** `billing` (the default), `30d` or `7d`. */
  period?: UsageHistoryPeriod;
  /**
   * For a credit, each day's draws split by feature (`feature`, the default)
   * or as one bar (`none`). A feature's days are never split.
   */
  groupBy?: BurndownGroupBy;
  /** A credit's projected run-out from its last seven days. Default true. */
  showForecast?: boolean;
  /** The key to the feature colours, when a day is split. Default true. */
  showLegend?: boolean;
  /** The heading, with the credit or feature named beside it. Default true. */
  showHeader?: boolean;
  /** Heading level, so the card fits the host's outline. Default 2. */
  headingLevel?: HeadingLevel;
  /**
   * "Add credits", shown when the forecast runs out before the reset, calls
   * this. Without it or `addCreditsUrl` there is no link.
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
 * Credit mode plots the balance above and each day's draws below, on axes
 * of their own, and projects the balance to zero at the last seven days'
 * mean. Feature mode plots the period total against the limit above and
 * each day's usage below. A credit kept on the billing provider's ledger
 * has no history here and renders nothing.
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
  period,
  showForecast = true,
  ...rest
}: CreditBurndownCommonProps & { creditId: string }) {
  const handle = useUsageHistory({ credit: creditId, period });
  const { data: balances } = useCreditBalances();
  const locale = useResolvedLocale(rest.locale);
  const t = useTranslator(rest.strings, rest.locale);

  const view = useMemo(
    () =>
      handle.data === undefined || handle.data.external
        ? undefined
        : deriveCreditBurndown(handle.data, { groupBy, locale }),
    [groupBy, handle.data, locale],
  );
  const balance = balances?.find((entry) => entry.creditId === creditId);

  if (handle.data?.external === true && handle.error === undefined) {
    return null;
  }

  return (
    <Frame
      {...rest}
      error={handle.error}
      hasData={view !== undefined}
      isPending={handle.isPending}
      name={
        balance === undefined
          ? undefined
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
      onRetry={handle.refetch}
      t={t}
      title={t("creditBurndownHeader")}
    >
      {view !== undefined && (
        <CreditChart {...rest} showForecast={showForecast} t={t} view={view} />
      )}
    </Frame>
  );
}

function FeatureMode({
  featureId,
  period,
  ...rest
}: CreditBurndownCommonProps & { featureId: string }) {
  const handle = useUsageHistory({ feature: featureId, period });
  const { data: features } = useFeatureUsage();
  const locale = useResolvedLocale(rest.locale);
  const t = useTranslator(rest.strings, rest.locale);

  const view = useMemo(
    () =>
      handle.data === undefined
        ? undefined
        : deriveFeatureBurndown(handle.data, { locale }),
    [handle.data, locale],
  );
  const feature = features?.find((entry) => entry.featureId === featureId);

  return (
    <Frame
      {...rest}
      error={handle.error}
      hasData={view !== undefined}
      isPending={handle.isPending}
      name={feature?.featureName}
      onRetry={handle.refetch}
      t={t}
      title={t("creditBurndownFeatureHeader")}
    >
      {view !== undefined && <FeatureChart t={t} view={view} />}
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
  name,
  onRetry,
  showHeader = true,
  t,
  title,
}: CreditBurndownCommonProps & {
  children: React.ReactNode;
  error: Error | undefined;
  hasData: boolean;
  isPending: boolean;
  name: string | undefined;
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
          {name !== undefined && (
            <span className="schematic-muted schematic-small schematic-credit-burndown__name">
              {name}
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
  lines: { label: string; value: string; slot?: string }[];
}

function CreditChart({
  addCreditsTarget,
  addCreditsUrl,
  onAddCredits,
  showForecast,
  showLegend = true,
  t,
  view,
}: CreditBurndownCommonProps & {
  showForecast: boolean;
  t: Translator;
  view: CreditBurndownView;
}) {
  const { days, extraDays, forecast, series } = view;
  const slots = days.length + extraDays;
  const balanceTop = niceTop(view.maxBalance);
  const barTop = niceTop(view.maxConsumed);
  const seriesName = (one: BurndownSeries): string =>
    one.name ?? t(one.other ? "creditBurndownOther" : "creditBurndownTotal");
  const byKey = new Map(series.map((one) => [one.key, one]));

  const balancePoints = [
    `0,${yOf(view.openingBalance, balanceTop)}`,
    ...days.map((day, i) => `${i + 0.5},${yOf(day.balance, balanceTop)}`),
  ].join(" ");

  let forecastPoints: string | undefined;
  if (showForecast && forecast?.kind === "runsOut" && days.length > 0) {
    const last = days.length - 0.5;
    const span = Math.min(forecast.daysLeft, slots - last);
    const end =
      (days[days.length - 1]?.balance ?? 0) - forecast.ratePerDay * span;
    forecastPoints = `${last},${yOf(days[days.length - 1]?.balance ?? 0, balanceTop)} ${last + span},${yOf(Math.max(0, end), balanceTop)}`;
  }

  const columns: Column[] = days.map((day) => ({
    dateText: day.dateText,
    lines: [
      { label: t("creditBurndownBalance"), value: day.balanceText },
      { label: t("creditBurndownUsedPerDay"), value: day.consumedText },
      ...(series.length > 1
        ? day.segments.map((segment) => {
            const one = byKey.get(segment.seriesKey);
            return {
              label: one === undefined ? "" : seriesName(one),
              slot: one === undefined ? undefined : slotClass(one),
              value: segment.amountText,
            };
          })
        : []),
    ],
  }));

  const warn =
    showForecast &&
    (forecast?.kind === "depleted" ||
      (forecast?.kind === "runsOut" && forecast.beforeReset));

  return (
    <>
      <Plot
        columns={columns}
        endText={view.resetText ?? days[days.length - 1]?.dateText ?? ""}
        extraDays={extraDays}
        lower={{
          label: t("creditBurndownUsedPerDay"),
          top: barTop,
          content: days.map((day, i) => {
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
                  width={0.7}
                  x={i + 0.15}
                  y={100 - base}
                />
              );
            });
          }),
        }}
        startText={days[0]?.dateText ?? ""}
        t={t}
        upper={{
          label: t("creditBurndownBalance"),
          top: balanceTop,
          content: (
            <>
              <polyline
                className="schematic-credit-burndown__line"
                points={balancePoints}
              />
              {forecastPoints !== undefined && (
                <polyline
                  className="schematic-credit-burndown__forecast"
                  points={forecastPoints}
                />
              )}
            </>
          ),
        }}
      />
      {showLegend && series.length > 1 && (
        <ul className="schematic-credit-burndown__legend">
          {series.map((one) => (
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
        </ul>
      )}
      {view.empty ? (
        <p className="schematic-muted schematic-small schematic-credit-burndown__caption">
          {t("creditBurndownEmpty")}
        </p>
      ) : (
        showForecast &&
        forecast !== null && (
          <div
            className={cx(
              "schematic-small",
              "schematic-credit-burndown__caption",
              warn && "schematic-credit-burndown__caption--warning",
            )}
          >
            <p className="schematic-credit-burndown__forecast-text">
              {forecast.kind === "depleted"
                ? t("creditBurndownDepleted")
                : forecast.beforeReset
                  ? t("creditBurndownForecastBeforeReset", {
                      date: forecast.zeroText,
                      reset: view.resetText,
                    })
                  : view.resetText !== undefined
                    ? t("creditBurndownForecastAfterReset", {
                        reset: view.resetText,
                      })
                    : t("creditBurndownForecast", { date: forecast.zeroText })}
              {warn && (
                <AddCredits
                  label={t("creditBurndownAddCredits")}
                  onAddCredits={onAddCredits}
                  target={addCreditsTarget}
                  url={addCreditsUrl}
                />
              )}
            </p>
            {forecast.kind === "runsOut" && (
              <p className="schematic-muted schematic-credit-burndown__note">
                {t("creditBurndownForecastNote", { rate: forecast.rateText })}
              </p>
            )}
          </div>
        )
      )}
    </>
  );
}

function FeatureChart({
  t,
  view,
}: {
  t: Translator;
  view: FeatureBurndownView;
}) {
  const { days, extraDays } = view;
  const totalTop = niceTop(view.maxTotal);
  const usageTop = niceTop(view.maxUsage);
  const points = days
    .map((day, i) => `${i + 0.5},${yOf(day.periodToDate, totalTop)}`)
    .join(" ");
  const columns: Column[] = days.map((day) => ({
    dateText: day.dateText,
    lines: [
      { label: t("creditBurndownPeriodTotal"), value: day.periodToDateText },
      { label: t("creditBurndownUsedPerDay"), value: day.usageText },
    ],
  }));
  const slots = days.length + extraDays;

  return (
    <>
      <Plot
        columns={columns}
        endText={view.resetText ?? days[days.length - 1]?.dateText ?? ""}
        extraDays={extraDays}
        lower={{
          label: t("creditBurndownUsedPerDay"),
          top: usageTop,
          content: days.map((day, i) => {
            const height = (day.usage / usageTop) * 100;
            return (
              <rect
                className="schematic-credit-burndown__bar schematic-credit-burndown__bar--a"
                height={height}
                key={day.date.getTime()}
                width={0.7}
                x={i + 0.15}
                y={100 - height}
              />
            );
          }),
        }}
        startText={days[0]?.dateText ?? ""}
        t={t}
        upper={{
          label: t("creditBurndownPeriodTotal"),
          top: totalTop,
          content: (
            <>
              {view.limit !== undefined && (
                <line
                  className={cx(
                    "schematic-credit-burndown__limit",
                    view.overLimit &&
                      "schematic-credit-burndown__limit--reached",
                  )}
                  x1={0}
                  x2={slots}
                  y1={yOf(view.limit, totalTop)}
                  y2={yOf(view.limit, totalTop)}
                />
              )}
              <polyline
                className="schematic-credit-burndown__line"
                points={points}
              />
            </>
          ),
        }}
      />
      <div
        className={cx(
          "schematic-small",
          "schematic-credit-burndown__caption",
          view.overLimit && "schematic-credit-burndown__caption--warning",
        )}
      >
        <p className="schematic-credit-burndown__forecast-text">
          {view.empty
            ? t("creditBurndownEmpty")
            : view.limitText === undefined
              ? t("creditBurndownFeatureUsedUnlimited", { used: view.usedText })
              : t("creditBurndownFeatureUsed", {
                  limit: view.limitText,
                  used: view.usedText,
                })}
          {view.overLimit && ` · ${t("creditBurndownLimitReached")}`}
        </p>
        {view.resetText !== undefined && (
          <p className="schematic-muted schematic-credit-burndown__note">
            {t("creditBurndownResets", { date: view.resetText })}
          </p>
        )}
      </div>
    </>
  );
}

interface Panel {
  content: React.ReactNode;
  label: string;
  top: number;
}

/**
 * Two plots on one day axis, each with its own scale: values of different
 * size never share an axis. Each day is one unit wide, and the plot is
 * stretched to the card, so strokes are kept from stretching with it.
 */
function Plot({
  columns,
  endText,
  extraDays,
  lower,
  startText,
  t,
  upper,
}: {
  columns: Column[];
  endText: string;
  extraDays: number;
  lower: Panel;
  startText: string;
  t: Translator;
  upper: Panel;
}) {
  const [active, setActive] = useState<number | undefined>(undefined);
  const tipId = useId();
  const slots = Math.max(1, columns.length + extraDays);
  const today = columns.length;
  const shown = active === undefined ? undefined : columns[active];
  const label = t("creditBurndownChartLabel", {
    end: endText,
    start: startText,
  });

  const panel = (part: Panel, kind: "upper" | "lower") => (
    <div className="schematic-credit-burndown__panel">
      <span className="schematic-muted schematic-small schematic-credit-burndown__panel-label">
        {part.label}
      </span>
      <svg
        aria-hidden="true"
        className={`schematic-credit-burndown__plot schematic-credit-burndown__plot--${kind}`}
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
        {extraDays > 0 && (
          <line
            className="schematic-credit-burndown__today"
            x1={today}
            x2={today}
            y1={0}
            y2={100}
          />
        )}
        {part.content}
      </svg>
    </div>
  );

  return (
    <figure className="schematic-credit-burndown__figure">
      <div
        aria-describedby={shown === undefined ? undefined : tipId}
        aria-label={label}
        className="schematic-credit-burndown__chart"
        role="group"
        tabIndex={0}
        onBlur={() => setActive(undefined)}
        onFocus={() => setActive(columns.length - 1)}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            const step = event.key === "ArrowLeft" ? -1 : 1;
            setActive((at) =>
              Math.min(
                columns.length - 1,
                Math.max(0, (at ?? columns.length - 1) + step),
              ),
            );
          }
        }}
        onMouseLeave={() => setActive(undefined)}
        onMouseMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          if (box.width === 0) {
            return;
          }
          const at = Math.floor(
            ((event.clientX - box.left) / box.width) * slots,
          );
          setActive(at >= 0 && at < columns.length ? at : undefined);
        }}
      >
        {panel(upper, "upper")}
        {panel(lower, "lower")}
        {shown !== undefined && active !== undefined && (
          <div
            className={cx(
              "schematic-credit-burndown__tooltip",
              (active + 0.5) / slots > 0.5 &&
                "schematic-credit-burndown__tooltip--start",
            )}
            id={tipId}
            role="tooltip"
            style={{
              insetInlineStart: `${((active + 0.5) / slots) * 100}%`,
            }}
          >
            <span className="schematic-credit-burndown__tooltip-date">
              {shown.dateText}
            </span>
            {shown.lines.map((line) => (
              <span
                className="schematic-credit-burndown__tooltip-line"
                key={line.label}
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
      >
        <span>{startText}</span>
        {extraDays > 0 && (
          <span
            className="schematic-credit-burndown__axis-today"
            style={{ insetInlineStart: `${(today / slots) * 100}%` }}
          >
            {t("creditBurndownToday")}
          </span>
        )}
        <span>{endText}</span>
      </div>
      <table className="schematic-hidden">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">{t("creditBurndownColumnDate")}</th>
            {columns[0]?.lines.map((line) => (
              <th key={line.label} scope="col">
                {line.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {columns.map((column) => (
            <tr key={column.dateText}>
              <th scope="row">{column.dateText}</th>
              {columns[0]?.lines.map((head) => (
                <td key={head.label}>
                  {column.lines.find((line) => line.label === head.label)
                    ?.value ?? ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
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
      <div className="schematic-skeleton__cell schematic-credit-burndown__skeleton-bars" />
    </div>
  );
}

function slotClass(one: BurndownSeries): string {
  return one.other ? "other" : (SLOT_CLASS[one.slot] ?? "other");
}

/** The y of `value` on a 0–100 plot whose top is `top`, 0 at the top. */
function yOf(value: number, top: number): number {
  return 100 - (Math.max(0, value) / top) * 100;
}

/** A round axis top a little above `max`: 1, 2 or 5 times a power of ten. */
function niceTop(max: number): number {
  if (!(max > 0)) {
    return 1;
  }
  const power = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 5, 10]) {
    if (step * power >= max) {
      return step * power;
    }
  }
  return 10 * power;
}

/** What the element reads, for `fetchBillingData` on a server-rendered page. */
CreditBurndown.resources = ["creditBalances", "featureUsage"] as const;

export default CreditBurndown;
