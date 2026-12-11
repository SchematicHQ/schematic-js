import { forwardRef, useMemo } from "react";

import { BillingCreditGrantReason } from "../../../api/checkoutexternal";
import { VISIBLE_CREDIT_COUNT } from "../../../const";
import { type FontStyle } from "../../../context";
import {
  useCustomPlanBilling,
  useEmbed,
  useIsLightBackground,
  useTrialEnd,
  useTruncatedList,
} from "../../../hooks";
import { useTranslation } from "../../../localization";
import type {
  CreditWithCompanyContext,
  DeepPartial,
  ElementProps,
} from "../../../types";
import {
  aggregateActiveGrantsByBundle,
  aggregateActiveGrantsByCredit,
  darken,
  findLicenseSource,
  formatCurrency,
  getAutoTopupAmount,
  getAutoTopupThresholdCredits,
  getFeatureName,
  getSubscriptionInterval,
  getSubscriptionPeriod,
  groupPlanCreditGrants,
  isAutoTopupEnabled,
  isAutoTopupOff,
  isSelfServiceAutoTopupAvailable,
  lighten,
  nameInterval,
  resolvePlanCreditQuantity,
  shortenPeriod,
  toPrettyDate,
} from "../../../utils";
import { Element, Notice } from "../../layout";
import { AutoTopupNotice, ExpandListToggle } from "../../shared";
import { Box, Button, Flex, Text } from "../../ui";

import { AddOn } from "./AddOn";
import { UsageDetails } from "./UsageDetails";

interface DesignProps {
  header: {
    isVisible: boolean;
    title: {
      fontStyle: FontStyle;
    };
    description: {
      isVisible: boolean;
      fontStyle: FontStyle;
    };
    price: {
      isVisible: boolean;
      fontStyle: FontStyle;
    };
  };
  addOns: {
    isVisible: boolean;
    fontStyle: FontStyle;
    showLabel: boolean;
  };
  callToAction: {
    isVisible: boolean;
    buttonSize: "sm" | "md" | "lg";
    buttonStyle: "primary" | "secondary";
  };
}

const resolveDesignProps = (props: DeepPartial<DesignProps>): DesignProps => {
  return {
    header: {
      isVisible: props.header?.isVisible ?? true,
      title: {
        fontStyle: props.header?.title?.fontStyle ?? "heading1",
      },
      description: {
        isVisible: props.header?.description?.isVisible ?? true,
        fontStyle: props.header?.description?.fontStyle ?? "text",
      },
      price: {
        isVisible: props.header?.price?.isVisible ?? true,
        fontStyle: props.header?.price?.fontStyle ?? "heading3",
      },
    },
    addOns: {
      isVisible: props.addOns?.isVisible ?? true,
      fontStyle: props.addOns?.fontStyle ?? "heading4",
      showLabel: props.addOns?.showLabel ?? true,
    },
    callToAction: {
      isVisible: props.callToAction?.isVisible ?? true,
      buttonSize: props.callToAction?.buttonSize ?? "md",
      buttonStyle: props.callToAction?.buttonStyle ?? "primary",
    },
  };
};

export type PlanManagerProps = DesignProps;

export const PlanManager = forwardRef<
  HTMLDivElement | null,
  ElementProps &
    DeepPartial<DesignProps> &
    React.HTMLAttributes<HTMLDivElement> & {
      portal?: HTMLElement | null;
    }
