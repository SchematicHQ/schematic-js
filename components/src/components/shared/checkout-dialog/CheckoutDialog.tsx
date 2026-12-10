import type { DebouncedFunc } from "lodash";
import debounce from "lodash/debounce";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  BillingProductPriceInterval,
  CheckoutBundlePurchaseBehavior,
  CompanyPlanCreditGrantView,
  EntitlementPriceBehavior,
  ResponseError,
  type FeatureUsageResponseData,
  type PlanEntitlementResponseData,
  type PreviewSubscriptionFinanceResponseData,
} from "../../../api/checkoutexternal";
import {
  DEFAULT_CURRENCY,
  FETCH_DEBOUNCE_TIMEOUT,
  TEXT_BASE_SIZE,
  TRAILING_DEBOUNCE_SETTINGS,
} from "../../../const";
import {
  useAvailableCurrenciesWithInvalid,
  useAvailablePlans,
  useEmbed,
  useIsLightBackground,
  useSubscriptionCurrency,
} from "../../../hooks";
import { useTranslation } from "../../../localization";
import type {
  AutoTopupConfig,
  CreditBundle,
  CustomCreditAmount,
  SelectedPlan,
  UsageBasedEntitlement,
} from "../../../types";
import {
  ERROR_UNKNOWN,
  buildAddOnCompatibilityLookup,
  buildAddOnRequestBody,
  buildAutoTopupRequestBody,
  buildCreditBundlesRequestBody,
  buildCustomCreditAmountsRequestBody,
  buildPayInAdvanceRequestBody,
  deriveCreditBundles,
  deriveCustomCreditAmounts,
  emptyTaxIdValues,
  filterCreditBundles,
  getDefaultPlanPeriod,
  getDisplayedPlanCreditGrants,
  getPlanPrice,
  getSubscriptionPeriod,
  isAddOnCompatibleWithLookup,
  isCreditOnlyCheckout,
  isError,
  isScheduledCheckoutConflictMessage,
  isSelfServiceAutoTopupAvailable,
  mergeCompanyGrants,
  planOffersCurrencyForPeriod,
  planSupportsCurrency,
  toTaxIdInput,
  toTaxIdValues,
  type TaxIdValues,
} from "../../../utils";
import {
  CurrencyPeriodMismatchNotice,
  CurrencyToggle,
  InvalidCurrencyNotice,
  PeriodToggle,
  SubscriptionSidebar,
} from "../../shared";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  Flex,
  Loader,
  Overlay,
  Text,
} from "../../ui";

import { Navigation } from "./Navigation";

import { AddOns, AutoTopup, Checkout, Credits, Plan, Quantity } from ".";

export const createActiveUsageBasedEntitlementsReducer =
  (entitlements: FeatureUsageResponseData[], period: string) =>
  (acc: UsageBasedEntitlement[], entitlement: PlanEntitlementResponseData) => {
    const hasCurrencyPrice = entitlement.currencyPrices?.some(
      (cp) =>
        (period === "month" && cp.monthlyPrice) ||
        (period === "quarter" && cp.quarterlyPrice) ||
        (period === "year" && cp.yearlyPrice),
    );
    if (
      entitlement.priceBehavior &&
      ((period === "month" && entitlement.meteredMonthlyPrice) ||
        (period === "quarter" && entitlement.meteredQuarterlyPrice) ||
        (period === "year" && entitlement.meteredYearlyPrice) ||
        hasCurrencyPrice)
    ) {
      const featureUsage = entitlements.find(
        (usage) => usage.feature?.id === entitlement.feature?.id,
      );
      const allocation =
        featureUsage?.allocation ?? entitlement.valueNumeric ?? 0;
      const usage = featureUsage?.usage ?? 0;
      const quantity =
        entitlement.priceBehavior === EntitlementPriceBehavior.PayInAdvance
          ? allocation
          : 0;

      acc.push({
        ...entitlement,
        allocation,
        usage,
        quantity,
      });
    }

    return acc;
  };

// Overlay host-provided prefill quantities (keyed by feature id) onto
// pay-in-advance entitlements. Entries for non-pay-in-advance or unknown
// features are ignored; values are clamped to whole numbers >= 0.
export const applyPrefilledQuantities = (
  entitlements: UsageBasedEntitlement[],
  prefill?: Record<string, number>,
): UsageBasedEntitlement[] => {
  if (!prefill) {
    return entitlements;
  }

  return entitlements.map((entitlement) => {
    const prefilled = prefill[entitlement.featureId];
    if (
      entitlement.priceBehavior === EntitlementPriceBehavior.PayInAdvance &&
      typeof prefilled === "number"
    ) {
      return { ...entitlement, quantity: Math.max(0, Math.floor(prefilled)) };
    }
    return entitlement;
  });
};

export interface CheckoutStage {
  id: string;
  name: string;
  label?: string;
  description?: string;
}

interface PreviewCheckoutUpdates {
  period?: string;
  plan?: SelectedPlan;
  shouldTrial?: boolean;
  autoTopupConfigs?: Map<string, AutoTopupConfig>;
  addOns?: SelectedPlan[];
  payInAdvanceEntitlements?: UsageBasedEntitlement[];
  addOnPayInAdvanceEntitlements?: UsageBasedEntitlement[];
  creditBundles?: CreditBundle[];
  customCreditAmounts?: CustomCreditAmount[];
  promoCode?: string | null;
}

interface CheckoutDialogProps {
  top?: number;
}

interface ConfirmPaymentIntentProps {
  clientSecret: string;
  callback: (confirmed: boolean, message?: string) => void;
}

