/**
 * Complete `BillingData` bags for the situations the elements must handle.
 * Each is a function so fixtures never share mutable objects across tests.
 */

import type {
  BillingData,
  CreditUserUsage,
  FeatureUsage,
  PaymentMethod,
} from "@schematichq/schematic-react";

import {
  bankPaymentMethod,
  cardPaymentMethod,
  catalogCreditGrant,
  catalogEntitlement,
  catalogPlan,
  catalogPrice,
  company,
  companyCatalog,
  companyPlan,
  companySubscription,
  creditBalance,
  creditGrant,
  creditLedgerEntry,
  creditOverdraft,
  creditUserUsage,
  daysFromNow,
  discount,
  featureUsage,
  invoice,
  invoicePage,
  logMinutesAgo,
  meteredPrice,
  perLicenseCreditGrant,
  publicCatalog,
  publicCatalogPlan,
  spendPolicy,
  upcomingInvoice,
  walletPaymentMethod,
} from "./builders";
import {
  catalog as checkoutCatalog,
  catalogPlan as checkoutPlan,
  companyOn,
  creditBundle,
  oneTime,
} from "./checkout";

/**
 * Three methods of three kinds, the card the default. Any of them can be
 * removed while the others exist, the default included, which is what the
 * server's `canRemove` says.
 */
export function paymentMethodSet(): PaymentMethod[] {
  return [
    cardPaymentMethod({
      id: "pm_card",
      externalId: "pm_card_ext",
      isDefault: true,
      canRemove: true,
    }),
    bankPaymentMethod({ id: "pm_bank", externalId: "pm_bank_ext" }),
    walletPaymentMethod({ id: "pm_link", externalId: "pm_link_ext" }),
  ];
}

/**
 * A paying company with history: two charges and a credit note on screen,
 * and eleven more behind them. Its next bill spends the last of a stored
 * balance and carries a launch discount.
 */
export function proCompany(): BillingData {
  return {
    invoices: invoicePage(
      [
        invoice({
          id: "inv_3",
          amountDue: 6800,
          dueDate: daysFromNow(-10),
          createdAt: daysFromNow(-11),
        }),
        invoice({
          id: "inv_2",
          amountDue: 6800,
          dueDate: daysFromNow(-40),
          createdAt: daysFromNow(-41),
        }),
        invoice({
          id: "inv_1",
          amountDue: -1500,
          dueDate: daysFromNow(-70),
          createdAt: daysFromNow(-71),
          status: "paid",
        }),
      ],
      true,
      14,
    ),
    upcomingInvoice: upcomingInvoice({
      amountDue: 6800,
      subtotal: 8300,
      customerBalanceApplied: 1500,
      customerBalanceRemaining: 0,
      discounts: [discount()],
    }),
    paymentMethods: paymentMethodSet(),
  };
}

/** A company still trialing: nothing invoiced yet, first bill in a week. */
export function trialingCompany(): BillingData {
  return {
    invoices: invoicePage([]),
    upcomingInvoice: upcomingInvoice({ dueDate: daysFromNow(7) }),
    paymentMethods: [
      cardPaymentMethod({
        id: "pm_card",
        externalId: "pm_card_ext",
        isDefault: true,
        // The last method stays on an active subscription.
        canRemove: false,
      }),
    ],
  };
}

/**
 * A company with no subscription. `null` is the server's answer, not a
 * missing key, which is what the elements have to tell apart from a
 * resource that has not loaded.
 */
export function unbilledCompany(): BillingData {
  return {
    invoices: invoicePage([]),
    upcomingInvoice: null,
    paymentMethods: [],
  };
}

/** The pro company's methods on their own: a default card, a bank, a wallet. */
export function paymentMethods(): BillingData {
  return { paymentMethods: paymentMethodSet() };
}

/** Nothing on file: a 200 with an empty list, never a 404. */
export function paymentMethodsEmpty(): BillingData {
  return { paymentMethods: [] };
}

/**
 * Methods with no default among them, which a provider allows. Nothing is
 * promoted: the pill is empty and every row is among the others.
 */
export function paymentMethodsNoDefault(): BillingData {
  return {
    paymentMethods: paymentMethodSet().map((method) => ({
      ...method,
      isDefault: false,
      canRemove: true,
    })),
  };
}

/**
 * One feature per way a company can be entitled: plan and override,
 * unpriced and each price behavior, a license with per-license credits, a
 * credit-burning feature, a boolean, and an unlimited allowance.
 */