>(({ children, className, portal, ...rest }, ref) => {
  const props = resolveDesignProps(rest);

  const { t, locale } = useTranslation();

  const { data, paymentFailure, settings, setCheckoutState, setLayout } =
    useEmbed();

  const isLightBackground = useIsLightBackground();

  const trialEnd = useTrialEnd();

  const customPlanBilling = useCustomPlanBilling();

  /**
   * Can change plan if there is:
   * - a publishable key
   * - a current plan with a billing association
   * - any active plans
   */
  const {
    currentPlan,
    currentAddOns,
    creditBundles,
    creditGroups,
    billingSubscription,
    canCheckout,
    postTrialPlan,
    featureUsage,
    showCredits,
    showZeroPriceAsFree,
    trialPaymentMethodRequired,
  } = useMemo(() => {
    const planCreditOrder = new Map<string, number>();
    (data?.company?.plan?.includedCreditGrants ?? []).forEach((grant) => {
      if (!planCreditOrder.has(grant.creditId)) {
        planCreditOrder.set(grant.creditId, planCreditOrder.size);
      }
    });

    const planGroups = aggregateActiveGrantsByCredit(
      (data?.creditGrants || []).filter(
        (grant) => grant.grantReason === BillingCreditGrantReason.Plan,
      ),
    ).sort(
      (a, b) =>
        (planCreditOrder.get(a.id) ?? planCreditOrder.size) -
        (planCreditOrder.get(b.id) ?? planCreditOrder.size),
    );

    const groupsByReason = aggregateActiveGrantsByBundle(
      (data?.creditGrants || []).filter(
        (grant) => grant.grantReason !== BillingCreditGrantReason.Plan,
      ),
    ).reduce(
      (
        acc: {
          bundles: CreditWithCompanyContext[];
          promotional: CreditWithCompanyContext[];
          autoTopups: CreditWithCompanyContext[];
        },
        grant,
      ) => {
        switch (grant.grantReason) {
          case BillingCreditGrantReason.Purchased:
            acc.bundles.push(grant);
            break;
          case BillingCreditGrantReason.Free:
            acc.promotional.push(grant);
            break;
          case BillingCreditGrantReason.BillingCreditAutoTopup:
            acc.autoTopups.push(grant);
        }

        return acc;
      },
      { bundles: [], promotional: [], autoTopups: [] },
    );

    return {
      currentPlan: data?.company?.plan,
      currentAddOns: data?.company?.addOns || [],
      creditBundles: data?.creditBundles || [],
      creditGroups: { plan: planGroups, ...groupsByReason },
      billingSubscription: data?.company?.billingSubscription,
      canCheckout: data?.capabilities?.checkout ?? false,
      postTrialPlan: data?.postTrialPlan,
      featureUsage: data?.featureUsage?.features || [],
      trialPaymentMethodRequired: data?.trialPaymentMethodRequired ?? false,
      showCredits: data?.displaySettings?.showCredits ?? true,
      showZeroPriceAsFree: data?.displaySettings?.showZeroPriceAsFree ?? false,
    };
  }, [
    data?.capabilities?.checkout,
    data?.company?.addOns,
    data?.company?.billingSubscription,
    data?.company?.plan,
    data?.creditBundles,
    data?.creditGrants,
    data?.featureUsage?.features,
    data?.postTrialPlan,
    data?.displaySettings?.showCredits,
    data?.displaySettings?.showZeroPriceAsFree,
    data?.trialPaymentMethodRequired,
  ]);

  const usageBasedEntitlements = useMemo(
    () =>
      featureUsage.filter((usage) => typeof usage.priceBehavior === "string"),
    [featureUsage],
  );

  // The plan's grant templates carry the per-license relationship (credits per
  // license unit); the ledger above only holds the issued amounts.
  const planCreditCompositions = useMemo(
    () => groupPlanCreditGrants(currentPlan?.includedCreditGrants ?? []),
    [currentPlan?.includedCreditGrants],
  );

  const resolveLicenseQuantity = useMemo(() => {
    return (licenseId: string) => {
      const allocation = findLicenseSource(featureUsage, licenseId)?.allocation;
      return typeof allocation === "number" ? allocation : undefined;
    };
  }, [featureUsage]);

  const planCredits = useTruncatedList(creditGroups.plan, {
    limit: VISIBLE_CREDIT_COUNT,
  });
  const autoTopupCredits = useTruncatedList(creditGroups.autoTopups, {
    limit: VISIBLE_CREDIT_COUNT,
  });
  const bundleCredits = useTruncatedList(creditGroups.bundles, {
    limit: VISIBLE_CREDIT_COUNT,
  });
  const promotionalCredits = useTruncatedList(creditGroups.promotional, {
    limit: VISIBLE_CREDIT_COUNT,
  });

  const {
    subscriptionInterval,
    subscriptionCurrency,
    willSubscriptionCancel,
    isTrialSubscription,
  } = useMemo(() => {
    const subscriptionInterval = getSubscriptionInterval(billingSubscription);
    const subscriptionCurrency = billingSubscription?.currency;
    const isTrialSubscription = billingSubscription?.status === "trialing";
    const willSubscriptionCancel =
      typeof billingSubscription?.cancelAt === "number" &&
      billingSubscription?.cancelAtPeriodEnd === true;

    return {
      subscriptionInterval,
      subscriptionCurrency,
      isTrialSubscription,
      willSubscriptionCancel,
    };
  }, [billingSubscription]);

  const currentPlanPeriod =
    getSubscriptionPeriod(billingSubscription) ??
    currentPlan?.planPeriod ??
    undefined;

  // Labels the current plan's own price, which is billed on the
  // subscription's interval. A plan period is only a fallback, with no count.
  const currentPriceInterval =
    subscriptionInterval ??
    (currentPlanPeriod ? { interval: currentPlanPeriod } : undefined);

  const { isFreePlan, isUsageBasedPlan } = useMemo(() => {
    const isFreePlan = currentPlan?.planPrice === 0;
    const isUsageBasedPlan = isFreePlan && usageBasedEntitlements.length > 0;
    return { isFreePlan, isUsageBasedPlan };
  }, [currentPlan, usageBasedEntitlements]);

  const hasAutoTopupSelfService =
    currentPlan?.includedCreditGrants.some((grant) =>
      isSelfServiceAutoTopupAvailable(grant),
    ) ?? false;

  return (
    <>
      {paymentFailure ? (
        <Notice
          as={Flex}
          $flexDirection="column"
          $gap="0.5rem"
          $padding="1.5rem"
          $textAlign="center"
          $backgroundColor={
            isLightBackground
              ? darken(settings.theme.card.background, 0.04)
              : lighten(settings.theme.card.background, 0.04)
          }
        >
          <Text as="h3" display="heading3">
            {t("Payment failed")}
          </Text>

          <Text as="p" $size={0.8125 * settings.theme.typography.text.fontSize}>
            {t("Your plan has changed, but the payment failed", {
              message: paymentFailure.message,
            })}
          </Text>

          {paymentFailure.invoiceUrl && (
            <Button
              as="a"
              href={paymentFailure.invoiceUrl}
              target="_blank"
              rel="noopener noreferrer"
              $size="md"
              $color="primary"
            >
              {t("Pay invoice")}
            </Button>
          )}
        </Notice>
      ) : isTrialSubscription && !willSubscriptionCancel ? (
        <Notice
          as={Flex}
          $flexDirection="column"
          $gap="0.5rem"
          $padding="1.5rem"
          $textAlign="center"
          $backgroundColor={
            isLightBackground
              ? darken(settings.theme.card.background, 0.04)
              : lighten(settings.theme.card.background, 0.04)
          }
        >
          {typeof trialEnd.endDate !== "undefined" && (
            <Text as="h3" display="heading3">
              {t("Trial ends in", trialEnd)}
            </Text>
          )}

          {(trialPaymentMethodRequired || postTrialPlan || currentPlan) && (
            <Text
              as="p"
              $size={0.8125 * settings.theme.typography.text.fontSize}
            >
              {trialPaymentMethodRequired
                ? t("After the trial, subscribe")
                : postTrialPlan
                  ? t("After the trial, cancel", {
                      postTrialPlanName: postTrialPlan.name,
                    })
                  : currentPlan &&
                    t("After the trial, cancel no default", {
                      planName: currentPlan.name,
                    })}
            </Text>
          )}
        </Notice>
      ) : willSubscriptionCancel ? (
        <Notice
          as={Flex}
          $flexDirection="column"
          $gap="0.5rem"
          $padding="1.5rem"
          $textAlign="center"
          $backgroundColor={
            isLightBackground
              ? darken(settings.theme.card.background, 0.04)
              : lighten(settings.theme.card.background, 0.04)
          }
        >
          <Text as="h3" display="heading3">
            {t("Subscription canceled")}
          </Text>

          {typeof billingSubscription?.cancelAt === "number" && (
            <Text
              as="p"
              $size={0.8125 * settings.theme.typography.text.fontSize}
            >
              {t("Access to plan will end.", {
                plan: currentPlan?.name || "plan",
                date: toPrettyDate(
                  new Date(billingSubscription.cancelAt * 1000),
                  { locale },
                ),
              })}
            </Text>
          )}
        </Notice>
      ) : customPlanBilling ? (
        <Notice
          as={Flex}
          $flexDirection="column"
          $gap="0.5rem"
          $padding="1.5rem"
          $textAlign="center"
          $backgroundColor={
            isLightBackground
              ? darken(settings.theme.card.background, 0.04)
              : lighten(settings.theme.card.background, 0.04)
          }
        >
          <Text as="h3" display="heading3">
            {customPlanBilling.isAwaitingActivation
              ? t("Custom plan awaiting payment", {
                  plan: customPlanBilling.planName ?? t("your plan"),
                })
              : t("Custom plan payment due", {
                  plan: customPlanBilling.planName ?? t("your plan"),
                  date: toPrettyDate(customPlanBilling.deadline, { locale }),
                })}
          </Text>

          <Text as="p" $size={0.8125 * settings.theme.typography.text.fontSize}>
            {customPlanBilling.isAwaitingActivation
              ? t("Custom plan awaiting payment description", {
                  date: toPrettyDate(customPlanBilling.deadline, { locale }),
                })
              : t("Custom plan payment due description", {
                  plan: customPlanBilling.planName ?? t("your plan"),
                  date: toPrettyDate(customPlanBilling.deadline, { locale }),
                })}
          </Text>

          {customPlanBilling.billing.stripeInvoiceUrl && (
            <Button
              as="a"
              href={customPlanBilling.billing.stripeInvoiceUrl}
              target="_blank"
              rel="noopener noreferrer"
              $size="md"
              $color="primary"
            >
              {t("Pay now")}
            </Button>
          )}
        </Notice>
      ) : (
        data?.company?.scheduledDowngrade?.toPlanName && (
          <Notice
            as={Flex}
            $flexDirection="column"
            $gap="0.5rem"
            $padding="1.5rem"
            $textAlign="center"
            $backgroundColor={
              isLightBackground
                ? darken(settings.theme.card.background, 0.04)
                : lighten(settings.theme.card.background, 0.04)
            }
          >
            <Text as="h3" display="heading3">
              {t("Downgrade to plan scheduled", {
                plan: data.company.scheduledDowngrade.toPlanName,
              })}
            </Text>

            {typeof billingSubscription?.periodEnd === "number" && (
              <Text
                as="p"
                $size={0.8125 * settings.theme.typography.text.fontSize}
              >
                {t("Access to plan will end.", {
                  plan: data.company.scheduledDowngrade.fromPlanName,
                  date: toPrettyDate(
                    new Date(billingSubscription.periodEnd * 1000),
                    { locale },
                  ),
                })}
              </Text>
            )}
          </Notice>
        )
      )}

      <Element
        as={Flex}
        ref={ref}
        className={className}
        $flexDirection="column"
        $gap="2rem"
      >
        {props.header.isVisible && currentPlan && (
          <Flex
            $justifyContent="space-between"
            $alignItems="center"
            $gap="1rem"
          >
            <Flex $flexDirection="column" $gap="1rem">
              <Text display={props.header.title.fontStyle} $leading="none">
                {currentPlan.name}
              </Text>

              {props.header.description.isVisible &&
                currentPlan.description && (
                  <Text display={props.header.description.fontStyle}>
                    {currentPlan.description}
                  </Text>
                )}
            </Flex>

            {props.header.price.isVisible &&
              typeof currentPlan.planPrice === "number" && (
                <Box>
                  <Text
                    display={
                      isUsageBasedPlan
                        ? "heading3"
                        : props.header.price.fontStyle
                    }
                  >
                    {isUsageBasedPlan
                      ? t("Usage-based")
                      : isFreePlan && showZeroPriceAsFree
                        ? t("Free")
                        : formatCurrency(currentPlan.planPrice, {
                            locale,
                            currency: subscriptionCurrency,
                          })}
                  </Text>

                  {!isFreePlan && currentPriceInterval && (
                    <Text display={props.header.price.fontStyle}>
                      <sub>
                        /
                        {shortenPeriod(
                          currentPriceInterval.interval,
                          t,
                          currentPriceInterval.intervalCount,
                        )}
                      </sub>
                    </Text>
                  )}
                </Box>
              )}
          </Flex>
        )}

        {props.addOns.isVisible && currentAddOns.length > 0 && (
          <Flex $flexDirection="column" $gap="0.5rem">
            {props.addOns.showLabel && (
              <Text
                $color={
                  isLightBackground
                    ? darken(settings.theme.card.background, 0.46)
                    : lighten(settings.theme.card.background, 0.46)
                }
                $leading="none"
              >
                {t("Add-ons")}
              </Text>
            )}

            <Flex $flexDirection="column" $gap="1rem">
              {currentAddOns.map((addOn, addOnIndex) => (
                <AddOn
                  key={addOnIndex}
                  addOn={addOn}
                  currency={subscriptionCurrency}
                  priceInterval={currentPriceInterval}
                  layout={props}
                />
              ))}
            </Flex>
          </Flex>
        )}

        {props.addOns.isVisible && usageBasedEntitlements.length > 0 && (
          <Flex $flexDirection="column" $gap="0.5rem">
            {props.addOns.showLabel && (
              <Text
                $color={
                  isLightBackground
                    ? darken(settings.theme.card.background, 0.46)
                    : lighten(settings.theme.card.background, 0.46)
                }
                $leading="none"
              >
                {t("Usage-based")}
              </Text>
            )}

            <Flex $flexDirection="column" $gap="1rem">
              {usageBasedEntitlements.map((entitlement, entitlementIndex) => {
                return (
                  <UsageDetails
                    key={entitlementIndex}
                    entitlement={entitlement}
                    period={currentPlanPeriod || "month"}
                    currency={subscriptionCurrency}
                    showCredits={showCredits}
                    layout={props}
                  />
                );
              })}
            </Flex>
          </Flex>
        )}

        {props.addOns.isVisible &&
          showCredits &&
          creditGroups.plan.length > 0 && (
            <Flex $flexDirection="column" $gap="0.5rem">
              {props.addOns.showLabel && (
                <Text
                  $color={
                    isLightBackground
                      ? darken(settings.theme.card.background, 0.46)
                      : lighten(settings.theme.card.background, 0.46)
                  }
                  $leading="none"
                >
                  {t("Credits in plan")}
                </Text>
              )}

              <Flex $flexDirection="column" $gap="1rem">
                {planCredits.items.map((group, groupIndex) => {
                  const planCreditGrant =
                    currentPlan?.includedCreditGrants.find(
                      (grant) => grant.creditId === group.id,
                    );
                  const hasAutoTopup = isAutoTopupEnabled(planCreditGrant);
                  const thresholdCredits =
                    getAutoTopupThresholdCredits(planCreditGrant);
                  const topupAmount = getAutoTopupAmount(planCreditGrant);

                  const composition = planCreditCompositions.find(
                    (credit) => credit.id === group.id,
                  ) ?? {
                    fixedQuantity: 0,
                    perLicenseGrants: [],
                    period: undefined,
                  };
                  const perLicenseGrant =
                    composition.perLicenseGrants.length === 1
                      ? composition.perLicenseGrants[0]
                      : undefined;
                  const licenseFeature = perLicenseGrant
                    ? findLicenseSource(featureUsage, perLicenseGrant.licenseId)
                        ?.feature
                    : undefined;
                  const resolvedTotal = resolvePlanCreditQuantity(
                    composition,
                    resolveLicenseQuantity,
                  );
                  const licenseQuantity = perLicenseGrant?.licenseId
                    ? resolveLicenseQuantity(perLicenseGrant.licenseId)
                    : undefined;
                  const creditInterval = composition.period
                    ? { interval: composition.period }
                    : subscriptionInterval;
                  const showPerLicense = !!perLicenseGrant && !!licenseFeature;

                  return (
                    <Flex
                      key={groupIndex}
                      $flexDirection="column"
                      $gap="0.25rem"
                    >
                      <Flex
                        $justifyContent="space-between"
                        $alignItems="baseline"
                        $flexWrap="wrap"
                        $gap="0.5rem"
                      >
                        <Text display={props.addOns.fontStyle}>
                          {showPerLicense ? (
                            <>
                              {t("X credits per license", {
                                amount: perLicenseGrant.amount,
                                creditName: getFeatureName(
                                  group,
                                  locale,
                                  perLicenseGrant.amount,
                                ),
                                licenseName: getFeatureName(
                                  licenseFeature,
                                  locale,
                                  1,
                                ),
                              })}
                              {composition.fixedQuantity > 0 &&
                                creditInterval && (
                                  <>
                                    {" "}
                                    {t("Plus X credits per period", {
                                      amount: composition.fixedQuantity,
                                      creditName: getFeatureName(
                                        group,
                                        locale,
                                        composition.fixedQuantity,
                                      ),
                                      period: nameInterval(
                                        creditInterval.interval,
                                        t,
                                        creditInterval.intervalCount,
                                      ),
                                    })}
                                  </>
                                )}
                            </>
                          ) : (
                            <>
                              {group.total.value}{" "}
                              {getFeatureName(group, locale, group.total.value)}{" "}
                              {creditInterval && (
                                <>
                                  {t("per")}{" "}
                                  {nameInterval(
                                    creditInterval.interval,
                                    t,
                                    creditInterval.intervalCount,
                                  )}
                                </>
                              )}
                            </>
                          )}
                        </Text>

                        {group.total.used > 0 && (
                          <Flex $alignItems="baseline">
                            <Text
                              style={{ opacity: 0.54 }}
                              $size={
                                0.875 * settings.theme.typography.text.fontSize
                              }
                              $color={settings.theme.typography.text.color}
                            >
                              {group.total.used} {t("used")}
                              {hasAutoTopup &&
                                planCreditGrant &&
                                !isAutoTopupOff(planCreditGrant) && (
                                  <AutoTopupNotice
                                    thresholdCredits={thresholdCredits}
                                    topupAmount={topupAmount}
                                  />
                                )}
                            </Text>
                          </Flex>
                        )}
                      </Flex>

                      {showPerLicense &&
                        typeof licenseQuantity === "number" &&
                        typeof resolvedTotal === "number" &&
                        creditInterval && (
                          <Text
                            style={{ opacity: 0.54 }}
                            $size={
                              0.875 * settings.theme.typography.text.fontSize
                            }
                            $color={settings.theme.typography.text.color}
                          >
                            {composition.fixedQuantity > 0
                              ? t("X licenses times Y credits plus company", {
                                  quantity: licenseQuantity,
                                  licenseName: getFeatureName(
                                    licenseFeature,
                                    locale,
                                    licenseQuantity,
                                  ),
                                  perUnit: perLicenseGrant.amount,
                                  fixed: composition.fixedQuantity,
                                  total: resolvedTotal,
                                  creditName: getFeatureName(
                                    group,
                                    locale,
                                    resolvedTotal,
                                  ),
                                  period: shortenPeriod(
                                    creditInterval.interval,
                                    t,
                                    creditInterval.intervalCount,
                                  ),
                                })
                              : t("X licenses times Y credits", {
                                  quantity: licenseQuantity,
                                  licenseName: getFeatureName(
                                    licenseFeature,
                                    locale,
                                    licenseQuantity,
                                  ),
                                  perUnit: perLicenseGrant.amount,
                                  total: resolvedTotal,
                                  creditName: getFeatureName(
                                    group,
                                    locale,
                                    resolvedTotal,
                                  ),
                                  period: shortenPeriod(
                                    creditInterval.interval,
                                    t,
                                    creditInterval.intervalCount,
                                  ),
                                })}
                          </Text>
                        )}
                    </Flex>
                  );
                })}
              </Flex>

              {planCredits.canExpand && (
                <ExpandListToggle
                  isExpanded={planCredits.isExpanded}
                  onToggle={planCredits.toggle}
                  total={planCredits.total}
                  $marginTop="0.5rem"
                />
              )}

              {hasAutoTopupSelfService && (
                <Flex
                  $justifyContent="space-between"
                  $alignItems="center"
                  $gap="0.5rem"
                  $padding="1.5rem"
                  $backgroundColor={
                    isLightBackground
                      ? darken(settings.theme.card.background, 0.04)
                      : lighten(settings.theme.card.background, 0.04)
                  }
                  $borderRadius="0.5rem"
                >
                  <Flex $flexDirection="column" $gap="0.5rem">
                    <Text display={props.addOns.fontStyle}>
                      {t("Auto Top-up")}
                    </Text>
                    {currentPlan?.includedCreditGrants.reduce(
                      (acc: React.ReactNode[], grant) => {
                        if (
                          !grant.credit ||
                          !isSelfServiceAutoTopupAvailable(grant)
                        ) {
                          return acc;
                        }

                        const autoTopupEnabled =
                          grant.companyAutoTopupEnabled ?? false;

                        if (!autoTopupEnabled) {
                          acc.push(
                            <Text key={grant.id} $leading="tight">
                              {t("Auto top-up disabled for token", {
                                unit: getFeatureName(grant.credit, locale, 1),
                              })}
                            </Text>,
                          );

                          return acc;
                        }

                        const autoTopupThresholdCredits =
                          getAutoTopupThresholdCredits(grant);
                        const autoTopupAmount = getAutoTopupAmount(grant);

                        if (
                          typeof autoTopupThresholdCredits === "number" &&
                          typeof autoTopupAmount === "number"
                        ) {
                          acc.push(
                            <Text key={grant.id} $leading="tight">
                              {t("Adds X tokens when Y remaining in balance", {
                                unit: getFeatureName(
                                  grant.credit,
                                  locale,
                                  autoTopupAmount,
                                ),
                                amount: autoTopupAmount,
                                threshold: autoTopupThresholdCredits,
                              })}
                            </Text>,
                          );
                        }

                        return acc;
                      },
                      [],
                    )}
                  </Flex>

                  <Button
                    type="button"
                    onClick={() => {
                      setCheckoutState({ bypassPlanSelection: true });
                      setLayout("checkout");
                    }}
                    $size="sm"
                    $variant="ghost"
                  >
                    {t("Edit")}
                  </Button>
                </Flex>
              )}
            </Flex>
          )}

        {props.addOns.isVisible &&
          showCredits &&
          creditGroups.autoTopups.length > 0 && (
            <Flex $flexDirection="column" $gap="0.5rem">
              {props.addOns.showLabel && (
                <Text
                  $color={
                    isLightBackground
                      ? darken(settings.theme.card.background, 0.46)
                      : lighten(settings.theme.card.background, 0.46)
                  }
                  $leading="none"
                >
                  {t("Top-ups")}
                </Text>
              )}

              <Flex $flexDirection="column" $gap="1rem">
                {autoTopupCredits.items.map((group, groupIndex) => {
                  const bundle = group?.bundleId
                    ? creditBundles.find((b) => b.id === group.bundleId)
                    : undefined;

                  return (
                    <Flex
                      key={groupIndex}
                      $justifyContent="space-between"
                      $alignItems="center"
                      $flexWrap="wrap"
                      $gap="0.5rem"
                    >
                      {bundle ? (
                        <Text display={props.addOns.fontStyle}>
                          {group.grants.length > 1 && (
                            <Text style={{ opacity: 0.5 }}>
                              ({group.grants.length}){" "}
                            </Text>
                          )}
                          {bundle.name} ({group.quantity}{" "}
                          {getFeatureName(group, locale, group.quantity)})
                        </Text>
                      ) : (
                        <Text display={props.addOns.fontStyle}>
                          {group.grants.length > 1 && (
                            <Text style={{ opacity: 0.5 }}>
                              ({group.grants.length}){" "}
                            </Text>
                          )}
                          {group.quantity}{" "}
                          {getFeatureName(group, locale, group.quantity)}
                        </Text>
                      )}

                      {group.total.used > 0 && (
                        <Text
                          style={{ opacity: 0.54 }}
                          $size={
                            0.875 * settings.theme.typography.text.fontSize
                          }
                          $color={settings.theme.typography.text.color}
                        >
                          {group.total.used} {t("used")}
                        </Text>
                      )}
                    </Flex>
                  );
                })}
              </Flex>

              {autoTopupCredits.canExpand && (
                <ExpandListToggle
                  isExpanded={autoTopupCredits.isExpanded}
                  onToggle={autoTopupCredits.toggle}
                  total={autoTopupCredits.total}
                  $marginTop="0.5rem"
                />
              )}
            </Flex>
          )}

        {props.addOns.isVisible && creditGroups.bundles.length > 0 && (
          <Flex $flexDirection="column" $gap="0.5rem">
            {props.addOns.showLabel && (
              <Text
                $color={
                  isLightBackground
                    ? darken(settings.theme.card.background, 0.46)
                    : lighten(settings.theme.card.background, 0.46)
                }
                $leading="none"
              >
                {t("Credit bundles")}
              </Text>
            )}

            <Flex $flexDirection="column" $gap="1rem">
              {bundleCredits.items.map((group, groupIndex) => {
                const bundle = group?.bundleId
                  ? creditBundles.find((b) => b.id === group.bundleId)
                  : undefined;

                return (
                  <Flex
                    key={groupIndex}
                    $justifyContent="space-between"
                    $alignItems="center"
                    $flexWrap="wrap"
                    $gap="0.5rem"
                  >
                    {bundle ? (
                      <Text display={props.addOns.fontStyle}>
                        {group.grants.length > 1 && (
                          <Text style={{ opacity: 0.5 }}>
                            ({group.grants.length}){" "}
                          </Text>
                        )}
                        {bundle.name} ({group.quantity}{" "}
                        {getFeatureName(group, locale, group.quantity)})
                      </Text>
                    ) : (
                      <Text display={props.addOns.fontStyle}>
                        {group.quantity}{" "}
                        {getFeatureName(group, locale, group.quantity)}
                      </Text>
                    )}

                    {group.total.used > 0 && (
                      <Text
                        style={{ opacity: 0.54 }}
                        $size={0.875 * settings.theme.typography.text.fontSize}
                        $color={settings.theme.typography.text.color}
                      >
                        {group.total.used} {t("used")}
                      </Text>
                    )}
                  </Flex>
                );
              })}
            </Flex>

            {bundleCredits.canExpand && (
              <ExpandListToggle
                isExpanded={bundleCredits.isExpanded}
                onToggle={bundleCredits.toggle}
                total={bundleCredits.total}
                $marginTop="0.5rem"
              />
            )}
          </Flex>
        )}

        {props.addOns.isVisible && creditGroups.promotional.length > 0 && (
          <Flex $flexDirection="column" $gap="0.5rem">
            {props.addOns.showLabel && (
              <Text
                $color={
                  isLightBackground
                    ? darken(settings.theme.card.background, 0.46)
                    : lighten(settings.theme.card.background, 0.46)
                }
                $leading="none"
              >
                {t("Promotional credits")}
              </Text>
            )}

            <Flex $flexDirection="column" $gap="1rem">
              {promotionalCredits.items.map((group, groupIndex) => {
                return (
                  <Flex
                    key={groupIndex}
                    $justifyContent="space-between"
                    $alignItems="center"
                    $flexWrap="wrap"
                    $gap="0.5rem"
                  >
                    <Text display={props.addOns.fontStyle}>
                      {group.quantity}{" "}
                      {getFeatureName(group, locale, group.quantity)}
                    </Text>

                    {group.total.used > 0 && (
                      <Text
                        style={{ opacity: 0.54 }}
                        $size={0.875 * settings.theme.typography.text.fontSize}
                        $color={settings.theme.typography.text.color}
                      >
                        {group.total.used} {t("used")}
                      </Text>
                    )}
                  </Flex>
                );
              })}
            </Flex>

            {promotionalCredits.canExpand && (
              <ExpandListToggle
                isExpanded={promotionalCredits.isExpanded}
                onToggle={promotionalCredits.toggle}
                total={promotionalCredits.total}
                $marginTop="0.5rem"
              />
            )}
          </Flex>
        )}

        {canCheckout &&
          props.callToAction.isVisible &&
          !customPlanBilling?.isAwaitingActivation && (
            <Button
              type="button"
              onClick={() => {
                setLayout("checkout");
              }}
              $size={props.callToAction.buttonSize}
              $color={props.callToAction.buttonStyle}
              $fullWidth
            >
              {t("Change plan")}
            </Button>
          )}
      </Element>
    </>
  );
});

PlanManager.displayName = "PlanManager";
