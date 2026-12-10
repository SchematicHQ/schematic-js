import {
  useOverageLimit,
  type CreditOverdraft,
} from "@schematichq/schematic-react";
import { useEffect, useId, useMemo, useRef, useState, type Ref } from "react";

import {
  StatusFrame,
  cx,
  isDevelopment,
  useResolvedLocale,
  useTranslator,
  type ElementProps,
  type HeadingLevel,
} from "./common";
import {
  OVERAGE_LIMIT_CEILING,
  deriveOverageLimit,
  formatCredits,
  httpStatus,
  isRefusal,
  overageLimitInputText,
  overageMoney,
  serverMessage,
  validateOverageLimit,
  type OverageLimitInputError,
  type OverageLimitResetTarget,
  type OverageLimitSource,
  type OverageLimitTone,
  type OverageLimitView,
} from "./model";
import type { StringKey, Translator } from "./strings";

export interface OverageLimitProps extends ElementProps {
  /** The credit to show; the company's only credit with an overage limit when absent. */
  creditId?: string;
  /** Change and reset, where the plan allows them. Default true. */
  allowEdit?: boolean;
  /** The meter and the extra credits used. Default true. */
  showUsage?: boolean;
  /** Percent of the limit used that turns the card amber. Default 80. */
  warnAt?: number;
  /** Heading level, so the card fits the host's outline. Default 2. */
  headingLevel?: HeadingLevel;
  /** Called once a new limit, a reset or turning overages on or off has saved. */
  onSaved?: () => void;
}

const SOURCE_KEY: Record<OverageLimitSource, StringKey> = {
  company: "overageLimitSourceCompany",
  contract: "overageLimitSourceContract",
  plan: "overageLimitSourcePlan",
  planDefault: "overageLimitSourcePlanDefault",
  provider: "overageLimitSourceProvider",
};

// A company's own limit can outlive the account letting it change one.
const LOCKED_NOTE_KEY: Record<OverageLimitSource, StringKey> = {
  company: "overageLimitCantChange",
  contract: "overageLimitContractSets",
  plan: "overageLimitPlanSets",
  planDefault: "overageLimitPlanSets",
  provider: "overageLimitProviderSets",
};

const METER_TONE: Record<OverageLimitTone, string | undefined> = {
  ok: undefined,
  warning: "schematic-meter--warning",
  blocked: "schematic-meter--over",
};

const INPUT_ERROR_KEY: Record<OverageLimitInputError, StringKey> = {
  aboveMax: "overageLimitAboveMax",
  invalid: "overageLimitInvalid",
};

const CARD_RESET_KEY: Record<OverageLimitResetTarget, StringKey> = {
  none: "overageLimitRemove",
  plan: "overageLimitReset",
  provider: "overageLimitResetProvider",
};

const FORM_RESET_KEY: Record<OverageLimitResetTarget, StringKey> = {
  none: "overageLimitRemove",
  plan: "overageLimitUsePlanDefault",
  provider: "overageLimitUseProvider",
};

type Write = "save" | "reset" | "toggle";

const WRITE_ERROR_KEY: Record<Write, StringKey> = {
  reset: "overageLimitResetError",
  save: "overageLimitSaveError",
  toggle: "overageLimitToggleError",
};

/**
 * How far past zero a credit the plan bills in arrears may go before usage
 * pauses: the limit in force, what it would cost, and the extra usage not yet
 * paid for, turning amber near the limit and red at it. Where the
 * plan allows, the company changes the limit in place or returns it to the
 * plan's default.
 *
 * Renders nothing for a company with no such credit, or with several and
 * no `creditId`.
 */
