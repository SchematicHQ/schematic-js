import {
  useCreditBalances,
  useCreditSpendPolicies,
} from "@schematichq/schematic-react";
import { Fragment, useEffect, useMemo, useState } from "react";

import {
  Tooltip,
  cx,
  isDevelopment,
  useHydrated,
  useResolvedLocale,
  useTranslator,
  type ElementProps,
} from "./common";
import {
  creditUnits,
  deriveBalanceBadge,
  formatDate,
  formatDateTime,
  formatResetExact,
  httpStatus,
  isHeld,
  isWithinDay,
  type BalanceBadgeCap,
  type BalanceBadgePeriod,
  type BalanceBadgeTone,
  type BalanceBadgeView,
} from "./model";
import type { StringKey, Translator } from "./strings";

export interface BalanceBadgeProps extends ElementProps {
  /** The credit to show; the company's only credit when absent. */
  creditId?: string;
  /** Where the badge links. Ignored when `onClick` is set. */
  href?: string;
  /** `target` for `href`. */
  target?: string;
  onClick?: () => void;
  /** The meter. Default true. */
  showMeter?: boolean;
  /** When the balance or limit resets. Default true. */
  showReset?: boolean;
  /** Percent used that turns the badge amber. Default 80. */
  warnAt?: number;
  /**
   * The viewer's user id, so their own spend limits count. Without it only
   * the company's limits do.
   */
  userId?: string;
}

const LIMIT_REACHED: Record<BalanceBadgePeriod, StringKey> = {
  hourly: "balanceBadgeLimitReachedHourly",
  daily: "balanceBadgeLimitReachedDaily",
  weekly: "balanceBadgeLimitReachedWeekly",
  monthly: "balanceBadgeLimitReachedMonthly",
};

const PERIOD: Record<BalanceBadgePeriod, StringKey> = {
  hourly: "balanceBadgePeriodHourly",
  daily: "balanceBadgePeriodDaily",
  weekly: "balanceBadgePeriodWeekly",
  monthly: "balanceBadgePeriodMonthly",
};

const METER_TONE: Record<BalanceBadgeTone, string | undefined> = {
  ok: undefined,
  warning: "schematic-meter--warning",
  blocked: "schematic-meter--over",
};

/**
 * One credit's balance as a pill for the app shell: what is left, a meter,
 * and when it resets, turning amber near a limit and red at one. A spend
 * limit on the company, or on the viewer when `userId` is set, counts when
 * it is tighter than the balance. Renders nothing without a credit, or when
 * the balance cannot be read; without spend limits it shows the balance.
 */