export function featureUsageSet(): FeatureUsage[] {
  return [
    featureUsage({ featureId: "feat_api", featureName: "API call" }),
    featureUsage({
      featureId: "feat_seats",
      featureDescription: "People who can sign in",
      featureIcon: "stacks",
      featureName: "Seat",
      featureType: "trait",
      licenseId: "lic_seats",
      allocation: 12,
      valueNumeric: 12,
      usage: 9,
      priceBehavior: "pay_in_advance",
      price: meteredPrice({ price: 1500 }),
      currentCost: 18000,
      metricPeriod: undefined,
      metricPeriodMonthReset: undefined,
      resetsAt: undefined,
      perLicenseCreditGrants: [perLicenseCreditGrant()],
    }),
    featureUsage({
      featureId: "feat_storage",
      featureDescription: "Files kept in your workspace",
      featureIcon: "folder",
      featureName: "GB of storage",
      featureSingularName: "GB of storage",
      featurePluralName: "GB of storage",
      priceBehavior: "pay_as_you_go",
      allocation: undefined,
      valueNumeric: undefined,
      valueType: "unlimited",
      usage: 1300,
      price: meteredPrice({ price: 2, packageSize: 100 }),
      currentCost: 26,
    }),
    featureUsage({
      featureId: "feat_emails",
      featureDescription: "Messages sent to your customers",
      featureIcon: "paper-plane",
      featureName: "Email",
      priceBehavior: "overage",
      softLimit: 1000,
      usage: 1300,
      price: meteredPrice({
        price: 0,
        scheme: "tiered",
        tiersMode: "graduated",
        priceTiers: [
          { from: 0, to: 1000, perUnitPrice: 0 },
          { from: 1001, perUnitPrice: 5 },
        ],
      }),
      currentCost: 1500,
    }),
    featureUsage({
      featureId: "feat_builds",
      featureName: "Build",
      priceBehavior: "tier",
      allocation: 100,
      valueNumeric: 100,
      usage: 40,
      price: meteredPrice({
        price: 0,
        scheme: "tiered",
        tiersMode: "volume",
        priceTiers: [
          { from: 0, to: 50, perUnitPrice: 10 },
          { from: 51, perUnitPrice: 8, flatPrice: 500 },
        ],
      }),
      currentCost: 400,
    }),
    featureUsage({
      featureId: "feat_generations",
      featureName: "Generation",
      priceBehavior: "credit_burndown",
      allocation: undefined,
      valueType: "credit",
      usage: 120,
      consumptionRate: 2,
      creditId: "bcr_ai",
      creditName: "AI credit",
    }),
    featureUsage({
      featureId: "feat_exports",
      featureName: "Export",
      entitlementType: "company_override",
      companyOverrideId: "co_exports",
      planEntitlementId: undefined,
      allocation: 50,
      valueNumeric: 50,
      usage: 45,
      expiresAt: daysFromNow(30),
    }),
    featureUsage({
      featureId: "feat_sso",
      featureDescription: "Sign in with your identity provider",
      featureIcon: "key",
      featureName: "SSO",
      featureType: "boolean",
      allocation: undefined,
      valueNumeric: undefined,
      valueBool: true,
      valueType: "boolean",
      usage: undefined,
      metricPeriod: undefined,
      metricPeriodMonthReset: undefined,
      resetsAt: undefined,
    }),
  ];
}

export function featureUsageScenario(): BillingData {
  return { featureUsage: featureUsageSet() };
}

/**
 * AI credits with a plan grant, a bundle and a per-license composition; a
 * credit bought with four grants, so its ledger truncates; and a plan
 * credit held none of, as a zero balance with nothing to buy.
 */
export function creditsScenario(): BillingData {
  return {
    creditBalances: [
      creditBalance({
        creditId: "bcr_ai",
        composition: {
          fixedQuantity: 100,
          licenseId: "lic_seats",
          licenseName: "Seat",
          licenseQuantity: 12,
          perLicenseAmount: 10,
          period: "month",
          renewsAt: new Date("2026-09-01T12:00:00.000Z"),
          total: 220,
        },
      }),
      creditBalance({
        creditId: "bcr_export",
        creditIcon: undefined,
        creditName: "Export credit",
        grants: [
          creditGrant({ grantReason: "free", quantity: 5 }),
          creditGrant({ grantReason: "billing_credit_auto_topup" }),
          creditGrant({ grantReason: "purchased" }),
          creditGrant(),
        ],
        purchasable: false,
      }),
      creditBalance({
        creditId: "bcr_seat",
        creditDescription: "",
        creditIcon: undefined,
        creditName: "Seat credit",
        expiresAt: undefined,
        grants: [],
        purchasable: false,
        remaining: 0,
        resetsAt: undefined,
        total: 0,
        used: 0,
      }),
    ],
  };
}