export function OverageLimit({
  allowEdit = true,
  className,
  creditId,
  headingLevel = 2,
  locale: localeProp,
  onSaved,
  showUsage = true,
  strings,
  warnAt,
}: OverageLimitProps) {
  const {
    ambiguous,
    canWrite,
    data,
    error,
    isMutating,
    isPending,
    mutationError,
    refetch,
    reset,
    save,
  } = useOverageLimit({ creditId });
  const locale = useResolvedLocale(localeProp);
  const t = useTranslator(strings, localeProp);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [lastWrite, setLastWrite] = useState<Write | null>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const [settled, setSettled] = useState(0);

  const view = useMemo(
    () =>
      data === undefined || data === null
        ? undefined
        : deriveOverageLimit(data, {
            allowEdit: allowEdit && canWrite,
            locale,
            warnAt,
          }),
    [allowEdit, canWrite, data, locale, warnAt],
  );

  // The form's text is formatted for one locale, so a new locale restarts it.
  const editKey =
    view?.editable || view?.canTogglePostpaid
      ? `${view.creditId} ${locale}`
      : undefined;
  const [editedKey, setEditedKey] = useState(editKey);
  if (editKey !== editedKey) {
    setEditedKey(editKey);
    setEditing(false);
    setConfirming(false);
    if (!isMutating) {
      setLastWrite(null);
    }
  }

  useEffect(() => {
    const focusLost =
      document.activeElement === null ||
      document.activeElement === document.body;
    if (settled > 0 && focusLost) {
      editRef.current?.focus();
    }
  }, [settled]);

  useEffect(() => {
    if (isDevelopment && ambiguous) {
      console.warn(
        "Schematic: OverageLimit renders nothing: several credits have an overage limit; pass `creditId`.",
      );
    }
  }, [ambiguous]);

  if (
    data === null ||
    (data === undefined && !isPending && error === undefined)
  ) {
    return null;
  }

  const write = async (kind: Write, action: () => Promise<void>) => {
    setLastWrite(kind);
    try {
      await action();
    } catch (cause) {
      if (cause instanceof Error && isRefusal(cause)) {
        refetch();
      }
      return;
    }
    setEditing(false);
    setConfirming(false);
    setLastWrite(null);
    setSettled((count) => count + 1);
    onSaved?.();
  };

  const turnOff = () =>
    void write("toggle", () => save({ postpaidEnabled: false }));
  const onToggle = () => {
    if (view === undefined) {
      return;
    }
    setLastWrite(null);
    if (confirming) {
      setConfirming(false);
    } else if (!view.postpaidEnabled) {
      void write("toggle", () => save({ postpaidEnabled: true }));
    } else if (view.hasUsage) {
      setEditing(false);
      setConfirming(true);
    } else {
      turnOff();
    }
  };

  const writeError =
    lastWrite === null || mutationError === undefined
      ? undefined
      : (serverMessage(mutationError) ?? t(WRITE_ERROR_KEY[lastWrite]));

  const unavailable = view === undefined && httpStatus(error) === 404;
  const errorMessage =
    error === undefined
      ? undefined
      : unavailable
        ? t("overageLimitUnavailable")
        : t("overageLimitError");

  const Heading = `h${headingLevel}` as const;

  return (
    <StatusFrame
      className={cx("schematic-card", "schematic-overage-limit", className)}
      error={error}
      errorMessage={errorMessage}
      hasData={view !== undefined}
      isPending={isPending}
      loadingLabel={t("overageLimitLoading")}
      onRetry={refetch}
      retryText={t("retry")}
      skeleton={<OverageLimitSkeleton />}
    >
      {view !== undefined && data !== undefined && (
        <>
          <div className="schematic-header">
            <Heading className="schematic-header__title">
              {t("overageLimitHeader")}
            </Heading>
            {view.canTogglePostpaid && (
              <button
                aria-checked={view.postpaidEnabled}
                aria-label={t("overageLimitSwitch")}
                className="schematic-overage-limit__switch"
                disabled={isMutating}
                role="switch"
                type="button"
                onClick={onToggle}
              />
            )}
          </div>
          <div className="schematic-row">
            <span className="schematic-row__label schematic-overage-limit__credit">
              {view.name}
            </span>
            {view.rate !== null && (
              <span className="schematic-muted schematic-row__value schematic-overage-limit__rate">
                {t("overageLimitRate", { rate: view.rate, unit: view.unit })}
              </span>
            )}
          </div>
          {confirming ? (
            <Confirm
              error={writeError}
              isMutating={isMutating}
              t={t}
              view={view}
              onCancel={() => {
                setConfirming(false);
                setLastWrite(null);
              }}
              onConfirm={turnOff}
            />
          ) : !view.postpaidEnabled ? (
            <Off error={writeError} t={t} view={view} />
          ) : editing ? (
            <OverageLimitForm
              error={writeError}
              isMutating={isMutating}
              locale={locale}
              overdraft={data.overdraft}
              t={t}
              view={view}
              onCancel={() => {
                setEditing(false);
                setLastWrite(null);
                setSettled((count) => count + 1);
              }}
              onReset={() => void write("reset", reset)}
              onSave={(limit) =>
                void write("save", () => save({ overdraftLimit: limit }))
              }
            />
          ) : (
            <>
              <div className="schematic-overage-limit__summary">
                <p className="schematic-overage-limit__limit">
                  {view.limit === null
                    ? t("overageLimitNoLimit")
                    : t("overageLimitAmount", view.limit)}
                </p>
                <p className="schematic-muted schematic-small schematic-overage-limit__source">
                  {[
                    view.limit === null || view.limit.money === null
                      ? undefined
                      : t("overageLimitAbout", { amount: view.limit.money }),
                    t(SOURCE_KEY[view.source]),
                  ]
                    .filter((part) => part !== undefined)
                    .join(" · ")}
                </p>
              </div>
              {showUsage && view.hasUsage ? (
                <Usage t={t} view={view} />
              ) : (
                <p className="schematic-muted schematic-small schematic-overage-limit__explainer">
                  {t(
                    view.limit === null
                      ? "overageLimitExplainerNoLimit"
                      : "overageLimitExplainer",
                  )}
                </p>
              )}
              <Note t={t} view={view} />
              <Actions
                editRef={editRef}
                isMutating={isMutating}
                showUsage={showUsage}
                t={t}
                view={view}
                onEdit={() => {
                  setLastWrite(null);
                  setEditing(true);
                }}
                onReset={() => void write("reset", reset)}
              />
              {writeError !== undefined && (
                <p
                  className="schematic-status-note schematic-error"
                  role="alert"
                >
                  {writeError}
                </p>
              )}
            </>
          )}
        </>
      )}
    </StatusFrame>
  );
}

