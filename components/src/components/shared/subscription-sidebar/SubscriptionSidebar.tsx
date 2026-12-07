import {
  forwardRef,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import {
  CheckoutBundlePurchaseBehavior,
  EntitlementPriceBehavior,
  ProrationBehavior,
  ResponseError,
  type PreviewSubscriptionFinanceResponseData,
} from "../../../api/checkoutexternal";
import { useEmbed, useIsLightBackground } from "../../../hooks";
import { useTranslation } from "../../../localization";
import type {
  AutoTopupConfig,
  CreditBundle,
  CurrentUsageBasedEntitlement,
  CustomCreditAmount,
  SelectedPlan,
  UsageBasedEntitlement,
} from "../../../types";
import {
  ChargeType,
  buildAddOnRequestBody,
  buildAutoTopupRequestBody,
  buildCreditBundlesRequestBody,
  buildCustomCreditAmountsRequestBody,
  buildPayInAdvanceRequestBody,
  calculateQuantityCost,
  customCreditAmountPrice,
  entitlementHasCost,
  extractCurrentUsageBasedEntitlements,
  formatBundleExpiry,
  formatCurrency,
  formatNumber,
  formatOrdinal,
  getAddOnPrice,
  getBillingPreviewText,
  getDisplayedPlanCreditGrants,
  getEntitlementPrice,
  getFeatureName,
  getPlanPrice,
  getSubscriptionDiscount,
  getSubscriptionInterval,
  getSubscriptionPeriod,
  groupPlanCreditGrants,
  hasMeteredCosts,
  isScheduledCheckoutConflictMessage,
  mergeCompanyGrants,
  shortenPeriod,
  toPrettyDate,
} from "../../../utils";
import { Box, Button, Flex, Icon, Text, type BoxProps } from "../../ui";
import { type CheckoutStage } from "../checkout-dialog";

import { CheckoutStageButton } from "./CheckoutStageButton";
import { EntitlementRow } from "./EntitlementRow";
import { Proration } from "./Proration";

interface SubscriptionSidebarProps extends Omit<BoxProps, "children"> {
  portal?: HTMLElement | null;
  planPeriod: string;
  selectedPlan?: SelectedPlan;
  autoTopupConfigs?: Map<string, AutoTopupConfig>;
  addOns: SelectedPlan[];
  creditBundles?: CreditBundle[];
  customCreditAmounts?: CustomCreditAmount[];
  customFieldValues?: Record<string, string>;
  hasIncompleteRequiredCustomFields?: boolean;
  /**
   * Flushes an entered-but-unsaved tax ID before checkout. Resolves false
   * when the write fails, in which case checkout must not proceed — the
   * invoice would silently miss the tax ID the customer supplied.
   */
  ensureTaxIdSaved?: () => Promise<boolean>;
  isCreditOnlyPurchase?: boolean;
  usageBasedEntitlements: UsageBasedEntitlement[];
  addOnUsageBasedEntitlements?: UsageBasedEntitlement[];
  addOnPayInAdvanceEntitlements?: UsageBasedEntitlement[];
  charges?: PreviewSubscriptionFinanceResponseData;
  checkoutStage?: string;
  checkoutStages?: CheckoutStage[];
  error?: string;
  isLoading: boolean;
  isPaymentMethodRequired: boolean;
  optInRequired?: boolean;
  optInAccepted?: boolean;
  paymentMethodId?: string;
  promoCode?: string | null;
  setCheckoutStage?: (stage: string) => void;
  setError: (msg?: string) => void;
  setIsLoading: React.Dispatch<React.SetStateAction<boolean>>;
  updatePromoCode?: (code: string | null) => void;
  showHeader?: boolean;
  shouldTrial?: boolean;
  currency?: string;
  willTrialWithoutPaymentMethod?: boolean;
  willScheduleDowngrade?: boolean;
  setConfirmPaymentIntent: (params: {
    clientSecret: string;
    callback: (confirmed: boolean, message?: string) => void;
  }) => void;
}

export const SubscriptionSidebar = forwardRef<
  HTMLDivElement | null,
  SubscriptionSidebarProps
>(
  (
    {
      portal,
      planPeriod,
      selectedPlan,
      autoTopupConfigs,
      addOns,
      creditBundles = [],
      customCreditAmounts = [],
      customFieldValues = {},
      hasIncompleteRequiredCustomFields = false,
      ensureTaxIdSaved,
      isCreditOnlyPurchase = false,
      usageBasedEntitlements,
      addOnUsageBasedEntitlements = [],
      addOnPayInAdvanceEntitlements = [],
      charges,
      checkoutStage,
      checkoutStages,
      error,
      isLoading,
      isPaymentMethodRequired,
      optInRequired = false,
      optInAccepted = false,
      paymentMethodId,
      promoCode,
      setCheckoutStage,
      setError,
      setIsLoading,
      updatePromoCode,
      showHeader = true,
      shouldTrial = false,
      currency,
      willTrialWithoutPaymentMethod = false,
      willScheduleDowngrade = false,
      setConfirmPaymentIntent,
      ...rest
    },
    ref,
  ) => {
    const resolvedPortal = portal || document.body;

    const { t, locale } = useTranslation();

    const {
      data,
      settings,
      layout,
      setLayout,
      checkout,
      checkoutState,
      finishCheckout,
      unsubscribe,
    } = useEmbed();

    const isIndividualBundlePurchase =
      data?.checkoutSettings.bundlePurchaseBehavior ===
      CheckoutBundlePurchaseBehavior.Individual;

    const isLightBackground = useIsLightBackground();

    const buttonRef = useRef<HTMLDivElement>(null);

    const [isButtonInView, setIsButtonInView] = useState(false);
    const [unpaidInvoiceUrl, setUnpaidInvoiceUrl] = useState<string>();

    const {
      currentPlan,
      currentAddOns,
      currentEntitlements,
      currentUsageBasedEntitlements,
      billingSubscription,
      paymentMethod,
      trialPaymentMethodRequired,
    } = useMemo(() => {
      const currentEntitlements = data?.featureUsage?.features || [];

      return {
        currentPlan: data?.company?.plan,
        currentAddOns: data?.company?.addOns || [],
        currentEntitlements,
        currentUsageBasedEntitlements: extractCurrentUsageBasedEntitlements(
          currentEntitlements,
          planPeriod,
        ),
        billingSubscription: data?.company?.billingSubscription,
        paymentMethod: data?.subscription?.paymentMethod,
        trialPaymentMethodRequired: data?.trialPaymentMethodRequired === true,
      };
    }, [
      planPeriod,
      data?.company?.addOns,
      data?.company?.billingSubscription,
      data?.company?.plan,
      data?.featureUsage?.features,
      data?.subscription?.paymentMethod,
      data?.trialPaymentMethodRequired,
    ]);

    const planCreditGrants = useMemo(() => {
      const grants = mergeCompanyGrants(
        selectedPlan?.includedCreditGrants,
        data?.company?.plan?.includedCreditGrants,
      );

      return grants;
    }, [
      selectedPlan?.includedCreditGrants,
      data?.company?.plan?.includedCreditGrants,
    ]);

    // Per-credit composition of the selected plan's grants, used to surface
    // the credits a pay-in-advance license quantity includes. A credit the
    // catalog hides from the plan card is left out here too.
    const planCredits = useMemo(
      () => groupPlanCreditGrants(getDisplayedPlanCreditGrants(selectedPlan)),
      [selectedPlan],
    );

    const { payInAdvanceEntitlements } = useMemo(() => {
      const payAsYouGoEntitlements: UsageBasedEntitlement[] = [];
      const payInAdvanceEntitlements = usageBasedEntitlements.filter(
        (entitlement) => {
          if (
            entitlement.priceBehavior === EntitlementPriceBehavior.PayAsYouGo
          ) {
            payAsYouGoEntitlements.push(entitlement);
          }

          return (
            entitlement.priceBehavior === EntitlementPriceBehavior.PayInAdvance
          );
        },
      );

      return { payAsYouGoEntitlements, payInAdvanceEntitlements };
    }, [usageBasedEntitlements]);

    const { subscriptionPrice, subscriptionTotal, subscriptionCurrency } =
      useMemo(() => {
        let planPrice: number | undefined;
        let resolvedCurrency: string | undefined;

        if (selectedPlan) {
          const planBillingPrice = getPlanPrice(
            selectedPlan,
            planPeriod,
            { useSelectedPeriod: true },
            currency,
          );

          planPrice = planBillingPrice?.price;
          resolvedCurrency = planBillingPrice?.currency;
        } else if (typeof currentPlan?.planPrice === "number") {
          planPrice = currentPlan.planPrice;
          resolvedCurrency = billingSubscription?.currency;
        }

        // With no plan picked yet, fall back to the checkout's currency so the
        // total isn't formatted in the USD default.
        resolvedCurrency ??= currency;

        let total = 0;

        if (planPrice) {
          total += planPrice;
        }

        const addOnCost = addOns.reduce((sum, addOn) => {
          // One-time charges are billed once at checkout and do not recur; they
          // should not contribute to the recurring monthly/yearly total.
          if (addOn.isSelected && addOn.chargeType !== ChargeType.oneTime) {
            sum += getAddOnPrice(addOn, planPeriod, currency)?.price ?? 0;
          }

          return sum;
        }, 0);
        total += addOnCost;

        const payInAdvanceCost = payInAdvanceEntitlements.reduce(
          (sum, entitlement) =>
            sum +
            calculateQuantityCost(
              getEntitlementPrice(entitlement, planPeriod, currency),
              entitlement.quantity,
            ),
          0,
        );
        total += payInAdvanceCost;

        const addOnPayInAdvanceCost = addOnPayInAdvanceEntitlements.reduce(
          (sum, entitlement) =>
            sum +
            calculateQuantityCost(
              getEntitlementPrice(entitlement, planPeriod, currency),
              entitlement.quantity,
            ),
          0,
        );
        total += addOnPayInAdvanceCost;

        return {
          subscriptionPrice: formatCurrency(total, {
            locale,
            currency: resolvedCurrency,
          }),
          subscriptionTotal: total,
          subscriptionCurrency: resolvedCurrency,
        };
      }, [
        selectedPlan,
        currentPlan,
        billingSubscription?.currency,
        planPeriod,
        addOns,
        payInAdvanceEntitlements,
        addOnPayInAdvanceEntitlements,
        currency,
        locale,
      ]);

    const {
      amountOff,
      discountAmount,
      dueNow,
      newCharges,
      percentOff,
      periodEnd,
      periodStart,
      proration,
      taxAmount,
      taxDescription,
    } = useMemo(() => {
      return {
        amountOff: charges?.amountOff ?? 0,
        discountAmount: charges?.discountAmount ?? 0,
        dueNow: charges?.dueNow ?? 0,
        newCharges: charges?.newCharges ?? 0,
        percentOff: charges?.percentOff ?? 0,
        periodEnd: charges?.periodEnd,
        periodStart: charges?.periodStart,
        proration: charges?.proration ?? 0,
        taxAmount: charges?.taxAmount ?? 0,
        taxDescription: charges?.taxDisplayName,
      };
    }, [charges]);

    // The subscription renews on its billing-cycle anchor (period end), not the
    // start of the current period. These differ once a mid-cycle change made via
    // a Stripe subscription schedule shortens the current period while keeping
    // the original anchor. Fall back to periodStart for API responses that predate
    // period_end: the generated model always calls `new Date(json["period_end"])`,
    // so an absent field deserializes to an Invalid Date (not undefined) — guard on
    // validity rather than nullishness.
    const renewDate =
      periodEnd && !Number.isNaN(periodEnd.getTime()) ? periodEnd : periodStart;

    // The credits a pay-in-advance license row includes ("Includes 600
    // credits/mo"), with the mid-period delta when the quantity grows.
    const renderEntitlementCredits = (
      entitlement: UsageBasedEntitlement,
      previousQuantity?: number,
    ) => {
      const licenseId = entitlement.feature?.licenseId;
      const credit = licenseId
        ? planCredits.find((planCredit) =>
            planCredit.perLicenseGrants.some(
              (grant) => grant.licenseId === licenseId,
            ),
          )
        : undefined;
      const perLicenseGrant = credit?.perLicenseGrants.find(
        (grant) => grant.licenseId === licenseId,
      );
      if (!credit || !perLicenseGrant || !credit.period) {
        return null;
      }

      const includedCredits = perLicenseGrant.amount * entitlement.quantity;
      const addedCredits =
        typeof previousQuantity === "number"
          ? perLicenseGrant.amount * (entitlement.quantity - previousQuantity)
          : 0;
      const prorationBehavior = data?.checkoutSettings?.prorationBehavior;
      const deferredDelta =
        prorationBehavior === ProrationBehavior.CreateProrations;

      return (
        <Flex
          $justifyContent="space-between"
          $alignItems="baseline"
          $flexWrap="wrap"
          $gap="1rem"
        >
          <Text
            style={{ opacity: 0.54 }}
            $size={0.875 * settings.theme.typography.text.fontSize}
            $color={settings.theme.typography.text.color}
          >
            {t("Includes X credits per period", {
              total: includedCredits,
              creditName: getFeatureName(credit, locale, includedCredits),
              period: shortenPeriod(credit.period, t),
            })}
          </Text>

          {addedCredits > 0 && (
            <Text
              $size={0.875 * settings.theme.typography.text.fontSize}
              $color="#22C55E"
            >
              {deferredDelta && renewDate
                ? t("Plus X credits on the day", {
                    amount: addedCredits,
                    day: formatOrdinal(renewDate.getDate(), t),
                  })
                : t("Plus X credits today", {
                    amount: addedCredits,
                  })}
            </Text>
          )}
        </Flex>
      );
    };

    const updatedUsageBasedEntitlements = useMemo(() => {
      const changedUsageBasedEntitlements: {
        previous: CurrentUsageBasedEntitlement;
        next: UsageBasedEntitlement;
      }[] = [];

      // Combine plan and add-on usage-based entitlements for comparison
      const allSelectedUsageBasedEntitlements = [
        ...usageBasedEntitlements,
        ...addOnUsageBasedEntitlements,
      ];

      const addedUsageBasedEntitlements = selectedPlan
        ? allSelectedUsageBasedEntitlements.reduce(
            (acc: UsageBasedEntitlement[], selected) => {
              if (!entitlementHasCost(selected)) {
                return acc;
              }

              const changed =
                selected.priceBehavior === EntitlementPriceBehavior.PayInAdvance
                  ? currentUsageBasedEntitlements.find(
                      (current) =>
                        current.entitlementId === selected.id &&
                        current.quantity !== selected.quantity,
                    )
                  : undefined;

              if (changed) {
                changedUsageBasedEntitlements.push({
                  previous: changed,
                  next: selected,
                });
              } else {
                acc.push(selected);
              }

              return acc;
            },
            [],
          )
        : [];

      const removedUsageBasedEntitlements = selectedPlan
        ? currentUsageBasedEntitlements.reduce(
            (acc: CurrentUsageBasedEntitlement[], current) => {
              if (!entitlementHasCost(current)) {
                return acc;
              }

              // Check if entitlement exists in either plan or add-on entitlements
              const existsInSelected = allSelectedUsageBasedEntitlements.some(
                (entitlement) =>
                  entitlement.id === current.entitlementId &&
                  entitlementHasCost(entitlement),
              );
              const match =
                !existsInSelected &&
                currentEntitlements.find(
                  (usage) => usage.entitlementId === current.entitlementId,
                );
              if (match) {
                acc.push({
                  ...match,
                  allocation: current.allocation,
                  usage: current.usage,
                  quantity: current.quantity,
                });
              }

              return acc;
            },
            [],
          )
        : [];

      const willUsageBasedEntitlementsChange =
        changedUsageBasedEntitlements.length > 0 ||
        addedUsageBasedEntitlements.length > 0 ||
        removedUsageBasedEntitlements.length > 0;

      return {
        changed: changedUsageBasedEntitlements,
        added: addedUsageBasedEntitlements,
        removed: removedUsageBasedEntitlements,
        willChange: willUsageBasedEntitlementsChange,
      };
    }, [
      selectedPlan,
      currentEntitlements,
      currentUsageBasedEntitlements,
      usageBasedEntitlements,
      addOnUsageBasedEntitlements,
    ]);

    // `getPlanPrice` only reads the recurring prices, so this excludes one-time
    // add-ons; those are listed separately and are not part of the recurring
    // total this section feeds.
    const selectedAddOnsWithPrice = useMemo(
      () =>
        addOns.filter(
          (addOn) =>
            addOn.isSelected &&
            getPlanPrice(addOn, planPeriod, undefined, currency)?.price,
        ),
      [addOns, planPeriod, currency],
    );

    const selectedOneTimeAddOns = useMemo(
      () =>
        addOns.filter(
          (addOn) =>
            addOn.isSelected &&
            addOn.chargeType === ChargeType.oneTime &&
            getAddOnPrice(addOn, planPeriod, currency)?.price,
        ),
      [addOns, planPeriod, currency],
    );

    const { removedAddOns, willAddOnsChange } = useMemo(() => {
      const addedAddOns = selectedAddOnsWithPrice.filter(
        (selected) =>
          !currentAddOns.some((current) => selected.id === current.id),
      );

      const removedAddOns = currentAddOns.filter(
        (current) =>
          current.planPrice &&
          current.planPeriod !== "one-time" &&
          !selectedAddOnsWithPrice.some(
            (selected) => current.id === selected.id,
          ),
      );

      const willAddOnsChange =
        removedAddOns.length > 0 || addedAddOns.length > 0;

      return {
        addedAddOns,
        removedAddOns,
        willAddOnsChange,
      };
    }, [currentAddOns, selectedAddOnsWithPrice]);

    const addedCreditBundles = useMemo(
      () => creditBundles.filter((bundle) => bundle.count > 0),
      [creditBundles],
    );

    const addedCustomCreditAmounts = useMemo(
      () => customCreditAmounts.filter((amount) => amount.quantity > 0),
      [customCreditAmounts],
    );

    // Only one-time charges (one-time add-ons, credits) and no change to
    // the recurring subscription: same plan, same period, same recurring
    // add-ons, same pay-in-advance quantities. Nothing is being subscribed to,
    // so the button should not say "Subscribe".
    const isOneTimeOnlyPurchase = useMemo(() => {
      if (!selectedPlan?.current) {
        return false;
      }

      const currentPeriod = getSubscriptionPeriod(billingSubscription);
      if (currentPeriod && currentPeriod !== planPeriod) {
        return false;
      }

      if (willAddOnsChange || updatedUsageBasedEntitlements.changed.length) {
        return false;
      }

      return (
        selectedOneTimeAddOns.length > 0 ||
        addedCreditBundles.length > 0 ||
        addedCustomCreditAmounts.length > 0
      );
    }, [
      selectedPlan,
      billingSubscription,
      planPeriod,
      willAddOnsChange,
      updatedUsageBasedEntitlements.changed.length,
      selectedOneTimeAddOns.length,
      addedCreditBundles.length,
      addedCustomCreditAmounts.length,
    ]);

    // A company trialing its current plan that changes nothing would only end
    // the trial and pay for a full period, so there is nothing to check out.
    const isUnchangedTrial = useMemo(() => {
      if (
        billingSubscription?.status !== "trialing" ||
        !selectedPlan?.current
      ) {
        return false;
      }

      const currentPeriod = getSubscriptionPeriod(billingSubscription);
      if (currentPeriod && currentPeriod !== planPeriod) {
        return false;
      }

      return (
        !willAddOnsChange &&
        updatedUsageBasedEntitlements.changed.length === 0 &&
        selectedOneTimeAddOns.length === 0 &&
        addedCreditBundles.length === 0 &&
        addedCustomCreditAmounts.length === 0
      );
    }, [
      selectedPlan,
      billingSubscription,
      planPeriod,
      willAddOnsChange,
      updatedUsageBasedEntitlements.changed.length,
      selectedOneTimeAddOns.length,
      addedCreditBundles.length,
      addedCustomCreditAmounts.length,
    ]);

    const discountApplied = useMemo(
      () => promoCode && (amountOff > 0 || percentOff > 0),
      [promoCode, amountOff, percentOff],
    );

    // The discount the checkout preview says will apply to the previewed
    // subscription — including any promo code entered during this checkout, and
    // richer coupon attributes (duration, duration_in_months) than the flat
    // amount_off/percent_off summary. Used to keep the billing preview copy
    // accurate when a coupon reduces the recurring amount.
    const subscriptionDiscount = useMemo(
      () =>
        getSubscriptionDiscount(
          charges?.discounts,
          subscriptionTotal,
          subscriptionCurrency,
          locale,
        ),
      [charges?.discounts, subscriptionTotal, subscriptionCurrency, locale],
    );

    const handleCheckout = useCallback(async () => {
      const planId = selectedPlan?.id;
      const currencyPrice = selectedPlan
        ? getPlanPrice(
            selectedPlan,
            planPeriod,
            { useSelectedPeriod: true },
            currency,
          )
        : undefined;
      const planPriceId =
        currencyPrice?.id ??
        (planPeriod === "year"
          ? selectedPlan?.yearlyPrice
          : planPeriod === "quarter"
            ? selectedPlan?.quarterlyPrice
            : selectedPlan?.monthlyPrice
        )?.id;

      try {
        if ((!planId || !planPriceId) && !isCreditOnlyPurchase) {
          throw new Error(t("Selected plan or associated price is missing."));
        }

        setError(undefined);
        setUnpaidInvoiceUrl(undefined);
        setIsLoading(true);

        if (ensureTaxIdSaved && !(await ensureTaxIdSaved())) {
          setIsLoading(false);
          setError(t("Tax ID save error"));
          return;
        }

        const autoTopupRequestBody = buildAutoTopupRequestBody({
          creditGrants: planCreditGrants,
          autoTopupConfigs,
        });

        const planPayInAdvanceRequestBody = buildPayInAdvanceRequestBody({
          entitlements: payInAdvanceEntitlements,
          period: planPeriod,
          currency,
        });

        const addOnPayInAdvanceRequestBody = buildPayInAdvanceRequestBody({
          entitlements: addOnPayInAdvanceEntitlements,
          period: planPeriod,
          currency,
        });

        const addOnRequestBody = buildAddOnRequestBody({
          addOns,
          period: planPeriod,
          shouldTrial,
          currency,
        });

        const creditBundlesRequestBody =
          buildCreditBundlesRequestBody(creditBundles);

        const checkoutResponseFromBackend = await checkout({
          newPlanId: isCreditOnlyPurchase ? "" : (planId ?? ""),
          newPriceId: isCreditOnlyPurchase ? "" : (planPriceId ?? ""),
          addOnIds: isCreditOnlyPurchase ? [] : addOnRequestBody,
          autoTopupOverrides: isCreditOnlyPurchase ? [] : autoTopupRequestBody,
          payInAdvance: isCreditOnlyPurchase
            ? []
            : [...planPayInAdvanceRequestBody, ...addOnPayInAdvanceRequestBody],
          creditBundles: creditBundlesRequestBody,
          customCreditAmounts:
            buildCustomCreditAmountsRequestBody(customCreditAmounts),
          customFieldValues: Object.entries(customFieldValues).map(
            ([id, value]) => ({ id, value }),
          ),
          skipTrial: !shouldTrial,
          optInAccepted,
          ...(paymentMethodId && { paymentMethodId }),
          ...(promoCode && { promoCode }),
        });

        if (
          checkoutResponseFromBackend?.data.confirmPaymentIntentClientSecret
        ) {
          setConfirmPaymentIntent({
            clientSecret:
              checkoutResponseFromBackend?.data
                .confirmPaymentIntentClientSecret,
            callback: (confirmed: boolean, message?: string) => {
              if (typeof confirmed === "undefined") {
                return;
              }

              console.debug(
                "Payment intent has confirmed. Result: ",
                confirmed,
              );
              setIsLoading(false);
              if (!confirmed) {
                // Nothing lands until the payment is confirmed, so the plan
                // is as it was.
                setError(
                  message
                    ? `${message} ${t("Your plan has not changed. Try another payment method.")}`
                    : t(
                        "Error processing payment. Please try a different payment method.",
                      ),
                );
                setLayout("checkout");
              } else {
                finishCheckout(checkoutResponseFromBackend?.data);
                setLayout("portal");
              }
            },
          });
        } else if (checkoutResponseFromBackend?.data.paymentFailure) {
          // The change has landed and its charge has not been paid: stay
          // here to say so rather than closing on what looks like success.
          const { invoiceUrl, message } =
            checkoutResponseFromBackend.data.paymentFailure;
          setIsLoading(false);
          setUnpaidInvoiceUrl(invoiceUrl ?? undefined);
          setError(
            t("Your plan has changed, but the payment failed: (message)", {
              message,
            }),
          );
        } else {
          setIsLoading(false);
          setLayout("portal");
        }
      } catch (err) {
        setIsLoading(false);
        setLayout("checkout");

        if (err instanceof ResponseError) {
          if (err.response.status === 401) {
            setError(t("Session expired. Please refresh and try again."));
            return;
          }

          // Read the body once; the `data.error` string is what the API
          // helpers in lib/web/helpers.go put under the top-level error key.
          let data:
            { error?: unknown; problems?: { code?: unknown }[] } | undefined;
          try {
            data = await err.response.json();
          } catch {
            data = undefined;
          }

          // A declined charge: the error is the provider's reason, written
          // for the cardholder.
          if (
            err.response.status === 402 &&
            typeof data?.error === "string" &&
            data.error !== ""
          ) {
            const unchanged = data.problems?.some(
              (problem) => problem.code === "payment_declined",
            );
            setError(
              unchanged
                ? `${data.error} ${t("Your plan has not changed. Try another payment method.")}`
                : data.error,
            );
            return;
          }

          if (
            err.response.status === 409 &&
            isScheduledCheckoutConflictMessage(data?.error)
          ) {
            setError(
              t(
                "Downgrade pending. Cancel the scheduled downgrade before making another change.",
              ),
            );
            return;
          }
        }

        // Default fallback. The original copy assumed every checkout error
        // was a payment-method problem; that's right for Stripe-rejection
        // failures (handled in the confirmPaymentIntent callback above), but
        // misleading for transport / API errors. Keep the "try a different
        // payment method" hint for now — broader copy review is out of scope.
        setError(
          t("Error processing payment. Please try a different payment method."),
        );
      }
    }, [
      t,
      checkout,
      setConfirmPaymentIntent,
      paymentMethodId,
      planPeriod,
      selectedPlan,
      planCreditGrants,
      autoTopupConfigs,
      addOns,
      creditBundles,
      customCreditAmounts,
      isCreditOnlyPurchase,
      setError,
      setIsLoading,
      setLayout,
      payInAdvanceEntitlements,
      addOnPayInAdvanceEntitlements,
      shouldTrial,
      promoCode,
      optInAccepted,
      finishCheckout,
      currency,
      customFieldValues,
      ensureTaxIdSaved,
    ]);

    const handleUnsubscribe = useCallback(async () => {
      try {
        setError(undefined);
        setIsLoading(true);

        await unsubscribe();

        setIsLoading(false);
        setLayout("portal");
      } catch {
        setIsLoading(false);
        setLayout("unsubscribe");
        setError(t("Unsubscribe failed"));
      }
    }, [t, unsubscribe, setError, setIsLoading, setLayout]);

    const isSelectedPlanTrialable =
      selectedPlan?.companyCanTrial === true &&
      selectedPlan?.isTrialable === true;

    const button = useMemo(() => {
      const hasEntitlementDowngrade =
        payInAdvanceEntitlements.some((e) => e.quantity < e.usage) ||
        addOnPayInAdvanceEntitlements.some((e) => e.quantity < e.usage);
      const canCheckout =
        error !== t("Downgrade not permitted.") && !hasEntitlementDowngrade;
      const isSticky = !isButtonInView;

      switch (layout) {
        case "checkout":
          return (
            <CheckoutStageButton
              canCheckout={canCheckout}
              isLoading={isLoading}
              isSticky={isSticky}
              inEditMode={settings.mode === "edit"}
              checkoutStage={checkoutStage}
              setCheckoutStage={setCheckoutStage}
              checkoutStages={checkoutStages}
              hasPlan={typeof selectedPlan !== "undefined"}
              isPaymentMethodRequired={isPaymentMethodRequired}
              optInRequired={optInRequired}
              optInAccepted={optInAccepted}
              hasPaymentMethod={
                typeof paymentMethod !== "undefined" ||
                typeof paymentMethodId === "string"
              }
              isSelectedPlanTrialable={isSelectedPlanTrialable}
              trialPaymentMethodRequired={trialPaymentMethodRequired}
              willTrialWithoutPaymentMethod={willTrialWithoutPaymentMethod}
              willScheduleDowngrade={willScheduleDowngrade}
              shouldTrial={shouldTrial}
              hasIncompleteRequiredCustomFields={
                hasIncompleteRequiredCustomFields
              }
              isCreditOnlyPurchase={isCreditOnlyPurchase}
              isOneTimeOnlyPurchase={isOneTimeOnlyPurchase}
              isUnchangedTrial={isUnchangedTrial}
              checkout={handleCheckout}
            />
          );

        case "unsubscribe":
          return (
            <Button
              type="button"
              onClick={handleUnsubscribe}
              $size={isSticky ? "sm" : "md"}
              $isLoading={isLoading}
              $fullWidth
            >
              {t("Cancel subscription")}
            </Button>
          );

        default:
          return null;
      }
    }, [
      t,
      layout,
      settings.mode,
      error,
      isLoading,
      isButtonInView,
      checkoutStage,
      setCheckoutStage,
      checkoutStages,
      selectedPlan,
      isSelectedPlanTrialable,
      trialPaymentMethodRequired,
      willTrialWithoutPaymentMethod,
      shouldTrial,
      isPaymentMethodRequired,
      optInRequired,
      optInAccepted,
      willScheduleDowngrade,
      paymentMethod,
      paymentMethodId,
      handleCheckout,
      handleUnsubscribe,
      payInAdvanceEntitlements,
      addOnPayInAdvanceEntitlements,
      isCreditOnlyPurchase,
      isOneTimeOnlyPurchase,
      isUnchangedTrial,
      hasIncompleteRequiredCustomFields,
    ]);

    useLayoutEffect(() => {
      const element = buttonRef.current;
      if (!element) {
        return;
      }

      const observer = new IntersectionObserver(
        ([entry]) => {
          setIsButtonInView(entry.isIntersecting);
        },
        { root: resolvedPortal },
      );

      observer.observe(element);

      return () => {
        observer.disconnect();
      };
    }, [resolvedPortal]);

    const { price: selectedPlanPrice, currency: selectedPlanCurrency } =
      selectedPlan
        ? getPlanPrice(
            selectedPlan,
            planPeriod,
            { useSelectedPeriod: true },
            currency,
          ) || {}
        : {};

    const now = new Date();
    const trialEndsOn = new Date(now);
    if (isSelectedPlanTrialable && selectedPlan.trialDays) {
      trialEndsOn.setDate(trialEndsOn.getDate() + selectedPlan.trialDays);
    }

    // Anchor the renewal wording to the billing-cycle anchor (period end), not
    // the current period start — see the `renewDate` note above. The helper's
    // `periodStart` param is just the date the schedule copy is built from.
    const billingPreviewText =
      checkoutState?.showBillingDisclaimer === false
        ? null
        : getBillingPreviewText(
            {
              subscriptionPrice,
              planPeriod,
              periodStart: renewDate,
              hasUsageBasedCosts: hasMeteredCosts([
                ...usageBasedEntitlements,
                ...addOnUsageBasedEntitlements,
              ]),
              discount: subscriptionDiscount,
              locale,
            },
            t,
          );

    const disclaimerText =
      willScheduleDowngrade && selectedPlan?.name && billingSubscription
        ? t("You will be downgraded at the end of your billing period.", {
            plan: selectedPlan.name,
            date: toPrettyDate(new Date(billingSubscription.periodEnd * 1000), {
              locale,
            }),
          })
        : billingPreviewText;

    // The current plan and its add-ons are priced on the subscription's own
    // interval, which can be counted (a yearly price stored as month×12), so
    // label them from it rather than from the selected period.
    const currentPriceInterval = getSubscriptionInterval(
      billingSubscription,
    ) ?? { interval: currentPlan?.planPeriod || planPeriod };
    const currentPriceSuffix = shortenPeriod(
      currentPriceInterval.interval,
      t,
      currentPriceInterval.intervalCount,
    );

    return (
      <Flex
        ref={ref}
        $flexDirection="column"
        $flexShrink={0}
        $overflow="auto"
        $backgroundColor={settings.theme.card.background}
        $borderRadius="0 0 0.5rem"
        $boxShadow="0px 1px 20px 0px #1018280F, 0px 1px 3px 0px #1018281A;"
        $viewport={{
          md: {
            $width: "21.5rem",
          },
        }}
        {...rest}
      >
        {showHeader && (
          <Flex
            $position="relative"
            $flexDirection="column"
            $gap="1rem"
            $width="100%"
            $padding="1.5rem"
            $borderWidth={0}
            $borderBottomWidth="1px"
            $borderStyle="solid"
            $borderColor={
              isLightBackground
                ? "hsla(0, 0%, 0%, 0.1)"
                : "hsla(0, 0%, 100%, 0.2)"
            }
          >
            <Flex $justifyContent="space-between">
              <Text as="h3" display="heading3">
                {t("Subscription")}
              </Text>
            </Flex>
          </Flex>
        )}

        <Flex
          $position="relative"
          $flexDirection="column"
          $gap="0.125rem"
          $flexGrow={1}
          $width="100%"
          $padding="1.5rem"
          $borderWidth={0}
          $borderBottomWidth="1px"
          $borderStyle="solid"
          $borderColor={
            isLightBackground
              ? "hsla(0, 0%, 0%, 0.1)"
              : "hsla(0, 0%, 100%, 0.2)"
          }
        >
          <Box $opacity="0.625">
            <Text $size={14}>{t("Plan")}</Text>
          </Box>

          <Flex $flexDirection="column" $gap="0.5rem" $marginBottom="1.5rem">
            {currentPlan && (
              <Flex
                $justifyContent="space-between"
                $alignItems="baseline"
                $gap="1rem"
                {...(selectedPlan &&
                  !selectedPlan.current && {
                    $opacity: "0.625",
                    $textDecoration: "line-through",
                    $color: settings.theme.typography.heading4.color,
                  })}
              >
                <Box>
                  <Text display="heading4">{currentPlan.name}</Text>
                </Box>

                {typeof currentPlan.planPrice === "number" && (
                  <Box $whiteSpace="nowrap">
                    <Text>
                      {formatCurrency(currentPlan.planPrice, {
                        locale,
                        currency: billingSubscription?.currency,
                      })}
                      <sub>/{currentPriceSuffix}</sub>
                    </Text>
                  </Box>
                )}
              </Flex>
            )}

            {selectedPlan && !selectedPlan.current && (
              <Box>
                <Box
                  $width="100%"
                  $textAlign="left"
                  $opacity="50%"
                  $marginBottom="0.25rem"
                  $marginTop="-0.25rem"
                >
                  <Icon
                    name="arrow-down"
                    color={settings.theme.typography.text.color}
                    style={{
                      display: "inline-flex",
                    }}
                  />
                </Box>

                <Flex
                  $justifyContent="space-between"
                  $alignItems="baseline"
                  $gap="1rem"
                >
                  <Flex>
                    <Text display="heading4">{selectedPlan.name}</Text>
                  </Flex>

                  <Flex $whiteSpace="nowrap">
                    <Text>
                      {formatCurrency(selectedPlanPrice ?? 0, {
                        locale,
                        currency: selectedPlanCurrency,
                      })}
                      <sub>/{shortenPeriod(planPeriod, t)}</sub>
                    </Text>
                  </Flex>
                </Flex>
              </Box>
            )}
          </Flex>

          {updatedUsageBasedEntitlements.willChange && (
            <Flex $flexDirection="column" $gap="0.5rem" $marginBottom="1.5rem">
              <Box $opacity="0.625">
                <Text $size={14}>{t("Usage-based")}</Text>
              </Box>

              {updatedUsageBasedEntitlements.removed.reduce(
                (acc: React.ReactElement[], entitlement, index) => {
                  if (entitlement.feature?.name) {
                    acc.push(
                      <Flex
                        key={index}
                        $justifyContent="space-between"
                        $alignItems="baseline"
                        $gap="1rem"
                        $opacity="0.625"
                        $textDecoration="line-through"
                        $color={settings.theme.typography.heading4.color}
                      >
                        <EntitlementRow
                          portal={resolvedPortal}
                          {...entitlement}
                          planPeriod={planPeriod}
                          currency={currency}
                        />
                      </Flex>,
                    );
                  }

                  return acc;
                },
                [],
              )}

              {updatedUsageBasedEntitlements.changed.reduce(
                (acc: React.ReactElement[], { previous, next }, index) => {
                  if (next.feature?.name) {
                    acc.push(
                      <Flex key={index} $flexDirection="column" $gap="0.5rem">
                        <Flex
                          $justifyContent="space-between"
                          $alignItems="baseline"
                          $gap="1rem"
                          $opacity="0.625"
                          $textDecoration="line-through"
                          $color={settings.theme.typography.heading4.color}
                        >
                          <EntitlementRow
                            portal={resolvedPortal}
                            {...previous}
                            planPeriod={planPeriod}
                            currency={currency}
                          />
                        </Flex>

                        <Flex
                          $justifyContent="space-between"
                          $alignItems="baseline"
                          $gap="1rem"
                        >
                          <EntitlementRow
                            portal={resolvedPortal}
                            {...next}
                            planPeriod={planPeriod}
                            currency={currency}
                          />
                        </Flex>

                        {renderEntitlementCredits(next, previous.quantity)}
                      </Flex>,
                    );
                  }

                  return acc;
                },
                [],
              )}

              {updatedUsageBasedEntitlements.added.reduce(
                (acc: React.ReactElement[], entitlement, index) => {
                  if (entitlement.feature?.name) {
                    acc.push(
                      <Flex key={index} $flexDirection="column" $gap="0.5rem">
                        <Flex
                          $justifyContent="space-between"
                          $alignItems="baseline"
                          $gap="1rem"
                        >
                          <EntitlementRow
                            portal={resolvedPortal}
                            {...entitlement}
                            planPeriod={planPeriod}
                            currency={currency}
                          />
                        </Flex>

                        {renderEntitlementCredits(entitlement)}
                      </Flex>,
                    );
                  }

                  return acc;
                },
                [],
              )}
            </Flex>
          )}

          {selectedPlan && isSelectedPlanTrialable && shouldTrial && (
            <Box>
              <Box $opacity="0.625">
                <Text $size={14}>{t("Trial")}</Text>
              </Box>
              <Flex
                $justifyContent="space-between"
                $alignItems="baseline"
                $gap="1rem"
              >
                <Flex>
                  <Text display="heading4">
                    {t("Ends on", {
                      date: toPrettyDate(trialEndsOn, { locale }),
                    })}
                  </Text>
                </Flex>
                <Flex>
                  <Text>
                    -
                    {formatCurrency(selectedPlanPrice ?? 0, {
                      locale,
                      currency: selectedPlanCurrency,
                    })}
                    /<sub>{shortenPeriod(planPeriod, t)}</sub>
                  </Text>
                </Flex>
              </Flex>
            </Box>
          )}

          {(willAddOnsChange || selectedAddOnsWithPrice.length > 0) && (
            <Flex $flexDirection="column" $gap="0.5rem" $marginBottom="1.5rem">
              <Box $opacity="0.625">
                <Text $size={14}>{t("Add-ons")}</Text>
              </Box>

              {removedAddOns.map((addOn, index) => {
                return (
                  <Flex
                    key={index}
                    $justifyContent="space-between"
                    $alignItems="baseline"
                    $gap="1rem"
                    $opacity="0.625"
                    $textDecoration="line-through"
                    $color={settings.theme.typography.heading4.color}
                  >
                    <Box>
                      <Text display="heading4">{addOn.name}</Text>
                    </Box>

                    {typeof addOn.planPrice === "number" &&
                      addOn.planPeriod && (
                        <Box $whiteSpace="nowrap">
                          <Text>
                            {formatCurrency(addOn.planPrice, {
                              locale,
                              currency: selectedPlanCurrency,
                            })}
                            {addOn.planPeriod !== "one-time" && (
                              <sub>/{currentPriceSuffix}</sub>
                            )}
                          </Text>
                        </Box>
                      )}
                  </Flex>
                );
              })}

              {selectedAddOnsWithPrice.map((addOn, index) => {
                const { price: addOnPrice, currency: addOnCurrency } =
                  getAddOnPrice(addOn, planPeriod, currency) || {};

                return (
                  <Flex
                    key={index}
                    $justifyContent="space-between"
                    $alignItems="baseline"
                    $gap="1rem"
                  >
                    <Box>
                      <Text display="heading4">{addOn.name}</Text>
                    </Box>

                    <Box $whiteSpace="nowrap">
                      <Text>
                        {formatCurrency(addOnPrice ?? 0, {
                          locale,
                          currency: addOnCurrency,
                        })}
                        {addOn.chargeType !== ChargeType.oneTime && (
                          <sub>/{shortenPeriod(planPeriod, t)}</sub>
                        )}
                      </Text>
                    </Box>
                  </Flex>
                );
              })}
            </Flex>
          )}

          {(addedCreditBundles.length > 0 ||
            addedCustomCreditAmounts.length > 0) && (
            <Flex $flexDirection="column" $gap="0.5rem" $marginBottom="1.5rem">
              <Box $opacity="0.625">
                <Text $size={14}>{t("Credits")}</Text>
              </Box>

              {addedCreditBundles.reduce(
                (acc: React.ReactNode[], bundle, index) => {
                  const price =
                    typeof bundle.price?.priceDecimal === "string"
                      ? Number(bundle.price.priceDecimal)
                      : typeof bundle.price?.price === "number"
                        ? bundle.price.price
                        : undefined;

                  const amount = (bundle.quantity ?? 0) * bundle.count;
                  const expiry = formatBundleExpiry(bundle, t);

                  if (typeof price === "number") {
                    acc.push(
                      <Flex
                        key={index}
                        $justifyContent="space-between"
                        $alignItems="baseline"
                        $gap="1rem"
                      >
                        <Box>
                          <Box>
                            <Text display="heading4">
                              {bundle.name}
                              {!isIndividualBundlePurchase &&
                                ` (${bundle.count})`}
                            </Text>
                          </Box>

                          <Box>
                            <Text>
                              {formatNumber(amount, { locale })}{" "}
                              {getFeatureName(bundle, locale, amount)}
                              {expiry && ` · ${expiry}`}
                            </Text>
                          </Box>
                        </Box>

                        {bundle.count > 0 && (
                          <Box $whiteSpace="nowrap">
                            <Text>
                              {formatCurrency(price * bundle.count, {
                                locale,
                                currency: currency || bundle.price?.currency,
                              })}{" "}
                              <sub>{t("one time")}</sub>
                            </Text>
                          </Box>
                        )}
                      </Flex>,
                    );
                  }

                  return acc;
                },
                [],
              )}

              {addedCustomCreditAmounts.map((amount) => {
                const price = customCreditAmountPrice(amount, currency);
                const expiry = formatBundleExpiry(amount, t);

                return (
                  <Flex
                    key={amount.creditId}
                    $justifyContent="space-between"
                    $alignItems="baseline"
                    $gap="1rem"
                  >
                    <Box>
                      <Box>
                        <Text display="heading4">
                          {formatNumber(amount.quantity, { locale })}{" "}
                          {getFeatureName(
                            {
                              name: amount.creditName,
                              singularName: amount.creditSingularName,
                              pluralName: amount.creditPluralName,
                            },
                            locale,
                            amount.quantity,
                          )}
                        </Text>
                      </Box>

                      {expiry && (
                        <Box>
                          <Text>{expiry}</Text>
                        </Box>
                      )}
                    </Box>

                    {price && (
                      <Box $whiteSpace="nowrap">
                        <Text>
                          {formatCurrency(price.amount * amount.quantity, {
                            locale,
                            currency: price.currency,
                          })}{" "}
                          <sub>{t("one time")}</sub>
                        </Text>
                      </Box>
                    )}
                  </Flex>
                );
              })}
            </Flex>
          )}

          {selectedOneTimeAddOns.length > 0 && (
            <Flex $flexDirection="column" $gap="0.5rem" $marginBottom="1.5rem">
              <Box $opacity="0.625">
                <Text $size={14}>{t("One-time charges")}</Text>
              </Box>

              {selectedOneTimeAddOns.map((addOn, index) => {
                const { price: addOnPrice, currency: addOnCurrency } =
                  getAddOnPrice(addOn, planPeriod, currency) || {};

                return (
                  <Flex
                    key={index}
                    $justifyContent="space-between"
                    $alignItems="baseline"
                    $gap="1rem"
                  >
                    <Box>
                      <Text display="heading4">{addOn.name}</Text>
                    </Box>

                    <Box $whiteSpace="nowrap">
                      <Text>
                        {formatCurrency(addOnPrice ?? 0, {
                          locale,
                          currency: addOnCurrency,
                        })}{" "}
                        <sub>{t("one time")}</sub>
                      </Text>
                    </Box>
                  </Flex>
                );
              })}
            </Flex>
          )}

          {proration !== 0 && charges && selectedPlanCurrency && (
            <Proration
              charges={charges}
              currency={selectedPlanCurrency}
              selectedPlan={selectedPlan}
            />
          )}
        </Flex>

        <Flex
          $flexDirection="column"
          $position="relative"
          $gap="1rem"
          $width="100%"
          $padding="1.5rem"
        >
          {discountApplied && (
            <Flex
              $justifyContent="space-between"
              $alignItems="baseline"
              $gap="1rem"
            >
              <Box $opacity="0.625">
                <Text>{t("Discount")}</Text>
              </Box>

              <Flex
                $alignItems="center"
                $padding="0 0.375rem"
                $outlineWidth="1px"
                $outlineStyle="solid"
                $outlineColor={
                  isLightBackground
                    ? "hsla(0, 0%, 0%, 0.15)"
                    : "hsla(0, 0%, 100%, 0.15)"
                }
                $borderRadius="0.3125rem"
              >
                <Text $size={0.75 * settings.theme.typography.text.fontSize}>
                  {promoCode}
                </Text>

                <Box
                  $cursor="pointer"
                  onClick={() => {
                    updatePromoCode?.(null);
                  }}
                >
                  <Icon
                    name="close"
                    size="tn"
                    color={
                      isLightBackground ? "hsl(0, 0%, 0%)" : "hsl(0, 0%, 100%)"
                    }
                  />
                </Box>
              </Flex>
            </Flex>
          )}

          {percentOff > 0 && (
            <Flex
              $justifyContent="space-between"
              $alignItems="baseline"
              $gap="1rem"
            >
              <Box $opacity="0.625" $lineHeight={1.15}>
                <Text>{t("X% off", { percent: percentOff })}</Text>
              </Box>

              <Box>
                <Text>
                  {formatCurrency(
                    // Prefer the discount Stripe applied; derive from
                    // `percentOff` only for API responses that predate it.
                    // The derived value can carry fractional minor units
                    // (e.g. 40% of $19.99), so round to the currency's
                    // standard precision rather than rendering them.
                    discountAmount > 0
                      ? discountAmount
                      : (newCharges / 100) * percentOff,
                    {
                      locale,
                      currency: selectedPlanCurrency,
                      testSignificantDigits: false,
                    },
                  )}
                </Text>
              </Box>
            </Flex>
          )}

          {amountOff > 0 && (
            <Flex
              $justifyContent="space-between"
              $alignItems="baseline"
              $gap="1rem"
            >
              <Box $opacity="0.625" $lineHeight={1.15}>
                <Text>
                  {t("X off", {
                    amount: formatCurrency(Math.abs(amountOff), {
                      locale,
                      currency: selectedPlanCurrency,
                    }),
                  })}
                </Text>
              </Box>

              <Box>
                <Text>
                  -
                  {formatCurrency(Math.abs(amountOff), {
                    locale,
                    currency: selectedPlanCurrency,
                  })}
                </Text>
              </Box>
            </Flex>
          )}

          {!isCreditOnlyPurchase && subscriptionPrice && (
            <Flex
              $justifyContent="space-between"
              $alignItems="baseline"
              $gap="1rem"
            >
              <Box $opacity="0.625">
                <Text>
                  {planPeriod === "year"
                    ? t("Yearly total")
                    : planPeriod === "quarter"
                      ? t("Quarterly total")
                      : t("Monthly total")}
                  :
                </Text>
              </Box>

              <Box $whiteSpace="nowrap">
                <Text>
                  {subscriptionPrice}
                  <sub>/{shortenPeriod(planPeriod, t)}</sub>
                </Text>
              </Box>
            </Flex>
          )}

          {taxAmount > 0 && (
            <Flex
              $justifyContent="space-between"
              $alignItems="baseline"
              $gap="1rem"
            >
              <Box $opacity="0.625">
                <Text>
                  {t("Tax (description):", {
                    description: taxDescription,
                  })}
                </Text>
              </Box>

              <Box>
                <Text>
                  {formatCurrency(taxAmount, {
                    locale,
                    currency: selectedPlanCurrency,
                  })}
                </Text>
              </Box>
            </Flex>
          )}

          {charges && (
            <Flex
              $justifyContent="space-between"
              $alignItems="baseline"
              $gap="1rem"
            >
              <Box $opacity="0.625">
                <Text>{t("Due today")}:</Text>
              </Box>

              <Box>
                <Text>
                  {formatCurrency(Math.max(0, dueNow), {
                    locale,
                    currency: selectedPlanCurrency,
                  })}
                </Text>
              </Box>
            </Flex>
          )}

          {dueNow < 0 && (
            <Flex $justifyContent="space-between" $gap="1rem">
              <Box $opacity="0.625" $lineHeight={1.15}>
                <Text>{t("Credits to be applied to future invoices")}:</Text>
              </Box>

              <Box>
                <Text>
                  {formatCurrency(Math.abs(dueNow), {
                    locale,
                    currency: selectedPlanCurrency,
                  })}
                </Text>
              </Box>
            </Flex>
          )}

          {!isLoading && error && (
            <Flex $flexDirection="column">
              <Text $weight={500} $color="#DB6669">
                {error}
              </Text>

              {error === t("Downgrade not permitted.") &&
                data?.preventSelfServiceDowngrade &&
                data?.preventSelfServiceDowngradeUrl &&
                data?.preventSelfServiceDowngradeButtonText && (
                  <Text
                    as="a"
                    display="link"
                    href={data.preventSelfServiceDowngradeUrl}
                  >
                    {data.preventSelfServiceDowngradeButtonText}
                  </Text>
                )}

              {unpaidInvoiceUrl && (
                <Text
                  as="a"
                  display="link"
                  href={unpaidInvoiceUrl}
                  rel="noreferrer"
                  target="_blank"
                >
                  {t("Pay invoice")}
                </Text>
              )}
            </Flex>
          )}

          <div ref={buttonRef}>
            {button}

            {createPortal(
              <Box
                $position="sticky"
                $bottom={0}
                $left={0}
                $zIndex={1}
                $display={isButtonInView ? "none" : "block"}
                $width="100%"
                $overflow="hidden"
                $backgroundColor={settings.theme.card.background}
                $borderTopWidth="1px"
                $borderTopStyle="solid"
                $borderTopColor={
                  isLightBackground
                    ? "hsla(0, 0%, 0%, 0.1)"
                    : "hsla(0, 0%, 100%, 0.2)"
                }
              >
                <Box $padding="1rem 1.5rem">{button}</Box>
              </Box>,
              resolvedPortal,
            )}
          </div>

          {layout !== "unsubscribe" &&
            !isCreditOnlyPurchase &&
            disclaimerText && (
              <Box $opacity="0.625">
                <Text>{disclaimerText}</Text>
              </Box>
            )}
        </Flex>
      </Flex>
    );
  },
);

SubscriptionSidebar.displayName = "SubscriptionSidebar";