export function BalanceBadge({
  className,
  creditId,
  href,
  locale: localeProp,
  onClick,
  showMeter = true,
  showReset = true,
  strings,
  target,
  userId,
  warnAt,
}: BalanceBadgeProps) {
  const { data: balances, error, isPending } = useCreditBalances();
  const spendPolicies = useCreditSpendPolicies(
    creditId === undefined ? undefined : { credits: [creditId] },
  );
  const locale = useResolvedLocale(localeProp);
  const t = useTranslator(strings, localeProp);
  const hydrated = useHydrated();

  const policiesStatus = httpStatus(spendPolicies.error);
  const policiesSettled =
    spendPolicies.data !== undefined || spendPolicies.error !== undefined;
  // 403 and 404 mean the account has no spend limits; anything else means
  // they exist but couldn't be read.
  const policiesFailed =
    spendPolicies.data === undefined &&
    spendPolicies.error !== undefined &&
    policiesStatus !== 403 &&
    policiesStatus !== 404;
  const policies = spendPolicies.data;

  const view = useMemo(
    () =>
      balances === undefined || !policiesSettled
        ? undefined
        : deriveBalanceBadge(balances, {
            creditId,
            locale,
            policies,
            userId,
            warnAt,
          }),
    [balances, creditId, locale, policies, policiesSettled, userId, warnAt],
  );

  // Taken at mount: the pill shows absolute times, so nothing needs to tick.
  const [now] = useState(() => new Date());

  useDevWarnings(balances, creditId, error);

  if (balances === undefined || !policiesSettled) {
    if (balances === undefined && (!isPending || error !== undefined)) {
      return null;
    }
    return (
      <span
        aria-busy="true"
        className={cx("schematic-balance-badge", className)}
        data-state="pending"
      >
        <span className="schematic-hidden">{t("balanceBadgeLoading")}</span>
        <span
          aria-hidden="true"
          className="schematic-cta schematic-cta--small schematic-cta--ghost schematic-balance-badge__pill"
        >
          <span className="schematic-skeleton">
            <span className="schematic-skeleton__cell" data-column="badge" />
          </span>
        </span>
      </span>
    );
  }
  if (view === null || view === undefined) {
    return null;
  }

  const reset = showReset && hydrated ? resetText(view, now, locale, t) : null;
  const content = (
    <>
      <span
        className={cx(
          "schematic-balance-badge__amount",
          view.tone === "blocked" && "schematic-error",
        )}
      >
        {primaryText(view, locale, t)}
      </span>
      {showMeter && (
        <>
          {" "}
          <span
            aria-hidden="true"
            className={cx(
              "schematic-meter",
              "schematic-balance-badge__meter",
              METER_TONE[view.tone],
            )}
          >
            <span
              className="schematic-meter__fill"
              style={{ width: `${view.percent}%` }}
            />
          </span>
          <span className="schematic-hidden">{meterText(view, t)}</span>
        </>
      )}
      {reset !== null && (
        <>
          {" "}
          <span className="schematic-muted schematic-small schematic-balance-badge__reset">
            {reset}
          </span>
        </>
      )}
    </>
  );

  const pill = (describedBy: string) => {
    const pillClass =
      "schematic-cta schematic-cta--small schematic-cta--ghost schematic-balance-badge__pill";
    return onClick !== undefined ? (
      <button
        aria-describedby={describedBy}
        className={pillClass}
        type="button"
        onClick={onClick}
      >
        {content}
      </button>
    ) : href !== undefined ? (
      <a
        aria-describedby={describedBy}
        className={pillClass}
        href={href}
        target={target}
      >
        {content}
      </a>
    ) : (
      <span
        aria-describedby={describedBy}
        className={cx(pillClass, "schematic-balance-badge__pill--static")}
        tabIndex={0}
      >
        {content}
      </span>
    );
  };

  const lines = tooltipLines(view, now, locale, t, hydrated);
  if (policiesFailed) {
    lines.push(t("balanceBadgeLimitsError"));
  }

  return (
    <span
      className={cx("schematic-balance-badge", className)}
      data-state="ready"
      data-tone={view.tone}
    >
      <Tooltip placement="bottom" trigger={pill}>
        {lines.map((line, index) => (
          <Fragment key={index}>
            {index > 0 && <br />}
            {line}
          </Fragment>
        ))}
      </Tooltip>
    </span>
  );
}

function primaryText(
  view: BalanceBadgeView,
  locale: string,
  t: Translator,
): string {
  if (view.tone === "blocked") {
    switch (view.constraint.kind) {
      case "cap":
        return t(LIMIT_REACHED[view.constraint.cap.period]);
      case "overage":
        return t("balanceBadgeOverageReached");
      default:
        return t("balanceBadgeOutOf", {
          units: creditUnits(view.source, 0, locale),
        });
    }
  }
  return view.overage?.extra == null
    ? t("balanceBadgeAmount", view.remaining)
    : t("balanceBadgeExtraUsed", view.overage.extra);
}

function meterText(view: BalanceBadgeView, t: Translator): string {
  const percent = String(view.percent);
  switch (view.constraint.kind) {
    case "cap":
      return t("balanceBadgeMeterLimit", {
        percent,
        period: t(PERIOD[view.constraint.cap.period]),
      });
    case "overage":
      return view.overage?.limit == null
        ? t("balanceBadgeMeterUsed", { percent })
        : t("balanceBadgeMeterOverage", { percent });
    default:
      return t("balanceBadgeMeterUsed", { percent });
  }
}