/**
 * Pro with two add-ons, the usage-based features, and credits from every
 * source: the plan's AI credits per seat, with a self-service auto top-up;
 * a bundle bought twice; two auto top-ups; and a promotional grant.
 */
export function planManagerScenario(): BillingData {
  return {
    company: company({
      addOns: [
        companyPlan({
          description: undefined,
          id: "plan_seats",
          name: "Extra seats",
          price: 1000,
        }),
        companyPlan({
          description: undefined,
          id: "plan_onboarding",
          name: "Onboarding",
          period: "one-time",
          price: 50000,
        }),
      ],
      plan: companyPlan({ id: "plan_pro", includedCreditIds: ["bcr_ai"] }),
    }),
    creditBalances: [
      creditBalance({
        autoTopup: {
          amount: 500,
          enabled: true,
          selfService: true,
          thresholdCredits: 50,
        },
        composition: {
          fixedQuantity: 100,
          licenseId: "lic_seats",
          licenseName: "Seat",
          licenseQuantity: 12,
          perLicenseAmount: 10,
          period: "month",
          renewsAt: daysFromNow(10),
          total: 220,
        },
        creditId: "bcr_ai",
        grants: [
          creditGrant({
            bundleId: "bcb_pack",
            bundleName: "500 credit pack",
            createdAt: daysFromNow(-2),
            grantReason: "purchased",
            quantityUsed: 0,
          }),
          creditGrant({
            bundleId: "bcb_pack",
            bundleName: "500 credit pack",
            createdAt: daysFromNow(-12),
            grantReason: "purchased",
            quantityUsed: 40,
          }),
          creditGrant({
            bundleId: "bcb_topup",
            createdAt: daysFromNow(-3),
            grantReason: "billing_credit_auto_topup",
            quantity: 500,
            quantityUsed: 0,
          }),
          creditGrant({
            bundleId: "bcb_topup",
            createdAt: daysFromNow(-6),
            grantReason: "billing_credit_auto_topup",
            quantity: 500,
            quantityUsed: 500,
          }),
          creditGrant({ quantity: 220, quantityUsed: 150 }),
        ],
      }),
      creditBalance({
        creditId: "bcr_export",
        creditIcon: undefined,
        creditName: "Export credit",
        grants: [
          creditGrant({
            createdAt: daysFromNow(-1),
            grantReason: "free",
            quantity: 25,
            quantityUsed: 5,
          }),
        ],
        purchasable: false,
      }),
    ],
    featureUsage: featureUsageSet(),
  };
}

/** Pro in its trial, two weeks to go. */
export function planManagerTrialingScenario(): BillingData {
  return {
    ...planManagerScenario(),
    company: company({
      plan: companyPlan({ id: "plan_pro" }),
      subscription: companySubscription({
        status: "trialing",
        trialEnd: daysFromNow(14),
      }),
    }),
  };
}

/** Entitled to nothing: a loaded, empty list. */
export function featureUsageEmpty(): BillingData {
  return { featureUsage: [] };
}

/**
 * Three plans and two add-ons: Free; Pro, the company's, with features of
 * every kind and a hidden credit; Scale, whose limits the company is over;
 * a recurring add-on and a one-time one; and a custom plan to talk about.
 */
function pricingCatalogParts() {
  const seats = catalogEntitlement({
    featureName: "Seat",
    featureType: "trait",
    priceBehavior: "pay_in_advance",
    valueType: "numeric",
    valueNumeric: null,
    metricPeriod: null,
    currencyPrices: [
      {
        currency: "usd",
        monthlyPrice: catalogPrice({ price: 1000 }),
        yearlyPrice: catalogPrice({ interval: "year", price: 10000 }),
      },
    ],
  });
  const storage = catalogEntitlement({
    featureName: "GB of storage",
    featureSingularName: "GB of storage",
    featurePluralName: "GB of storage",
    featureType: "trait",
    priceBehavior: "overage",
    softLimit: 50,
    valueNumeric: 100,
    metricPeriod: null,
    currencyPrices: [
      {
        currency: "usd",
        monthlyPrice: catalogPrice({ price: 50 }),
        yearlyPrice: catalogPrice({ interval: "year", price: 500 }),
      },
    ],
  });
  const aiCredit = catalogCreditGrant({ creditName: "AI credit" });
  const hiddenCredit = catalogCreditGrant({
    creditName: "Placeholder credit",
    creditAmount: 1_000_000,
    visible: false,
  });
  const free = { name: "Free", description: "For trying it out", monthly: 0 };
  const pro = {
    name: "Pro",
    monthly: 2900,
    entitlements: [
      catalogEntitlement({ featureName: "API call", valueNumeric: 10_000 }),
      seats,
      storage,
      catalogEntitlement({
        featureName: "SSO",
        featureType: "boolean",
        valueType: "boolean",
        valueNumeric: null,
        metricPeriod: null,
      }),
      catalogEntitlement({
        featureName: "Project",
        featureType: "trait",
        valueType: "unlimited",
        valueNumeric: null,
        metricPeriod: null,
      }),
    ],
    includedCreditGrants: [aiCredit, hiddenCredit],
  };
  const scale = {
    name: "Scale",
    description: "For larger teams",
    monthly: 9900,
    entitlements: [
      catalogEntitlement({ featureName: "API call", valueNumeric: 100_000 }),
    ],
    isTrialable: true,
    trialDays: 14,
  };
  const support = {
    name: "Priority support",
    description: "A one-hour response",
    monthly: 4900,
  };
  const onboarding = {
    name: "Onboarding",
    description: "A guided setup",
    availablePeriods: [],
    chargeType: "one_time" as const,
    currencyPrices: [
      {
        currency: "usd" as const,
        oneTimePrice: catalogPrice({ interval: "one-time", price: 50_000 }),
      },
    ],
  };
  return { free, pro, scale, support, onboarding };
}