export const CheckoutDialog = ({ top }: CheckoutDialogProps) => {
  const { t } = useTranslation();

  const {
    data,
    layout,
    settings,
    isPending,
    checkoutState,
    clearCheckoutState,
    setCheckoutState,
    previewCheckout,
    setLayout,
    currencyFilter,
    debug,
    updateTaxId,
    getTaxId,
  } = useEmbed();

  const isLightBackground = useIsLightBackground();

  const dialogRef = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLDivElement>(null);

  const [dialogElement, setDialogElement] = useState<HTMLDialogElement | null>(
    null,
  );
  const setDialog = useCallback((element: HTMLDialogElement | null) => {
    dialogRef.current = element;
    setDialogElement(element);
  }, []);

  const [confirmPaymentIntentProps, setConfirmPaymentIntentProps] = useState<
    ConfirmPaymentIntentProps | undefined | null
  >(undefined);

  const [charges, setCharges] =
    useState<PreviewSubscriptionFinanceResponseData>();

  const [paymentMethodId, setPaymentMethodId] = useState<string | undefined>(
    () => {
      return (
        data?.subscription?.paymentMethod?.externalId ||
        data?.company?.defaultPaymentMethod?.externalId
      );
    },
  );

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [isModal, setIsModal] = useState(true);

  const showPeriodToggle = data?.displaySettings?.showPeriodToggle ?? true;
  const trialPaymentMethodRequired = data?.trialPaymentMethodRequired === true;

  const featureUsage = useMemo(
    () => data?.featureUsage?.features ?? [],
    [data?.featureUsage?.features],
  );

  // Validates the requested period against the plan's availability.
  // Note: Plan data must be loaded by the time CheckoutDialog mounts.
  const getValidatedPeriod = () => {
    const requestedPeriod =
      checkoutState?.period ||
      getSubscriptionPeriod(data?.company?.billingSubscription) ||
      data?.company?.plan?.planPeriod ||
      getDefaultPlanPeriod(data?.activePlans);

    // If a specific plan is requested, validate the period against that plan's availability
    if (checkoutState?.planId) {
      const requestedPlan = data?.activePlans?.find(
        (plan) => plan.id === checkoutState.planId,
      );

      if (requestedPlan) {
        const planSupportsRequestedPeriod =
          (requestedPeriod === "month" && requestedPlan.monthlyPrice) ||
          (requestedPeriod === "quarter" && requestedPlan.quarterlyPrice) ||
          (requestedPeriod === "year" && requestedPlan.yearlyPrice);

        if (!planSupportsRequestedPeriod) {
          // Fall back to the period the plan does support
          if (requestedPlan.yearlyPrice) return "year";
          if (requestedPlan.quarterlyPrice) return "quarter";
          if (requestedPlan.monthlyPrice) return "month";
        }
      }
    }

    return requestedPeriod;
  };

  const [planPeriod, setPlanPeriod] = useState(getValidatedPeriod);

  const { currencies, invalidFilterEntries } =
    useAvailableCurrenciesWithInvalid();
  const lockedCurrency = useSubscriptionCurrency();
  const hasCurrencyFilter = !!currencyFilter && currencyFilter.length > 0;
  const filterBlocksSubscriptionCurrency =
    hasCurrencyFilter &&
    !!lockedCurrency &&
    !currencyFilter!.includes(lockedCurrency);
  // Host-provided prefill (via initializeWithPlan's `currency`). Normalized to
  // uppercase to match the hydrated currency codes, which are uppercased.
  const prefilledCurrency = checkoutState?.selectedCurrency?.toUpperCase();
  const [selectedCurrency, setSelectedCurrency] = useState(
    () => prefilledCurrency ?? currencies[0] ?? DEFAULT_CURRENCY,
  );

  // Snap to a valid currency when the available set changes and the current
  // selection is no longer offered (e.g. an invalid prefill, or `currencies`
  // hydrating after mount). Done during render — not in an effect — to avoid a
  // cascading re-render; the guard converges because the new value is always a
  // member of `currencies`. Mirrors the PricingTable reconcile.
  if (currencies.length > 0 && !currencies.includes(selectedCurrency)) {
    setSelectedCurrency(currencies[0]);
  }

  const effectiveCurrency = lockedCurrency ?? selectedCurrency;
  // Host can force-hide the dropdown via initializeWithPlan's
  // `showCurrencySelector: false` (e.g. to pin a single currency). Defaults to
  // shown. The selector still requires a real choice (>1 currency, unlocked).
  const currencySelectorEnabled = checkoutState?.showCurrencySelector ?? true;
  const canSelectCurrency =
    currencies.length > 1 && !lockedCurrency && currencySelectorEnabled;
  const hasCurrency =
    !!lockedCurrency || currencies.length > 1 || hasCurrencyFilter;
  const hasNoUsableCurrency = !lockedCurrency && currencies.length === 0;

  useEffect(() => {
    if (filterBlocksSubscriptionCurrency) {
      console.error(
        `[Schematic] currencyFilter excludes the active subscription currency (${lockedCurrency}); keeping subscription currency.`,
      );
      debug("currencyFilter conflicts with subscription currency", {
        lockedCurrency,
      });
    }
  }, [filterBlocksSubscriptionCurrency, lockedCurrency, debug]);

  const {
    plans: periodPlans,
    addOns: availableAddOns,
    periods: availablePeriods,
    plansForPeriod,
  } = useAvailablePlans(planPeriod, {
    useSelectedPeriod: showPeriodToggle,
  });

  const requestedPlanId = checkoutState?.planId;
  const bypassPlanSelection = checkoutState?.bypassPlanSelection;
  const supportsCheckoutCurrency = useCallback(
    (plan: SelectedPlan) =>
      !hasCurrency ||
      planSupportsCurrency(plan, effectiveCurrency) ||
      // A plan the host picks and skips past is kept so the currency/period
      // mismatch notice can say it is unavailable.
      (!!bypassPlanSelection && plan.id === requestedPlanId),
    [hasCurrency, effectiveCurrency, bypassPlanSelection, requestedPlanId],
  );

  const availablePlans = useMemo(
    () => periodPlans.filter(supportsCheckoutCurrency),
    [periodPlans, supportsCheckoutCurrency],
  );

  const [selectedPlanId, setSelectedPlanId] = useState<string | undefined>(
    undefined,
  );

  const isTrialing = data?.company?.billingSubscription?.status === "trialing";

  // The selection is kept by id, so a plan with no price on the toggled
  // period drops out and comes back when the toggle returns to one it has.
  const findSelectedPlan = useCallback(
    (plans: SelectedPlan[]) => {
      if (selectedPlanId) {
        return plans.find((p) => p.id === selectedPlanId);
      }

      if (requestedPlanId) {
        return plans.find((plan) => plan.id === requestedPlanId);
      }

      return plans.find(
        (plan) =>
          plan.current &&
          // A company that could trial its current plan chooses for itself,
          // unless it is already trialing it.
          (isTrialing || !plan.isTrialable || !plan.companyCanTrial),
      );
    },
    [requestedPlanId, selectedPlanId, isTrialing],
  );

  const selectedPlan = useMemo<SelectedPlan | undefined>(
    () => findSelectedPlan(availablePlans),
    [availablePlans, findSelectedPlan],
  );

  const [shouldTrial, setShouldTrial] = useState(false);

  // The grants checkout shows and lets the buyer configure. A credit the
  // catalog hides from the plan card stays out of the auto top-up step too;
  // request bodies still read the plan's full list, since hiding is
  // display-only.
  const displayedPlanCreditGrants = useMemo(
    () => getDisplayedPlanCreditGrants(selectedPlan),
    [selectedPlan],
  );

  const planCreditGrants = useMemo(
    () =>
      mergeCompanyGrants(
        displayedPlanCreditGrants,
        data?.company?.plan?.includedCreditGrants,
      ),
    [displayedPlanCreditGrants, data?.company?.plan?.includedCreditGrants],
  );

  const [autoTopupConfigs, setAutoTopupConfigs] = useState<
    Map<string, AutoTopupConfig>
  >(() => {
    const initialConfigs = data?.company?.plan?.includedCreditGrants.reduce(
      (
        acc: [id: string, config: AutoTopupConfig][],
        companyGrant: CompanyPlanCreditGrantView,
      ) => {
        const {
          companyAutoTopupEnabled = false,
          companyAutoTopupThresholdCredits,
          companyAutoTopupAmount,
        } = companyGrant;

        const config: AutoTopupConfig = {
          companyAutoTopupEnabled,
          companyAutoTopupThresholdCredits,
          companyAutoTopupAmount,
        };

        acc.push([companyGrant.id, config]);

        return acc;
      },
      [],
    );

    return new Map(initialConfigs);
  });

  const [selectedAddOnIds, setSelectedAddOnIds] = useState<Set<string>>(() => {
    const ids = new Set<string>();

    if (checkoutState?.addOnIds) {
      for (const id of checkoutState.addOnIds) ids.add(id);
    }

    if (typeof checkoutState?.addOnId !== "undefined") {
      if (checkoutState.addOnId !== null) {
        ids.add(checkoutState.addOnId);
      }
    } else {
      for (const addOn of data?.company?.addOns || []) {
        ids.add(addOn.id);
      }
    }

    return ids;
  });

  const addOnCompatibilityLookup = useMemo(
    () => buildAddOnCompatibilityLookup(data?.addOnCompatibilities),
    [data?.addOnCompatibilities],
  );

  const addOns = useMemo(() => {
    return availableAddOns
      .filter((availAddOn) => {
        // Drop add-ons that don't offer the in-play currency. The currency
        // is pinned to lockedCurrency (the active subscription) when one
        // exists, so this also hides add-ons incompatible with a fixed
        // subscription currency. We only filter when there's a meaningful
        // currency choice — otherwise legacy single-currency setups would
        // disappear unexpectedly.
        if (
          hasCurrency &&
          !planSupportsCurrency(availAddOn, effectiveCurrency)
        ) {
          return false;
        }

        if (!selectedPlan) {
          return true;
        }

        return isAddOnCompatibleWithLookup(
          addOnCompatibilityLookup,
          availAddOn.id,
          selectedPlan.id,
        );
      })
      .map((addOn) => ({
        ...addOn,
        isSelected: selectedAddOnIds.has(addOn.id),
      }));
  }, [
    addOnCompatibilityLookup,
    availableAddOns,
    selectedPlan,
    hasCurrency,
    effectiveCurrency,
    selectedAddOnIds,
  ]);

  const isIndividualBundlePurchase =
    data?.checkoutSettings.bundlePurchaseBehavior ===
    CheckoutBundlePurchaseBehavior.Individual;

  const [bundleCounts, setBundleCounts] = useState<Record<string, number>>({});
  // Mirror of bundleCounts updated synchronously in updateCreditBundleCount so
  // it can merge rapid successive edits without a stale closure, while keeping
  // the setBundleCounts updater pure.
  const bundleCountsRef = useRef(bundleCounts);

  // The plan bundle compatibility is checked against, mirroring the API: a
  // subscription change validates against the target plan, and a credit-only
  // purchase (or a plan with no price on the toggled period) against the
  // company's current plan. With neither, only unrestricted bundles pass.
  const bundleGatingPlanId = selectedPlan?.id ?? data?.company?.plan?.id;

  const creditBundles = useMemo<CreditBundle[]>(() => {
    return deriveCreditBundles(
      data?.creditBundles,
      bundleGatingPlanId,
      bundleCounts,
    );
  }, [bundleGatingPlanId, data?.creditBundles, bundleCounts]);

  const [customCreditQuantities, setCustomCreditQuantities] = useState<
    Record<string, number>
  >({});
  const customCreditQuantitiesRef = useRef(customCreditQuantities);

  const customCreditAmounts = useMemo<CustomCreditAmount[]>(
    () =>
      deriveCustomCreditAmounts(
        data?.customCreditAmounts,
        customCreditQuantities,
      ),
    [data?.customCreditAmounts, customCreditQuantities],
  );

  // Whether the company already had a payment method when the dialog opened.
  // Captured once at mount (lazy useState init) so entering a card mid-flow
  // doesn't retroactively drop the checkout stage the user is standing on.
  const [hasInitialPaymentMethod] = useState(
    () =>
      !!(
        data?.subscription?.paymentMethod?.externalId ||
        data?.company?.defaultPaymentMethod?.externalId
      ),
  );

  // A purchase of credits and nothing else: there is no subscription to
  // create or change, so the backend charges for the credits standalone. This
  // covers a company on a free plan and a company whose plan is no longer live,
  // which has a subscription but no plan the dialog can select.
  const isCreditOnlyPurchase = useMemo(
    () =>
      isCreditOnlyCheckout({
        plan: selectedPlan,
        creditBundles,
        customCreditAmounts,
        addOns,
        period: planPeriod,
        currency: hasCurrency ? effectiveCurrency : undefined,
      }),
    [
      selectedPlan,
      creditBundles,
      customCreditAmounts,
      addOns,
      planPeriod,
      hasCurrency,
      effectiveCurrency,
    ],
  );

  const [usageBasedEntitlements, setUsageBasedEntitlements] = useState(() =>
    applyPrefilledQuantities(
      (selectedPlan?.entitlements || []).reduce(
        createActiveUsageBasedEntitlementsReducer(featureUsage, planPeriod),
        [] as UsageBasedEntitlement[],
      ),
      checkoutState?.payInAdvanceQuantities,
    ),
  );

  const [addOnUsageBasedEntitlements, setAddOnUsageBasedEntitlements] =
    useState<UsageBasedEntitlement[]>(() => {
      // Get entitlements from currently active add-ons
      const currentAddOnEntitlements = (data?.company?.addOns || []).flatMap(
        (currentAddOn) => {
          const availableAddOn = availableAddOns.find(
            (available) => available.id === currentAddOn.id,
          );

          if (!availableAddOn) return [];

          return (availableAddOn.entitlements ?? []).reduce(
            createActiveUsageBasedEntitlementsReducer(featureUsage, planPeriod),
            [],
          );
        },
      );

      // Also get entitlements from pre-selected add-ons in bypass mode
      const bypassAddOnEntitlements = (checkoutState?.addOnIds || []).flatMap(
        (addOnId) => {
          const availableAddOn = availableAddOns.find(
            (available) => available.id === addOnId,
          );

          if (!availableAddOn) return [];

          // Calculate usage-based entitlements (same logic as toggleAddOn)
          return (availableAddOn.entitlements ?? [])
            .filter((entitlement) => !!entitlement.priceBehavior)
            .map((entitlement) => ({
              ...entitlement,
              allocation: entitlement.valueNumeric || 0,
              usage: 0,
              quantity: 1,
            }));
        },
      );

      // Combine both sources, avoiding duplicates by featureId
      const allEntitlements = [...currentAddOnEntitlements];

      for (const bypassEnt of bypassAddOnEntitlements) {
        const exists = currentAddOnEntitlements.some(
          (current) => current.featureId === bypassEnt.featureId,
        );
        if (!exists) {
          allEntitlements.push(bypassEnt);
        }
      }

      return applyPrefilledQuantities(
        allEntitlements,
        checkoutState?.payInAdvanceQuantities,
      );
    });

  const payInAdvanceEntitlements = useMemo(
    () =>
      usageBasedEntitlements.filter(
        (entitlement) =>
          entitlement.priceBehavior === EntitlementPriceBehavior.PayInAdvance,
      ),
    [usageBasedEntitlements],
  );

  const addOnPayInAdvanceEntitlements = useMemo(
    () =>
      addOnUsageBasedEntitlements.filter(
        (entitlement) =>
          entitlement.priceBehavior === EntitlementPriceBehavior.PayInAdvance,
      ),
    [addOnUsageBasedEntitlements],
  );

  const [promoCode, setPromoCode] = useState<string | null>(
    () => checkoutState?.promoCode ?? null,
  );

  const [customFieldValues, setCustomFieldValues] = useState<
    Record<string, string>
  >(() => {
    const values: Record<string, string> = {};
    for (const field of data?.customCheckoutFields ?? []) {
      values[field.id] = field.value ?? "";
    }
    return values;
  });

  const hasIncompleteRequiredCustomFields = useMemo(() => {
    return (data?.customCheckoutFields ?? []).some(
      (field) => field.required && !customFieldValues[field.id]?.trim(),
    );
  }, [data?.customCheckoutFields, customFieldValues]);

  const handleCustomFieldChange = useCallback(
    (fieldId: string, value: string) => {
      setCustomFieldValues((prev) => ({ ...prev, [fieldId]: value }));
    },
    [],
  );

  // The tax ID goes through the standalone GET/POST /checkout/tax-id rather
  // than the hydrate/checkout bodies: reads cost a Stripe call so they only
  // happen when the field shows, and the write is on the Stripe customer
  // before checkout confirms so tax previews reflect it (e.g. EU reverse
  // charge). An empty field never blocks checkout.
  const collectTaxId = data?.checkoutSettings.collectTaxId ?? false;
  const [taxIdValues, setTaxIdValues] = useState<TaxIdValues>(emptyTaxIdValues);
  const [taxIdError, setTaxIdError] = useState<string | undefined>();
  const lastSavedTaxIdRef = useRef<string | undefined>(undefined);
  const pendingTaxIdSaveRef = useRef<{
    key: string;
    promise: Promise<boolean>;
  } | null>(null);

  // Prefill from the tax ID already on the Stripe customer (the first stored
  // one, matching the admin app). Best-effort: on any failure the field just
  // starts empty. The pristine check keeps a slow response from clobbering
  // input the user has started typing, and the seeded pair is marked saved so
  // an untouched form writes nothing at checkout.
  useEffect(() => {
    if (!collectTaxId) {
      return;
    }

    let cancelled = false;
    getTaxId()
      .then((response) => {
        if (cancelled) {
          return;
        }
        const seeded = toTaxIdValues(response?.data.taxIds[0]);
        const input = toTaxIdInput(seeded);
        if (!input) {
          return;
        }
        setTaxIdValues((prev) => {
          if (prev.country || prev.type || prev.value.trim()) {
            return prev;
          }
          lastSavedTaxIdRef.current = `${input.type}:${input.value}`;
          return seeded;
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [collectTaxId, getTaxId]);

  const [isPaymentMethodRequired, setIsPaymentMethodRequired] = useState(false);

  // Custom opt-in (mirrors isPaymentMethodRequired): the API returns these on the
  // checkout preview only for an initial paid subscription. optInAccepted is the
  // end-user's transient checkbox state for this checkout session.
  const [optInRequired, setOptInRequired] = useState(false);
  const [optInTitle, setOptInTitle] = useState<string | null>(null);
  const [optInText, setOptInText] = useState<string | null>(null);
  const [optInAccepted, setOptInAccepted] = useState(false);

  // Signature of the agreement currently presented to the user. When a preview
  // returns different opt-in terms (e.g. the user switched to a plan with
  // different terms), we drop any prior acceptance so they must re-accept what
  // they are actually agreeing to. A ref avoids a setState-in-effect.
  const presentedOptInRef = useRef<string | null>(null);

  const [willScheduleDowngrade, setWillScheduleDowngrade] = useState(false);

  const willTrialWithoutPaymentMethod = useMemo(
    () => shouldTrial && !trialPaymentMethodRequired,
    [shouldTrial, trialPaymentMethodRequired],
  );

  const isSelectedPlanTrialable =
    selectedPlan && selectedPlan.isTrialable && selectedPlan.companyCanTrial;

  const checkoutStages = useMemo(() => {
    const stages: CheckoutStage[] = [];
    const checkoutStage: CheckoutStage = {
      id: "checkout",
      name: t("Checkout"),
      label: t("Checkout"),
    };

    // Required custom checkout fields are collected on the "checkout" stage. If
    // that stage is never created (e.g. payment is not required), a required
    // field with no existing value would leave the purchase button permanently
    // disabled with no way to fill it. Track this so the stage is reachable
    // whenever there are fields to collect. The tax-ID field lives on the same
    // stage, so it also needs the stage to exist.
    const hasCustomCheckoutFields =
      (data?.customCheckoutFields ?? []).length > 0 || collectTaxId;

    if (availablePlans.length > 0) {
      stages.push({
        id: "plan",
        name: t("Plan"),
        label: t("Select plan"),
        description: t("Choose your base plan"),
      });
    }

    const hasSelfServiceAutoTopup = displayedPlanCreditGrants.some((grant) =>
      isSelfServiceAutoTopupAvailable(grant),
    );

    if (hasSelfServiceAutoTopup) {
      stages.push({
        id: "autoTopup",
        name: t("Auto Top-up"),
        label: t("Auto Top-up"),
      });
    }

    if (willTrialWithoutPaymentMethod) {
      // Even when no payment is collected, a required opt-in or custom checkout
      // fields still need a checkout stage — to render the agreement / collect
      // the fields and gate finalization.
      if (hasCustomCheckoutFields || optInRequired) {
        stages.push(checkoutStage);
      }
      return stages;
    }

    if (payInAdvanceEntitlements.length > 0) {
      stages.push({
        id: "usage",
        name: t("Quantity"),
      });
    }

    // addOns is already filtered by plan compatibility and currency support
    // in the addOns useMemo; skip the stage entirely when nothing remains.
    if (addOns.length > 0 && (!isSelectedPlanTrialable || !shouldTrial)) {
      stages.push({
        id: "addons",
        name: t("Add-ons"),
        label: t("Select add-ons"),
        description: t("Optionally add features to your subscription"),
      });
    }

    const hasUsageBasedAddOnSelected = addOns.some((addOn) => {
      return (
        addOn.isSelected &&
        (addOn.entitlements ?? []).some((entitlement) => {
          return (
            entitlement.priceBehavior === EntitlementPriceBehavior.PayInAdvance
          );
        })
      );
    });

    if (hasUsageBasedAddOnSelected) {
      stages.push({
        id: "addonsUsage",
        name: t("Add-ons Quantity"),
        label: t("Select quantities for add-ons"),
        description: t("Quantity to pay for in advance"),
      });
    }

    if (creditBundles.length > 0 || customCreditAmounts.length > 0) {
      stages.push({
        id: "credits",
        name: t("Credits"),
        label: t("Select credits"),
        description:
          creditBundles.length > 0
            ? t("Optionally add credit bundles to your subscription")
            : t("Optionally add credits to your subscription"),
      });
    }

    // A credit-only purchase needs a payment method too, but when the company
    // already has one on file we skip the dedicated payment stage so the user
    // can buy credits directly from the Credits stage. Custom checkout fields
    // always need this stage to be collected; a required opt-in also needs it
    // even when no payment is collected, so the user can read and accept the
    // agreement before finalizing.
    if (
      hasCustomCheckoutFields ||
      ((isPaymentMethodRequired || optInRequired) &&
        !(isCreditOnlyPurchase && hasInitialPaymentMethod))
    ) {
      stages.push(checkoutStage);
    }

    return stages;
  }, [
    t,
    data?.customCheckoutFields,
    collectTaxId,
    availablePlans,
    displayedPlanCreditGrants,
    willTrialWithoutPaymentMethod,
    payInAdvanceEntitlements,
    addOns,
    isSelectedPlanTrialable,
    shouldTrial,
    creditBundles,
    customCreditAmounts,
    isPaymentMethodRequired,
    optInRequired,
    isCreditOnlyPurchase,
    hasInitialPaymentMethod,
  ]);

  // Track if we're in the initial bypass loading phase
  const [isBypassLoading, setIsBypassLoading] = useState(
    () =>
      checkoutState?.bypassPlanSelection ||
      checkoutState?.bypassAddOnSelection ||
      checkoutState?.bypassCreditsSelection ||
      checkoutState?.bypassUsageSelection ||
      checkoutState?.bypassAddOnUsageSelection,
  );

  const [checkoutStage, setCheckoutStage] = useState(() => {
    if (checkoutState?.addOnId) {
      return "addons";
    }

    if (checkoutState?.addOnUsage) {
      return "addonsUsage";
    }

    if (checkoutState?.usage) {
      return "usage";
    }

    if (checkoutState?.credits) {
      return "credits";
    }

    return "plan";
  });

  // Walk past bypassed stages so the user lands on the first non-bypassed one.
  // The raw `checkoutStage` is preserved as the user's selection; navigating
  // back to a bypassed stage requires clearing the bypass flag first (see
  // the breadcrumb onSelect below).
  const effectiveCheckoutStage = useMemo(() => {
    if (isBypassLoading) return checkoutStage;

    let id = checkoutStage;

    // `credits` is only registered as a stage when there are purchasable
    // bundles or custom amounts. A caller can still ask to open on it
    // (`setCheckoutState({ credits: true })`), which would otherwise render an
    // empty grid with no breadcrumb entry to navigate away from. Fall back to
    // the first real stage instead. This is a memo rather than part of the
    // initial `checkoutStage` state so it resolves correctly once data loads.
    if (id === "credits" && !checkoutStages.some((stage) => stage.id === id)) {
      id = checkoutStages[0]?.id ?? id;
    }

    while (
      (id === "plan" && checkoutState?.bypassPlanSelection) ||
      (id === "usage" && checkoutState?.bypassUsageSelection) ||
      (id === "addons" && checkoutState?.bypassAddOnSelection) ||
      (id === "addonsUsage" && checkoutState?.bypassAddOnUsageSelection) ||
      (id === "credits" && checkoutState?.bypassCreditsSelection)
    ) {
      const idx = checkoutStages.findIndex((s) => s.id === id);
      const next = checkoutStages[idx + 1];
      if (!next) break;
      id = next.id;
    }
    return id;
  }, [checkoutStage, checkoutStages, checkoutState, isBypassLoading]);

  // Monotonically increasing id used to discard stale preview responses.
  // Multiple previews can be in flight at once (e.g. typing "11" into a
  // quantity input fires a preview for "1" and another for "11"); without
  // this guard, whichever response resolves last wins and the dialog can
  // display charges for a quantity the user is no longer requesting.
  const previewRequestIdRef = useRef(0);

  // Whether the plan stage is actually presented to the user. When the plan
  // stage is absent or bypassed, the user never sees its currency toggle, so
  // we surface the selector on the checkout stage instead.
  const planStageVisible =
    checkoutStages.some((stage) => stage.id === "plan") &&
    !checkoutState?.bypassPlanSelection;

  // In a plan-skipping flow the billing period is fixed (the period toggle
  // lives on the plan stage), so only currencies that actually price that
  // period belong in the checkout-stage selector. Filtering them out keeps the
  // user from toggling into an incoherent combo we'd otherwise have to reject.
  const checkoutStageCurrencies = useMemo(() => {
    if (!selectedPlan) return currencies;
    return currencies.filter((currency) =>
      planOffersCurrencyForPeriod(selectedPlan, planPeriod, currency),
    );
  }, [currencies, selectedPlan, planPeriod]);

  // Plan stage keeps the toggle when it's shown; otherwise the checkout stage
  // hosts it so a plan-skipping flow can still choose a currency — but only
  // when more than one currency actually offers the fixed period.
  const showPlanCurrencySelector = canSelectCurrency && planStageVisible;
  const showCheckoutCurrencySelector =
    canSelectCurrency &&
    !planStageVisible &&
    checkoutStageCurrencies.length > 1;

  // Incoherent host config: the effective currency does not price the fixed
  // period on the selected plan. getPlanPrice would silently fall back to the
  // plan's default-currency price; we refuse that and fail loudly instead.
  // Scoped to plan-skipping flows — on the plan stage the user can correct the
  // currency/period themselves via the toggles.
  const currencyPeriodMismatch =
    hasCurrency &&
    !planStageVisible &&
    !!selectedPlan &&
    !planOffersCurrencyForPeriod(selectedPlan, planPeriod, effectiveCurrency);

  useEffect(() => {
    if (currencyPeriodMismatch) {
      console.error(
        `[Schematic] No ${effectiveCurrency} price for the "${planPeriod}" billing period on the selected plan; refusing to fall back to the default currency.`,
      );
      debug("currency/period mismatch in checkout bypass config", {
        currency: effectiveCurrency,
        period: planPeriod,
        planId: selectedPlan?.id,
      });
    }
  }, [
    currencyPeriodMismatch,
    effectiveCurrency,
    planPeriod,
    selectedPlan?.id,
    debug,
  ]);

  const handlePreviewCheckout = useCallback(
    async (updates: PreviewCheckoutUpdates) => {
      const period = updates.period || planPeriod;
      const plan = updates.plan || selectedPlan;
      const resolvedCurrency = hasCurrency ? effectiveCurrency : undefined;
      const currencyPrice = plan
        ? getPlanPrice(
            plan,
            period,
            { useSelectedPeriod: true },
            resolvedCurrency,
          )
        : undefined;
      const planPriceId =
        currencyPrice?.id ??
        (period === "year"
          ? plan?.yearlyPrice?.id
          : period === "quarter"
            ? plan?.quarterlyPrice?.id
            : plan?.monthlyPrice?.id);
      const code =
        typeof updates.promoCode !== "undefined"
          ? updates.promoCode
          : promoCode;
      const skipTrial = !(updates.shouldTrial ?? shouldTrial);

      // Filter bundles against the plan being previewed: a stale debounced
      // update may carry a bundle that is not compatible with the resolved
      // plan, and that must not reach the request. filterCreditBundles
      // preserves the counts already on the passed bundles; fall back to the
      // current plan when previewing a credit-only purchase so the gating
      // still applies.
      const resolvedCreditBundles = filterCreditBundles(
        updates.creditBundles || creditBundles,
        plan?.id ?? data?.company?.plan?.id,
      );
      const resolvedCustomCreditAmounts =
        updates.customCreditAmounts || customCreditAmounts;

      // A credit-only purchase has no plan or price to send; the backend
      // charges for the credits standalone.
      const isCreditOnly = isCreditOnlyCheckout({
        plan,
        creditBundles: resolvedCreditBundles,
        customCreditAmounts: resolvedCustomCreditAmounts,
        addOns: updates.addOns || addOns,
        period,
        currency: resolvedCurrency,
      });

      // do not preview if user updates do not result in a valid plan,
      // unless this is a credit-only purchase that needs no plan
      if ((!plan || !planPriceId) && !isCreditOnly) {
        // There is nothing to charge for, so drop any preview still on screen:
        // deselecting the last credit bundle of a credit-only purchase would
        // otherwise leave the previous total in the sidebar. Claim a request id
        // first so an in-flight preview cannot land on top of the cleared
        // state; that also makes this branch responsible for the loading flags
        // the superseded request will now skip.
        ++previewRequestIdRef.current;
        setError(undefined);
        setCharges(undefined);
        setIsLoading(false);
        if (isBypassLoading) {
          setIsBypassLoading(false);
        }
        return;
      }

      const requestId = ++previewRequestIdRef.current;
      const isStale = () => requestId !== previewRequestIdRef.current;

      setError(undefined);
      setCharges(undefined);
      setIsLoading(true);

      const resolvedAutoTopupConfigs =
        updates.autoTopupConfigs || autoTopupConfigs;
      const resolvedPayInAdvanceEntitlements =
        updates.payInAdvanceEntitlements || payInAdvanceEntitlements;
      const resolvedAddOnPayInAdvanceEntitlements =
        updates.addOnPayInAdvanceEntitlements || addOnPayInAdvanceEntitlements;
      const resolvedAddOns = (updates.addOns || addOns).filter((addOn) =>
        isAddOnCompatibleWithLookup(
          addOnCompatibilityLookup,
          addOn.id,
          plan?.id,
        ),
      );
      const resolvedPlanCreditGrants = mergeCompanyGrants(
        plan?.includedCreditGrants,
        data?.company?.plan?.includedCreditGrants,
      );

      const autoTopupRequestBody = buildAutoTopupRequestBody({
        creditGrants: resolvedPlanCreditGrants,
        autoTopupConfigs: resolvedAutoTopupConfigs,
      });

      const planPayInAdvanceRequestBody = buildPayInAdvanceRequestBody({
        entitlements: resolvedPayInAdvanceEntitlements,
        period,
        currency: resolvedCurrency,
      });

      const addOnPayInAdvanceRequestBody = buildPayInAdvanceRequestBody({
        entitlements: resolvedAddOnPayInAdvanceEntitlements,
        period,
        currency: resolvedCurrency,
      });

      const addOnRequestBody = buildAddOnRequestBody({
        addOns: resolvedAddOns,
        period,
        shouldTrial,
        currency: resolvedCurrency,
      });

      const creditBundlesRequestBody = buildCreditBundlesRequestBody(
        resolvedCreditBundles,
      );

      try {
        const response = await previewCheckout({
          newPlanId: isCreditOnly ? "" : (plan?.id ?? ""),
          newPriceId: isCreditOnly ? "" : (planPriceId ?? ""),
          addOnIds: isCreditOnly ? [] : addOnRequestBody,
          autoTopupOverrides: isCreditOnly ? [] : autoTopupRequestBody,
          payInAdvance: isCreditOnly
            ? []
            : [...planPayInAdvanceRequestBody, ...addOnPayInAdvanceRequestBody],
          creditBundles: creditBundlesRequestBody,
          customCreditAmounts: buildCustomCreditAmountsRequestBody(
            resolvedCustomCreditAmounts,
          ),
          customFieldValues: Object.entries(customFieldValues).map(
            ([id, value]) => ({ id, value }),
          ),
          skipTrial,
          ...(code && { promoCode: code }),
        });

        // A newer preview superseded this one while it was in flight; let the
        // newer request's response drive the UI.
        if (isStale()) {
          return;
        }

        if (response) {
          setCharges(response.data.finance);
          setIsPaymentMethodRequired(response.data.paymentMethodRequired);
          const nextOptInTitle = response.data.optInTitle ?? null;
          const nextOptInText = response.data.optInText ?? null;
          // NUL separator: it cannot occur in either field, so the pair
          // cannot collide with a different title/text split.
          const nextSignature = `${nextOptInTitle ?? ""}\u0000${nextOptInText ?? ""}`;
          if (presentedOptInRef.current !== nextSignature) {
            presentedOptInRef.current = nextSignature;
            setOptInAccepted(false);
          }
          setOptInRequired(response.data.optInRequired);
          setOptInTitle(nextOptInTitle);
          setOptInText(nextOptInText);
          setWillScheduleDowngrade(response.data.isScheduledDowngrade);
        }

        if (typeof updates.promoCode !== "undefined") {
          setPromoCode(code);
        }
      } catch (err) {
        if (isStale()) {
          return;
        }

        if (err instanceof ResponseError) {
          if (err.response.status === 401) {
            setError(t("Session expired. Please refresh and try again."));
            return;
          }

          const data = await err.response.json();

          if (err.response.status === 400) {
            switch (data.error) {
              case "Invalid promo code":
                setError(t("Invalid discount code."));
                return;
              case "ineligible for this discount":
                setError(t("Ineligible for this discount."));
                return;
              case "Quantity is required":
                setError(t("Quantity is required."));
                return;
              case "self-service downgrade not permitted":
                setError(t("Downgrade not permitted."));
                return;
            }
          }

          if (
            err.response.status === 409 &&
            isScheduledCheckoutConflictMessage(data?.error)
          ) {
            setError(t("Downgrade pending."));
            return;
          }

          setError(
            t("Error retrieving plan details. Please try again in a moment."),
          );
          return;
        }

        const { message: msg } = isError(err) ? err : ERROR_UNKNOWN;
        setError(msg);
      } finally {
        // Loading state is owned by the latest request; a stale request must
        // not clear the spinner while a newer one is still in flight.
        if (!isStale()) {
          setIsLoading(false);
          // Turn off bypass loading after first API call completes
          if (isBypassLoading) {
            setIsBypassLoading(false);
          }
        }
      }
    },
    [
      t,
      addOnCompatibilityLookup,
      data?.company?.plan?.id,
      data?.company?.plan?.includedCreditGrants,
      previewCheckout,
      planPeriod,
      selectedPlan,
      effectiveCurrency,
      hasCurrency,
      autoTopupConfigs,
      payInAdvanceEntitlements,
      addOnPayInAdvanceEntitlements,
      addOns,
      creditBundles,
      customCreditAmounts,
      customFieldValues,
      shouldTrial,
      promoCode,
      isBypassLoading,
    ],
  );

  // Debounced preview for rapid-fire inputs (quantity fields, credit bundle
  // counts, auto top-up amounts). Typing a multi-digit quantity fires
  // `onChange` per keystroke; previewing each intermediate value both spams
  // the API and (before the request-id guard above) raced responses. The
  // debounced instance must survive re-renders — `handlePreviewCheckout` gets
  // a new identity on every state change, so debouncing it directly would
  // reset the timer's instance each keystroke — hence the ref indirection,
  // wired up in an effect to keep refs out of render.
  const handlePreviewCheckoutRef = useRef(handlePreviewCheckout);
  useEffect(() => {
    handlePreviewCheckoutRef.current = handlePreviewCheckout;
  }, [handlePreviewCheckout]);

  const debouncedPreviewCheckoutRef = useRef<DebouncedFunc<
    (updates: PreviewCheckoutUpdates) => void
  > | null>(null);
  useEffect(() => {
    const debounced = debounce(
      (updates: PreviewCheckoutUpdates) =>
        handlePreviewCheckoutRef.current(updates),
      FETCH_DEBOUNCE_TIMEOUT,
      TRAILING_DEBOUNCE_SETTINGS,
    );
    debouncedPreviewCheckoutRef.current = debounced;

    return () => {
      debounced.cancel();
      debouncedPreviewCheckoutRef.current = null;
    };
  }, []);

  // Runs on value-input blur and again as a flush right before checkout.
  // Returns false only when the write fails, so checkout can stop instead of
  // confirming without a tax ID the customer typed. Clicking the checkout
  // button blurs the input, so the flush usually finds the blur save still in
  // flight — it awaits that save rather than issuing a duplicate write.
  const saveTaxId = useCallback(
    async ({ refreshPreview = false } = {}): Promise<boolean> => {
      const input = toTaxIdInput(taxIdValues);
      if (!input) {
        return true;
      }

      const key = `${input.type}:${input.value}`;
      if (lastSavedTaxIdRef.current === key) {
        return true;
      }
      if (pendingTaxIdSaveRef.current?.key === key) {
        return pendingTaxIdSaveRef.current.promise;
      }

      const promise = (async () => {
        try {
          await updateTaxId(input);
          lastSavedTaxIdRef.current = key;
          setTaxIdError(undefined);
          if (refreshPreview) {
            debouncedPreviewCheckoutRef.current?.({});
          }
          return true;
        } catch {
          setTaxIdError(t("Tax ID save error"));
          return false;
        } finally {
          pendingTaxIdSaveRef.current = null;
        }
      })();
      pendingTaxIdSaveRef.current = { key, promise };
      return promise;
    },
    [t, taxIdValues, updateTaxId],
  );

  const debouncedPreviewCheckout = useCallback(
    (updates: PreviewCheckoutUpdates) => {
      debouncedPreviewCheckoutRef.current?.(updates);
    },
    [],
  );

  const selectPlan = useCallback(
    (updates: {
      plan: SelectedPlan;
      period?: string;
      shouldTrial?: boolean;
    }) => {
      const plan = updates.plan;

      const period = showPeriodToggle
        ? updates.period || planPeriod
        : plan.monthlyPrice
          ? BillingProductPriceInterval.Month
          : plan.quarterlyPrice
            ? "quarter"
            : plan.yearlyPrice
              ? BillingProductPriceInterval.Year
              : BillingProductPriceInterval.Month;

      // Overlay any host-provided prefill so the initial price preview reflects
      // it. On the very first selection (mount) the merge block below is skipped
      // because the plan/period are unchanged, so without this overlay the first
      // preview would price default quantities even though the committed
      // checkout state is prefilled. On later selections the merge block prefers
      // the user's existing quantity, so this overlay only takes effect when no
      // prior value exists (i.e. the initial render).
      const updatedUsageBasedEntitlements = applyPrefilledQuantities(
        (plan.entitlements ?? []).reduce(
          createActiveUsageBasedEntitlementsReducer(featureUsage, period),
          [] as UsageBasedEntitlement[],
        ),
        checkoutState?.payInAdvanceQuantities,
      );

      if (period !== planPeriod || plan.id !== selectedPlan?.id) {
        setUsageBasedEntitlements((prev) => {
          return updatedUsageBasedEntitlements.map((updated) => {
            const current = prev.find(
              ({ featureId }) => featureId === updated.featureId,
            );

            if (typeof current?.quantity === "number") {
              return {
                ...updated,
                quantity: current.quantity,
              };
            }

            return updated;
          });
        });
      }

      if (period !== planPeriod) {
        setPlanPeriod(period);
      }

      // only update selected plan if the plan is changing
      if (plan.id !== selectedPlan?.id) {
        setSelectedPlanId(plan.id);
      }

      const updatedShouldTrial = updates.shouldTrial ?? shouldTrial;
      setShouldTrial(updatedShouldTrial);

      const updatedWillTrialWithoutPaymentMethod =
        updatedShouldTrial && !trialPaymentMethodRequired;
      if (updatedWillTrialWithoutPaymentMethod) {
        setSelectedAddOnIds(new Set());
      }

      // Apply the latest counts to the raw bundles and let handlePreviewCheckout
      // perform the single plan-compatibility filter against the resolved plan
      // (avoids filtering here and again there for the same plan).
      const resolvedCreditBundles = (data?.creditBundles ?? []).map(
        (bundle) => ({
          ...bundle,
          count: bundleCounts[bundle.id] ?? 0,
        }),
      );

      handlePreviewCheckout({
        period,
        plan,
        shouldTrial: updatedShouldTrial,
        ...(updatedWillTrialWithoutPaymentMethod && { addOns: [] }),
        payInAdvanceEntitlements: updatedUsageBasedEntitlements.filter(
          ({ priceBehavior }) =>
            priceBehavior === EntitlementPriceBehavior.PayInAdvance,
        ),
        creditBundles: resolvedCreditBundles,
      });
    },
    [
      data?.creditBundles,
      selectedPlan?.id,
      planPeriod,
      showPeriodToggle,
      featureUsage,
      bundleCounts,
      shouldTrial,
      trialPaymentMethodRequired,
      handlePreviewCheckout,
      checkoutState?.payInAdvanceQuantities,
    ],
  );

  const changePlanPeriod = useCallback(
    (period: string) => {
      if (period === planPeriod) {
        return;
      }

      setPlanPeriod(period);

      const plan = findSelectedPlan(
        plansForPeriod(period).filter(supportsCheckoutCurrency),
      );

      // Carry the chosen quantities onto the new period's prices, and preview
      // with them. With no price on this period the plan drops out, but its
      // quantities are kept so they come back with the plan.
      const updatedUsageBasedEntitlements = plan
        ? (plan.entitlements || [])
            .reduce(
              createActiveUsageBasedEntitlementsReducer(featureUsage, period),
              [] as UsageBasedEntitlement[],
            )
            .map((updated) => {
              const current = usageBasedEntitlements.find(
                ({ featureId }) => featureId === updated.featureId,
              );
              if (typeof current?.quantity === "number") {
                return { ...updated, quantity: current.quantity };
              }
              return updated;
            })
        : usageBasedEntitlements;

      if (plan) {
        setUsageBasedEntitlements(updatedUsageBasedEntitlements);
      }

      const updatedAddOnUsageBasedEntitlements = addOns
        .filter((addOn) => addOn.isSelected)
        .flatMap((addOn) =>
          (addOn.entitlements ?? []).reduce(
            createActiveUsageBasedEntitlementsReducer(featureUsage, period),
            [] as UsageBasedEntitlement[],
          ),
        )
        .map((updated) => {
          const current = addOnUsageBasedEntitlements.find(
            ({ featureId }) => featureId === updated.featureId,
          );
          if (typeof current?.quantity === "number") {
            return { ...updated, quantity: current.quantity };
          }
          return updated;
        });

      setAddOnUsageBasedEntitlements(updatedAddOnUsageBasedEntitlements);

      handlePreviewCheckout({
        period,
        plan,
        payInAdvanceEntitlements: updatedUsageBasedEntitlements.filter(
          ({ priceBehavior }) =>
            priceBehavior === EntitlementPriceBehavior.PayInAdvance,
        ),
        addOnPayInAdvanceEntitlements:
          updatedAddOnUsageBasedEntitlements.filter(
            ({ priceBehavior }) =>
              priceBehavior === EntitlementPriceBehavior.PayInAdvance,
          ),
      });
    },
    [
      planPeriod,
      plansForPeriod,
      findSelectedPlan,
      supportsCheckoutCurrency,
      featureUsage,
      usageBasedEntitlements,
      addOns,
      addOnUsageBasedEntitlements,
      setPlanPeriod,
      handlePreviewCheckout,
    ],
  );

  const toggleAddOn = useCallback(
    (id: string) => {
      const updated = addOns.map((addOn) => ({
        ...addOn,
        ...(addOn.id === id && { isSelected: !addOn.isSelected }),
      }));

      const updatedAddOnEntitlements = updated
        .filter((addOn) => addOn.isSelected)
        .flatMap((addOn) => {
          return (addOn.entitlements ?? [])
            .filter((entitlement) => !!entitlement.priceBehavior)
            .map((source) => {
              const found = addOnUsageBasedEntitlements.find(
                (current) => current.id === source.id,
              );

              return {
                ...source,
                allocation: found?.allocation ?? source.valueNumeric ?? 0,
                usage: found?.usage ?? 0,
                quantity: found?.quantity ?? 1,
              };
            });
        });

      setAddOnUsageBasedEntitlements(updatedAddOnEntitlements);

      setSelectedAddOnIds(
        new Set(updated.filter((a) => a.isSelected).map((a) => a.id)),
      );

      const updatedAddOnPayInAdvanceEntitlements =
        updatedAddOnEntitlements.filter(
          (entitlement) =>
            entitlement.priceBehavior === EntitlementPriceBehavior.PayInAdvance,
        );
      handlePreviewCheckout({
        addOns: updated,
        addOnPayInAdvanceEntitlements: updatedAddOnPayInAdvanceEntitlements,
      });
    },
    [handlePreviewCheckout, addOnUsageBasedEntitlements, addOns],
  );

  const updateAutoTopupConfig = useCallback(
    (
      // plan credit grant id
      id: string,
      updates: Partial<AutoTopupConfig>,
    ) => {
      setAutoTopupConfigs((prev) => {
        const nextMap = new Map(prev);
        const prevConfig = prev.get(id);

        const matchedCreditGrant = planCreditGrants.find(
          (grant) => grant.id === id,
        );

        const updatedConfig: AutoTopupConfig = {
          companyAutoTopupEnabled:
            updates.companyAutoTopupEnabled ??
            prevConfig?.companyAutoTopupEnabled ??
            false,
          companyAutoTopupThresholdCredits:
            updates.companyAutoTopupThresholdCredits ??
            prevConfig?.companyAutoTopupThresholdCredits ??
            matchedCreditGrant?.billingCreditAutoTopupThresholdCredits ??
            0,
          companyAutoTopupAmount:
            updates.companyAutoTopupAmount ??
            prevConfig?.companyAutoTopupAmount ??
            matchedCreditGrant?.billingCreditAutoTopupAmount ??
            0,
        };

        nextMap.set(id, updatedConfig);

        debouncedPreviewCheckout({ autoTopupConfigs: nextMap });

        return nextMap;
      });
    },
    [debouncedPreviewCheckout, planCreditGrants],
  );

  const updateUsageBasedEntitlementQuantity = useCallback(
    (id: string, updatedQuantity: number) => {
      setUsageBasedEntitlements((prev) => {
        const updated = prev.map((entitlement) =>
          entitlement.id === id
            ? {
                ...entitlement,
                quantity: updatedQuantity,
              }
            : entitlement,
        );

        debouncedPreviewCheckout({
          payInAdvanceEntitlements: updated.filter(
            ({ priceBehavior }) =>
              priceBehavior === EntitlementPriceBehavior.PayInAdvance,
          ),
        });

        return updated;
      });
    },
    [debouncedPreviewCheckout],
  );

  const updateCreditBundleCount = useCallback(
    (id: string, updatedCount: number) => {
      // Merge against the ref (updated synchronously) so rapid successive edits
      // don't preview a stale snapshot, without putting a side effect in the
      // setBundleCounts updater (which must stay pure).
      const nextCounts = { ...bundleCountsRef.current, [id]: updatedCount };
      bundleCountsRef.current = nextCounts;
      setBundleCounts(nextCounts);

      debouncedPreviewCheckout({
        creditBundles: deriveCreditBundles(
          data?.creditBundles,
          bundleGatingPlanId,
          nextCounts,
        ),
      });
    },
    [bundleGatingPlanId, data?.creditBundles, debouncedPreviewCheckout],
  );

  const updateCustomCreditAmount = useCallback(
    (creditId: string, quantity: number) => {
      const nextQuantities = {
        ...customCreditQuantitiesRef.current,
        [creditId]: quantity,
      };
      customCreditQuantitiesRef.current = nextQuantities;
      setCustomCreditQuantities(nextQuantities);

      debouncedPreviewCheckout({
        customCreditAmounts: deriveCustomCreditAmounts(
          data?.customCreditAmounts,
          nextQuantities,
        ),
      });
    },
    [data?.customCreditAmounts, debouncedPreviewCheckout],
  );

  const toggleCreditBundle = useCallback(
    (id: string) => {
      // Individual purchasing caps the quantity of each bundle at one, but any
      // number of distinct bundles can be bought together, so toggle just this
      // bundle rather than replacing the whole map.
      const nextCounts = { ...bundleCountsRef.current };
      if (nextCounts[id]) {
        delete nextCounts[id];
      } else {
        nextCounts[id] = 1;
      }

      bundleCountsRef.current = nextCounts;
      setBundleCounts(nextCounts);

      handlePreviewCheckout({
        creditBundles: deriveCreditBundles(
          data?.creditBundles,
          bundleGatingPlanId,
          nextCounts,
        ),
      });
    },
    [bundleGatingPlanId, data?.creditBundles, handlePreviewCheckout],
  );

  const updateAddOnEntitlementQuantity = useCallback(
    (id: string, updatedQuantity: number) => {
      setAddOnUsageBasedEntitlements((prev) => {
        const updated = prev.map((entitlement) =>
          entitlement.id === id
            ? {
                ...entitlement,
                quantity: updatedQuantity,
              }
            : entitlement,
        );

        const updatedAddOnPayInAdvanceEntitlements = updated.filter(
          (entitlement) =>
            entitlement.priceBehavior === EntitlementPriceBehavior.PayInAdvance,
        );
        debouncedPreviewCheckout({
          addOnPayInAdvanceEntitlements: updatedAddOnPayInAdvanceEntitlements,
        });

        return updated;
      });
    },
    [debouncedPreviewCheckout],
  );

  const updatePromoCode = useCallback(
    async (code: string | null) => {
      handlePreviewCheckout({ promoCode: code });
    },
    [handlePreviewCheckout],
  );

  const handleClose = useCallback(() => {
    clearCheckoutState();
    setLayout("portal");
  }, [setLayout, clearCheckoutState]);

  // this is needed to run the `selectPlan` logic on initial load
  // if the user is already on an available plan
  const hasInitializedPlan = useRef(false);

  // A plan the customer picked (selectedPlanId) was previewed as they chose
  // it, so only a plan the dialog opened on is selected here.
  useEffect(() => {
    if (
      !hasInitializedPlan.current &&
      selectedPlan &&
      selectedPlanId === undefined
    ) {
      hasInitializedPlan.current = true;
      const shouldTrial =
        checkoutState?.startTrialIfAvailable &&
        !(isTrialing && selectedPlan.current) &&
        selectedPlan.isTrialable &&
        selectedPlan.companyCanTrial;
      selectPlan({ plan: selectedPlan, period: planPeriod, shouldTrial });
    }
    // startTrialIfAvailable is set once by initializeWithPlan and is stable
    // for the dialog's lifetime; intentionally excluded from deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPlan, selectedPlanId, planPeriod, selectPlan]);

  useLayoutEffect(() => {
    const element = dialogRef.current;
    if (layout !== "checkout" || !element) {
      return;
    }

    const isParentBody = element.parentElement === document.body;
    setIsModal(isParentBody);

    if (element.open) {
      return;
    }

    if (isParentBody) {
      element.showModal();
    } else {
      element.show();
    }
  }, [layout]);

  useLayoutEffect(() => {
    stageRef.current?.scrollTo({
      top: 0,
      left: 0,
      behavior: "smooth",
    });
  }, [effectiveCheckoutStage]);

  useLayoutEffect(() => {
    if (charges) {
      sidebarRef.current?.scrollTo({
        top: 0,
        left: 0,
        behavior: "smooth",
      });
    }
  }, [charges]);

  const activeCheckoutStage = checkoutStages.find(
    (stage) => stage.id === effectiveCheckoutStage,
  );

  // Filter stages for breadcrumb display based on hideSkippedStages
  const visibleStages = useMemo(() => {
    if (!checkoutState?.hideSkippedStages) {
      return checkoutStages;
    }

    // Hide stages that were bypassed
    return checkoutStages.filter((stage) => {
      if (stage.id === "plan" && checkoutState.bypassPlanSelection) {
        return false;
      }
      if (stage.id === "usage" && checkoutState.bypassUsageSelection) {
        return false;
      }
      if (stage.id === "addons" && checkoutState.bypassAddOnSelection) {
        return false;
      }
      if (
        stage.id === "addonsUsage" &&
        checkoutState.bypassAddOnUsageSelection
      ) {
        return false;
      }
      if (stage.id === "credits" && checkoutState.bypassCreditsSelection) {
        return false;
      }
      return true;
    });
  }, [checkoutStages, checkoutState]);

  // Filter stages for navigation (always excludes bypassed stages)
  const navigableStages = useMemo(() => {
    return checkoutStages.filter((stage) => {
      if (stage.id === "plan" && checkoutState?.bypassPlanSelection) {
        return false;
      }
      if (stage.id === "usage" && checkoutState?.bypassUsageSelection) {
        return false;
      }
      if (stage.id === "addons" && checkoutState?.bypassAddOnSelection) {
        return false;
      }
      if (
        stage.id === "addonsUsage" &&
        checkoutState?.bypassAddOnUsageSelection
      ) {
        return false;
      }
      if (stage.id === "credits" && checkoutState?.bypassCreditsSelection) {
        return false;
      }
      return true;
    });
  }, [
    checkoutStages,
    checkoutState?.bypassPlanSelection,
    checkoutState?.bypassUsageSelection,
    checkoutState?.bypassAddOnSelection,
    checkoutState?.bypassAddOnUsageSelection,
    checkoutState?.bypassCreditsSelection,
  ]);

  // Show loading overlay while bypass mode resolves initial stage
  const shouldShowBypassOverlay = isBypassLoading;

  const canCheckout = data?.capabilities?.checkout ?? true;
  if (!canCheckout) {
    return null;
  }

  if (hasNoUsableCurrency) {
    return (
      <Dialog
        ref={setDialog}
        isModal={isModal}
        size="lg"
        top={top}
        onClose={handleClose}
        {...(!isModal && { open: layout === "checkout" })}
      >
        <DialogContent>
          <Flex
            $flexGrow={1}
            $alignItems="center"
            $justifyContent="center"
            $padding="2rem"
          >
            <InvalidCurrencyNotice invalidEntries={invalidFilterEntries} />
          </Flex>
        </DialogContent>
      </Dialog>
    );
  }

  if (currencyPeriodMismatch) {
    return (
      <Dialog
        ref={setDialog}
        isModal={isModal}
        size="lg"
        top={top}
        onClose={handleClose}
        {...(!isModal && { open: layout === "checkout" })}
      >
        <DialogContent>
          <Flex
            $flexGrow={1}
            $alignItems="center"
            $justifyContent="center"
            $padding="2rem"
          >
            <CurrencyPeriodMismatchNotice
              currency={effectiveCurrency}
              period={planPeriod}
            />
          </Flex>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog
      ref={setDialog}
      isModal={isModal}
      size="lg"
      top={top}
      onClose={handleClose}
      {...(!isModal && { open: layout === "checkout" })}
    >
      {shouldShowBypassOverlay && (
        <Overlay $justifyContent="center" $alignItems="center">
          <Loader $color={settings.theme.primary} $size="2xl" />
        </Overlay>
      )}

      <DialogHeader bordered onClose={handleClose}>
        <Flex
          $flexWrap="wrap"
          $gap="0.5rem"
          $viewport={{
            md: {
              $gap: "1rem",
            },
          }}
        >
          {visibleStages.map((stage, index, stages) => (
            <Navigation
              key={stage.id}
              name={stage.name}
              index={index}
              activeIndex={visibleStages.findIndex(
                (s) => s.id === effectiveCheckoutStage,
              )}
              isLast={index === stages.length - 1}
              onSelect={() => {
                // Clear bypass state when user manually navigates back to plan stage
                if (stage.id === "plan" && checkoutState?.bypassPlanSelection) {
                  setCheckoutState({
                    ...checkoutState,
                    planId: undefined,
                    bypassPlanSelection: false,
                  });
                }
                setCheckoutStage(stage.id);
              }}
            />
          ))}
        </Flex>
      </DialogHeader>

      <DialogContent ref={contentRef}>
        <Flex
          ref={stageRef}
          $flexDirection="column"
          $flexGrow={1}
          $gap="1.5rem"
          $padding="1.5rem"
          $backgroundColor={
            isLightBackground
              ? "hsla(0, 0%, 0%, 0.025)"
              : "hsla(0, 0%, 100%, 0.025)"
          }
          $overflow="auto"
          $viewport={{
            md: {
              $padding: "2rem 2.5rem 2rem 2.5rem",
            },
          }}
        >
          <Flex
            $flexDirection="column"
            $flexWrap="wrap"
            $gap="1.5rem"
            $viewport={{
              md: {
                $flexDirection: "row",
                $justifyContent: "space-between",
                $alignItems: "start",
                $gap: "1rem",
              },
            }}
          >
            {activeCheckoutStage && (
              <Flex $flexDirection="column" $gap="0.25rem">
                {activeCheckoutStage.label && (
                  <Text
                    as="h3"
                    display="heading3"
                    style={{ marginBottom: "0.5rem" }}
                  >
                    {activeCheckoutStage.label}
                  </Text>
                )}

                {activeCheckoutStage.description && (
                  <Text as="p">{activeCheckoutStage.description}</Text>
                )}
              </Flex>
            )}

            {effectiveCheckoutStage === "plan" && (
              <Flex $alignItems="center" $gap="0.75rem">
                {showPlanCurrencySelector && (
                  <CurrencyToggle
                    currencies={currencies}
                    selectedCurrency={effectiveCurrency}
                    onSelect={setSelectedCurrency}
                  />
                )}

                {showPeriodToggle && availablePeriods.length > 1 && (
                  <PeriodToggle
                    portal={dialogElement}
                    options={availablePeriods}
                    selectedOption={planPeriod}
                    selectedPlan={selectedPlan}
                    currency={hasCurrency ? effectiveCurrency : undefined}
                    onSelect={changePlanPeriod}
                  />
                )}
              </Flex>
            )}

            {effectiveCheckoutStage === "checkout" &&
              showCheckoutCurrencySelector && (
                <Flex $alignItems="center" $gap="0.75rem">
                  <CurrencyToggle
                    currencies={checkoutStageCurrencies}
                    selectedCurrency={effectiveCurrency}
                    onSelect={setSelectedCurrency}
                  />
                </Flex>
              )}
          </Flex>

          {isPending ? (
            <Flex
              $width="100%"
              $height="100%"
              $alignItems="center"
              $justifyContent="center"
              $padding={`${settings.theme.card.padding / TEXT_BASE_SIZE}rem`}
            >
              <Loader $size="2xl" />
            </Flex>
          ) : effectiveCheckoutStage === "plan" ? (
            <Plan
              portal={dialogElement}
              isLoading={isLoading}
              period={planPeriod}
              plans={availablePlans}
              selectedPlan={selectedPlan}
              selectPlan={selectPlan}
              shouldTrial={shouldTrial}
              currency={hasCurrency ? effectiveCurrency : undefined}
            />
          ) : effectiveCheckoutStage === "autoTopup" ? (
            <AutoTopup
              isLoading={isLoading}
              planCreditGrants={planCreditGrants}
              autoTopupConfigs={autoTopupConfigs}
              updateAutoTopupConfig={updateAutoTopupConfig}
              currency={hasCurrency ? selectedCurrency : undefined}
            />
          ) : effectiveCheckoutStage === "usage" ? (
            <Quantity
              portal={dialogElement}
              isLoading={isLoading}
              period={planPeriod}
              selectedPlan={selectedPlan}
              entitlements={payInAdvanceEntitlements}
              updateQuantity={updateUsageBasedEntitlementQuantity}
              currency={hasCurrency ? effectiveCurrency : undefined}
            />
          ) : effectiveCheckoutStage === "addons" ? (
            <AddOns
              isLoading={isLoading}
              period={planPeriod}
              addOns={addOns}
              toggle={(id) => toggleAddOn(id)}
              currency={hasCurrency ? effectiveCurrency : undefined}
            />
          ) : effectiveCheckoutStage === "addonsUsage" ? (
            <Quantity
              portal={dialogElement}
              isLoading={isLoading}
              period={planPeriod}
              selectedPlan={selectedPlan}
              entitlements={addOnPayInAdvanceEntitlements}
              updateQuantity={updateAddOnEntitlementQuantity}
              currency={hasCurrency ? effectiveCurrency : undefined}
            />
          ) : effectiveCheckoutStage === "credits" ? (
            <Credits
              isLoading={isLoading}
              bundles={creditBundles}
              customCreditAmounts={customCreditAmounts}
              isIndividualPurchase={isIndividualBundlePurchase}
              updateCount={updateCreditBundleCount}
              updateCustomCreditAmount={updateCustomCreditAmount}
              toggle={toggleCreditBundle}
              currency={hasCurrency ? effectiveCurrency : undefined}
            />
          ) : (
            effectiveCheckoutStage === "checkout" && (
              <Checkout
                collectTaxId={collectTaxId}
                customCheckoutFields={data?.customCheckoutFields}
                customFieldValues={customFieldValues}
                isPaymentMethodRequired={isPaymentMethodRequired}
                onCustomFieldChange={handleCustomFieldChange}
                taxIdValues={taxIdValues}
                onTaxIdChange={setTaxIdValues}
                onTaxIdBlur={() => void saveTaxId({ refreshPreview: true })}
                taxIdError={taxIdError}
                optInRequired={optInRequired}
                optInTitle={optInTitle}
                optInText={optInText}
                optInAccepted={optInAccepted}
                setOptInAccepted={setOptInAccepted}
                paymentMethodId={paymentMethodId}
                setPaymentMethodId={(id) => setPaymentMethodId(id)}
                promoCode={promoCode}
                updatePromoCode={updatePromoCode}
                confirmPaymentIntentProps={confirmPaymentIntentProps}
                financeData={charges}
                onPaymentMethodSaved={handlePreviewCheckout}
              />
            )
          )}
        </Flex>

        <SubscriptionSidebar
          ref={sidebarRef}
          portal={dialogElement}
          planPeriod={planPeriod}
          selectedPlan={selectedPlan}
          autoTopupConfigs={autoTopupConfigs}
          addOns={addOns}
          usageBasedEntitlements={usageBasedEntitlements}
          addOnUsageBasedEntitlements={addOnUsageBasedEntitlements}
          addOnPayInAdvanceEntitlements={addOnPayInAdvanceEntitlements}
          creditBundles={creditBundles}
          customCreditAmounts={customCreditAmounts}
          customFieldValues={customFieldValues}
          hasIncompleteRequiredCustomFields={hasIncompleteRequiredCustomFields}
          ensureTaxIdSaved={saveTaxId}
          isCreditOnlyPurchase={isCreditOnlyPurchase}
          charges={charges}
          checkoutStage={effectiveCheckoutStage}
          checkoutStages={navigableStages}
          error={error}
          isLoading={isLoading}
          isPaymentMethodRequired={isPaymentMethodRequired}
          optInRequired={optInRequired}
          optInAccepted={optInAccepted}
          paymentMethodId={paymentMethodId}
          promoCode={promoCode}
          setCheckoutStage={(stage) => setCheckoutStage(stage)}
          setError={(msg) => setError(msg)}
          setIsLoading={setIsLoading}
          updatePromoCode={updatePromoCode}
          shouldTrial={shouldTrial}
          setConfirmPaymentIntent={setConfirmPaymentIntentProps}
          willTrialWithoutPaymentMethod={willTrialWithoutPaymentMethod}
          willScheduleDowngrade={willScheduleDowngrade}
          currency={hasCurrency ? effectiveCurrency : undefined}
        />
      </DialogContent>
    </Dialog>
  );
};