function resetText(
  view: BalanceBadgeView,
  now: Date,
  locale: string,
  t: Translator,
): string | null {
  const at = view.resetsAt;
  if (at === null) {
    return null;
  }
  const date = formatDate(at, locale, { month: "short", year: undefined });
  if (view.tone === "blocked") {
    return isWithinDay(at, now)
      ? t("balanceBadgeUnlocksAt", {
          time: formatDateTime(at, locale, { timeOnly: true }),
        })
      : t("balanceBadgeUnlocksOn", { date });
  }
  return isWithinDay(at, now)
    ? t("balanceBadgeResetsAt", {
        time: formatDateTime(at, locale, { timeOnly: true }),
      })
    : t("balanceBadgeResetsOn", { date });
}

function tooltipLines(
  view: BalanceBadgeView,
  now: Date,
  locale: string,
  t: Translator,
  hydrated: boolean,
): string[] {
  const reset = (text: string, at: Date | null) =>
    hydrated ? withReset(text, at, now, locale, t) : text;
  const lines = [
    reset(
      t("balanceBadgeLeft", {
        remaining: view.remaining.amount,
        total: view.total,
        units: creditUnits(view.source, view.source.total, locale),
      }),
      view.balanceResetsAt,
    ),
  ];
  if (view.overage?.extra != null) {
    lines.push(
      view.overage.limit === null
        ? t("balanceBadgeOverageNoLimit", view.overage.extra)
        : t("balanceBadgeOverage", {
            ...view.overage.extra,
            limit: view.overage.limit,
          }),
    );
  }
  for (const cap of view.caps) {
    lines.push(reset(capText(cap, t), cap.resetsAt));
  }
  if (view.perUse !== null) {
    lines.push(
      t("balanceBadgePerUse", {
        limit: view.perUse.amount,
        units: view.perUse.units,
      }),
    );
  }
  return lines;
}

function capText(cap: BalanceBadgeCap, t: Translator): string {
  return t(
    cap.scope === "user" ? "balanceBadgeLimitUser" : "balanceBadgeLimitCompany",
    {
      consumed: cap.consumed,
      limit: cap.limit,
      period: t(PERIOD[cap.period]),
    },
  );
}

function withReset(
  text: string,
  at: Date | null,
  now: Date,
  locale: string,
  t: Translator,
): string {
  return at === null
    ? text
    : `${text} ${t("balanceBadgeResetsExact", {
        dateTime: formatResetExact(at, now, locale),
      })}`;
}

function useDevWarnings(
  balances: ReturnType<typeof useCreditBalances>["data"],
  creditId: string | undefined,
  error: Error | undefined,
): void {
  const ambiguous =
    balances !== undefined &&
    creditId === undefined &&
    balances.filter(isHeld).length > 1;
  const named =
    balances === undefined || creditId === undefined
      ? undefined
      : (balances.find((b) => b.creditId === creditId) ?? null);
  const missing = named === null;
  const unheld = named !== undefined && named !== null && !isHeld(named);
  useEffect(() => {
    if (!isDevelopment) {
      return;
    }
    if (ambiguous) {
      console.warn(
        "Schematic: BalanceBadge renders nothing: the company holds several credits; pass `creditId`.",
      );
    }
    if (missing) {
      console.warn(
        `Schematic: BalanceBadge renders nothing: the company has no credit "${creditId}".`,
      );
    }
    if (unheld) {
      console.warn(
        `Schematic: BalanceBadge renders nothing: the company holds no grant of credit "${creditId}".`,
      );
    }
  }, [ambiguous, creditId, missing, unheld]);
  useEffect(() => {
    if (isDevelopment && error !== undefined && balances === undefined) {
      console.error("Schematic: BalanceBadge could not read credits.", error);
    }
  }, [balances, error]);
}

/** What the element reads, for `fetchBillingData` on a server-rendered page. */
BalanceBadge.resources = ["creditBalances", "spendPolicies"] as const;

export default BalanceBadge;