/** The pricing table as the company on Pro, monthly, sees it. */
export function pricingTableScenario(): BillingData {
  const { free, pro, scale, support, onboarding } = pricingCatalogParts();
  return {
    catalog: companyCatalog({
      plans: [
        catalogPlan(free),
        catalogPlan({ ...pro, current: true }),
        catalogPlan({
          ...scale,
          valid: false,
          invalidReason: "feature_usage_exceeded",
          usageViolations: [
            {
              featureId: "feat_api",
              featureName: "API call",
              usage: 120_000,
              limit: 100_000,
            },
          ],
        }),
      ],
      addOns: [catalogPlan(support), catalogPlan(onboarding)],
      customPlanCta: {
        ctaText: "Talk to sales",
        ctaUrl: "https://example.com/sales",
        priceText: "Let's talk",
      },
    }),
    company: company({
      subscription: companySubscription({ period: "month" }),
    }),
  };
}

/** The same table for a visitor nobody has signed in as. */
export function pricingTablePublicScenario(): BillingData {
  const { free, pro, scale, support, onboarding } = pricingCatalogParts();
  return {
    publicCatalog: publicCatalog({
      plans: [
        publicCatalogPlan(free),
        publicCatalogPlan(pro),
        publicCatalogPlan(scale),
      ],
      addOns: [publicCatalogPlan(support), publicCatalogPlan(onboarding)],
    }),
  };
}

/**
 * The roadmap's credit log: draws by three people, an auto top-up, and an
 * older plan grant and period reset, newest first.
 */
export function creditLogScenario(): BillingData {
  const day = 24 * 60;
  const grant = {
    feature: undefined,
    usageReason: undefined,
    user: undefined,
  } as const;
  return {
    creditLedger: {
      entries: [
        creditLedgerEntry({
          amount: -1.5,
          eventAt: logMinutesAgo(46),
          feature: { id: "feat_prompt", name: "Dashboard prompt" },
          user: { id: "user_fynn", name: "Fynn Glover" },
        }),
        creditLedgerEntry({
          ...grant,
          amount: 1000,
          bundle: { id: "bcb_booster", name: "Booster pack" },
          eventAt: logMinutesAgo(68),
          grantReason: "billing_credit_auto_topup",
          kind: "grant",
        }),
        creditLedgerEntry({
          eventAt: logMinutesAgo(72),
          user: { id: "user_sana", name: "Sana Chen" },
        }),
        creditLedgerEntry({
          amount: -3,
          eventAt: logMinutesAgo(238),
          feature: { id: "feat_chat", name: "AI conversation" },
          user: { id: "user_sana", name: "Sana Chen" },
        }),
        creditLedgerEntry({
          amount: -1.5,
          eventAt: logMinutesAgo(day),
          feature: { id: "feat_prompt", name: "Dashboard prompt" },
          user: { id: "user_marcus", name: "Marcus Okafor" },
        }),
        creditLedgerEntry({
          amount: -1,
          eventAt: logMinutesAgo(day + 345),
          feature: { id: "feat_prompt", name: "Dashboard prompt" },
          user: undefined,
        }),
        creditLedgerEntry({
          ...grant,
          amount: 5000,
          eventAt: logMinutesAgo(23 * day),
          grantReason: "plan",
          kind: "grant",
        }),
        creditLedgerEntry({
          ...grant,
          amount: -410,
          eventAt: logMinutesAgo(23 * day + 1),
          grantReason: "plan",
          kind: "zero_out",
          zeroedOutReason: "plan_period_reset",
        }),
      ],
    },
  };
}