function Confirm({
  error,
  isMutating,
  onCancel,
  onConfirm,
  t,
  view,
}: {
  error: string | undefined;
  isMutating: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  t: Translator;
  view: OverageLimitView;
}) {
  const titleId = useId();
  return (
    <div
      aria-labelledby={titleId}
      className="schematic-overage-limit__confirm"
      role="group"
    >
      <p className="schematic-overage-limit__confirm-title" id={titleId}>
        {t("overageLimitConfirmTitle")}
      </p>
      <p className="schematic-small">
        {view.used.money === null
          ? t("overageLimitConfirmBodyNoMoney", view.used)
          : t("overageLimitConfirmBody", {
              ...view.used,
              money: view.used.money,
            })}
      </p>
      <div className="schematic-overage-limit__buttons">
        <button
          className="schematic-cta schematic-cta--small schematic-overage-limit__turn-off"
          disabled={isMutating}
          type="button"
          onClick={onConfirm}
        >
          {t("overageLimitTurnOff")}
        </button>
        <button
          className="schematic-cta schematic-cta--small schematic-cta--ghost schematic-overage-limit__keep-on"
          disabled={isMutating}
          type="button"
          onClick={onCancel}
        >
          {t("overageLimitKeepOn")}
        </button>
      </div>
      {error !== undefined && (
        <p className="schematic-error schematic-small" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Off({
  error,
  t,
  view,
}: {
  error: string | undefined;
  t: Translator;
  view: OverageLimitView;
}) {
  return (
    <div className="schematic-overage-limit__off">
      <p className="schematic-overage-limit__off-title">
        {t("overageLimitOff")}
      </p>
      <p className="schematic-muted schematic-small">
        {t("overageLimitOffExplainer", { unit: view.unit })}
      </p>
      {view.hasUsage && (
        <p className="schematic-small schematic-overage-limit__used">
          {view.used.money === null
            ? t("overageLimitOffBilled", view.used)
            : t("overageLimitOffBilledMoney", {
                ...view.used,
                money: view.used.money,
              })}
        </p>
      )}
      {view.limit !== null && (
        <p className="schematic-muted schematic-small schematic-overage-limit__saved">
          {t("overageLimitOffSaved", view.limit)}
        </p>
      )}
      {error !== undefined && (
        <p className="schematic-status-note schematic-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Usage({ t, view }: { t: Translator; view: OverageLimitView }) {
  return (
    <div className="schematic-overage-limit__usage">
      {view.limit !== null && (
        <div
          aria-label={t("overageLimitUsed", view.used)}
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={view.percent}
          className={cx("schematic-meter", METER_TONE[view.tone])}
          role="meter"
        >
          <div
            className="schematic-meter__fill"
            style={{ width: `${view.percent}%` }}
          />
        </div>
      )}
      <div className="schematic-row schematic-small">
        <span className="schematic-overage-limit__used">
          {[t("overageLimitUsed", view.used), view.used.money]
            .filter((part) => part !== null)
            .join(" · ")}
        </span>
        {view.left !== null && (
          <span
            className={cx(
              "schematic-row__value",
              "schematic-overage-limit__left",
              view.tone === "ok" && "schematic-muted",
              view.tone === "warning" && "schematic-overage-limit__warning",
              view.tone === "blocked" && "schematic-error",
            )}
          >
            {t("overageLimitLeft", { amount: view.left })}
          </span>
        )}
      </div>
    </div>
  );
}

function Note({ t, view }: { t: Translator; view: OverageLimitView }) {
  if (view.tone === "warning" && view.limit !== null) {
    return (
      <p className="schematic-small schematic-overage-limit__note">
        {t("overageLimitWarning", view.limit)}
      </p>
    );
  }
  if (view.tone === "blocked") {
    return (
      <>
        <p className="schematic-error schematic-small schematic-overage-limit__note">
          {t(
            view.canRaise ? "overageLimitBlocked" : "overageLimitBlockedLocked",
          )}
        </p>
        {view.resetsOn !== null && (
          <p className="schematic-muted schematic-small schematic-overage-limit__note">
            {t("overageLimitRenews", { date: view.resetsOn })}
          </p>
        )}
      </>
    );
  }
  if (view.planLocked) {
    return (
      <p className="schematic-muted schematic-small schematic-overage-limit__note">
        {t(LOCKED_NOTE_KEY[view.source])}
      </p>
    );
  }
  return null;
}

function Actions({
  editRef,
  isMutating,
  onEdit,
  onReset,
  showUsage,
  t,
  view,
}: {
  editRef: Ref<HTMLButtonElement>;
  isMutating: boolean;
  onEdit: () => void;
  onReset: () => void;
  showUsage: boolean;
  t: Translator;
  view: OverageLimitView;
}) {
  const noUsage = showUsage && !view.hasUsage;
  if (!view.editable && !noUsage) {
    return null;
  }
  return (
    <div className="schematic-overage-limit__actions">
      {view.editable && (
        <button
          className={cx(
            "schematic-cta",
            "schematic-cta--small",
            !(view.tone === "blocked" && view.canRaise) &&
              "schematic-cta--ghost",
            "schematic-overage-limit__edit",
          )}
          disabled={isMutating}
          ref={editRef}
          type="button"
          onClick={onEdit}
        >
          {t("overageLimitChange")}
        </button>
      )}
      {view.canReset ? (
        <button
          className="schematic-link-button schematic-overage-limit__reset"
          disabled={isMutating}
          type="button"
          onClick={onReset}
        >
          {t(CARD_RESET_KEY[view.resetTarget])}
        </button>
      ) : (
        noUsage && (
          <span className="schematic-muted schematic-small schematic-overage-limit__no-usage">
            {t("overageLimitNoUsage")}
          </span>
        )
      )}
    </div>
  );
}

function OverageLimitForm({
  error,
  isMutating,
  locale,
  onCancel,
  onReset,
  onSave,
  overdraft,
  t,
  view,
}: {
  error: string | undefined;
  isMutating: boolean;
  locale: string;
  onCancel: () => void;
  onReset: () => void;
  onSave: (limit: number) => void;
  overdraft: CreditOverdraft;
  t: Translator;
  view: OverageLimitView;
}) {
  const [text, setText] = useState(() =>
    overageLimitInputText(overdraft, locale),
  );
  const [touched, setTouched] = useState(false);
  const [submitted, setSubmitted] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const input = validateOverageLimit(text, overdraft, locale);
  const inputError =
    touched && input.error !== undefined
      ? t(
          INPUT_ERROR_KEY[input.error],
          input.error === "aboveMax"
            ? (view.max ?? {
                amount: formatCredits(OVERAGE_LIMIT_CEILING, locale),
                units: view.units,
              })
            : { units: view.units },
        )
      : undefined;
  const money =
    input.value === undefined
      ? null
      : overageMoney(input.value, overdraft, locale);
  const hint = [
    money === null ? undefined : t("overageLimitFieldMoney", { amount: money }),
    view.max === null
      ? undefined
      : t(
          view.maxFromProvider
            ? "overageLimitFieldMaxProvider"
            : "overageLimitFieldMax",
          view.max,
        ),
  ]
    .filter((part) => part !== undefined)
    .join(" ");
  const message = inputError ?? (text === submitted ? error : undefined);

  return (
    <form
      className="schematic-overage-limit__form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTouched(true);
        setSubmitted(text);
        if (input.value !== undefined) {
          onSave(input.value);
        }
      }}
    >
      <div className="schematic-field">
        <label className="schematic-overage-limit__label" htmlFor={inputId}>
          {t("overageLimitField")}
        </label>
        <div className="schematic-overage-limit__input">
          <input
            aria-describedby={
              cx(hint !== "" && hintId, message !== undefined && errorId) ||
              undefined
            }
            aria-invalid={message !== undefined}
            autoComplete="off"
            className="schematic-input"
            id={inputId}
            inputMode="decimal"
            ref={inputRef}
            type="text"
            value={text}
            onBlur={() => setTouched(true)}
            onChange={(event) => setText(event.target.value)}
          />
          <span
            aria-hidden="true"
            className="schematic-muted schematic-small schematic-overage-limit__unit"
          >
            {view.units}
          </span>
        </div>
        {hint !== "" && (
          <p
            className="schematic-muted schematic-small schematic-overage-limit__hint"
            id={hintId}
          >
            {hint}
          </p>
        )}
        {message !== undefined && (
          <p
            className="schematic-error schematic-small schematic-overage-limit__form-error"
            id={errorId}
            role="alert"
          >
            {message}
          </p>
        )}
      </div>
      {/* Keeps focus in the input, so its blur error can't push these buttons out from under a click. */}
      <div
        className="schematic-overage-limit__actions"
        onMouseDown={(event) => event.preventDefault()}
      >
        <div className="schematic-overage-limit__buttons">
          <button
            className="schematic-cta schematic-cta--small schematic-overage-limit__save"
            disabled={isMutating}
            type="submit"
          >
            {t("overageLimitSave")}
          </button>
          <button
            className="schematic-cta schematic-cta--small schematic-cta--ghost schematic-overage-limit__cancel"
            disabled={isMutating}
            type="button"
            onClick={onCancel}
          >
            {t("overageLimitCancel")}
          </button>
        </div>
        {view.canReset && (
          <button
            className="schematic-link-button schematic-overage-limit__reset"
            disabled={isMutating}
            type="button"
            onClick={() => {
              setSubmitted(text);
              onReset();
            }}
          >
            {t(FORM_RESET_KEY[view.resetTarget])}
          </button>
        )}
      </div>
    </form>
  );
}

function OverageLimitSkeleton() {
  return (
    <div className="schematic-skeleton">
      <div className="schematic-skeleton__heading" />
      <div className="schematic-skeleton__row">
        <div className="schematic-skeleton__cell" data-column="credit" />
        <div className="schematic-skeleton__cell" data-column="rate" />
      </div>
      <div className="schematic-skeleton__row">
        <div className="schematic-skeleton__cell" data-column="limit" />
      </div>
      <div className="schematic-skeleton__row">
        <div className="schematic-skeleton__cell" data-column="action" />
      </div>
    </div>
  );
}

/** What the element reads, for `fetchBillingData` on a server-rendered page. */
OverageLimit.resources = ["creditBalances"] as const;

export default OverageLimit;