/**
 * The roadmap's bundles for AI credits on Pro: Booster and Growth on offer,
 * Scale sold only with Enterprise.
 */
export function creditBundlesScenario(): BillingData {
  const pro = checkoutPlan({ current: true, id: "plan_pro", name: "Pro" });
  const ai = {
    creditId: "bcr_ai",
    creditName: "AI credit",
    creditPluralName: "AI credits",
    creditSingularName: "AI credit",
  };
  return {
    catalog: checkoutCatalog({
      creditBundles: [
        creditBundle({
          ...ai,
          id: "bcb_booster",
          name: "Booster",
          price: oneTime(1000),
          quantity: 500,
        }),
        creditBundle({
          ...ai,
          expiryType: "duration",
          expiryUnit: "days",
          expiryUnitCount: 90,
          id: "bcb_growth",
          name: "Growth",
          price: oneTime(3500),
          quantity: 2000,
        }),
        creditBundle({
          ...ai,
          compatiblePlanIds: ["plan_enterprise"],
          id: "bcb_scale",
          name: "Scale",
          price: oneTime(15000),
          quantity: 10000,
        }),
      ],
      plans: [pro],
    }),
    company: companyOn(pro),
  };
}

/**
 * AI credits billed past zero, with a limit of 2,000 the company set and
 * 1,240 of it used, beside a credit the plan stops at zero.
 */
export function overageLimitScenario(): BillingData {
  return {
    creditBalances: [
      creditBalance({
        creditId: "bcr_ai",
        overdraft: creditOverdraft({
          companyLimit: 2000,
          debt: 1240,
          limitSource: "company",
          overdraftLimit: 2000,
        }),
        remaining: 0,
        used: 1000,
      }),
      creditBalance({
        creditId: "bcr_export",
        creditName: "Export credit",
      }),
    ],
  };
}

/**
 * The roadmap's limits on AI credits at Acme: a company cap per billing
 * period, Ada near her daily cap, Bo at his, Cy capped per use.
 */
export function usageControlsScenario(): BillingData {
  const user = (id: string, name: string) => ({
    scopeType: "user" as const,
    user: { id, name },
    userId: id,
  });
  return {
    company: company({ id: "comp_acme", name: "Acme" }),
    creditBalances: [
      creditBalance({
        creditId: "bcr_ai",
        creditName: "AI credit",
        creditPluralName: "AI credits",
        creditSingularName: "AI credit",
      }),
    ],
    spendPolicies: [
      spendPolicy({
        consumed: 3200,
        headroom: 6800,
        id: "csp_company",
        resetsAt: daysFromNow(10),
        windowAmount: 10000,
        windowUnit: "billing_period",
      }),
      spendPolicy({
        ...user("user_ada", "Ada"),
        consumed: 42,
        headroom: 8,
        id: "csp_ada",
        windowAmount: 50,
      }),
      spendPolicy({
        ...user("user_bo", "Bo"),
        consumed: 200,
        headroom: 0,
        id: "csp_bo",
        windowAmount: 200,
      }),
      spendPolicy({
        ...user("user_cy", "Cy"),
        consumed: undefined,
        headroom: undefined,
        id: "csp_cy",
        maxPerDraw: 25,
        resetsAt: undefined,
        windowAmount: undefined,
        windowCount: 0,
        windowUnit: undefined,
      }),
    ],
  };
}

/** Per-user consumption for the usage-controls scenario's person picker. */
export function usageControlsUsers(): Record<string, CreditUserUsage> {
  return { bcr_ai: creditUserUsage() };
}

export const SCENARIOS = {
  pro: proCompany,
  trialing: trialingCompany,
  unbilled: unbilledCompany,
  paymentMethods,
  paymentMethodsEmpty,
  paymentMethodsNoDefault,
  featureUsage: featureUsageScenario,
  featureUsageEmpty,
  credits: creditsScenario,
  creditBundles: creditBundlesScenario,
  creditLog: creditLogScenario,
  overageLimit: overageLimitScenario,
  planManager: planManagerScenario,
  planManagerTrialing: planManagerTrialingScenario,
  pricingTable: pricingTableScenario,
  pricingTablePublic: pricingTablePublicScenario,
  usageControls: usageControlsScenario,
} satisfies Record<string, () => BillingData>;

export type ScenarioName = keyof typeof SCENARIOS;
