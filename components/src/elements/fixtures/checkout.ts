/**
 * Checkout fixtures: a catalog as `GET /catalog/view` serves it, a company as
 * `GET /company` does, and a checkout as the `/checkouts` routes do. Typed
 * against the contract so a contract change breaks them at compile time.
 * Absent optionals are omitted rather than `null`, which is what the
 * generated `FromJSON` produces.
 */

import type {
  Catalog,
  CatalogAutoTopup,
  CatalogCheckoutField,
  CatalogCreditBundle,
  CatalogCustomCreditAmount,
  CatalogEntitlement,
  CatalogPlan,
  Checkout,
  CheckoutPriceSnapshot,
  CheckoutProblem,
  Company,
  CompanySubscription,
} from "@schematichq/schematic-react";

import type { CatalogPrice } from "../model/checkoutPrices";

import { NOW, daysFromNow, nextId } from "./builders";

export type Currency = NonNullable<CatalogPrice["currency"]>;

/** A per-unit USD price billed monthly. */
export function catalogPrice(
  overrides: Partial<CatalogPrice> = {},
): CatalogPrice {
  return {
    currency: "usd",
    id: nextId("price"),
    interval: "month",
    intervalCount: 1,
    packageSize: 1,
    price: 1000,
    priceTiers: [],
    scheme: "per_unit",
    ...overrides,
  };
}

export const monthly = (
  price: number,
  currency: Currency = "usd",
): CatalogPrice => catalogPrice({ currency, price });

export const quarterly = (
  price: number,
  currency: Currency = "usd",
): CatalogPrice =>
  catalogPrice({ currency, interval: "month", intervalCount: 3, price });

export const yearly = (
  price: number,
  currency: Currency = "usd",
): CatalogPrice => catalogPrice({ currency, interval: "year", price });

export const oneTime = (
  price: number,
  currency: Currency = "usd",
): CatalogPrice => catalogPrice({ currency, interval: "one-time", price });

/** A recurring plan sold monthly and yearly, valid for the company. */
export function catalogPlan(overrides: Partial<CatalogPlan> = {}): CatalogPlan {
  // `in`, not `??`: a test that leaves a period unpriced says so with an
  // explicit `undefined`.
  const monthlyPrice =
    "monthlyPrice" in overrides ? overrides.monthlyPrice : monthly(2500);
  const yearlyPrice =
    "yearlyPrice" in overrides ? overrides.yearlyPrice : yearly(25000);
  return {
    autoTopups: [],
    availablePeriods: [
      ...(monthlyPrice === undefined ? [] : (["monthly"] as const)),
      ...(overrides.quarterlyPrice === undefined
        ? []
        : (["quarterly"] as const)),
      ...(yearlyPrice === undefined ? [] : (["yearly"] as const)),
    ],
    billingStrategy: "provider_managed",
    chargeType: "recurring",
    companyCanTrial: false,
    currencyPrices: [],
    current: false,
    custom: false,
    description: "",
    entitlements: [],
    icon: "",
    id: nextId("plan"),
    includedCreditGrants: [],
    isTrialable: false,
    monthlyPrice,
    name: "Pro",
    usageViolations: [],
    valid: true,
    yearlyPrice,
    ...overrides,
  };
}

/** A recurring add-on sold monthly and yearly, with every plan. */
export function catalogAddOn(
  overrides: Partial<CatalogPlan> = {},
): CatalogPlan {
  return catalogPlan({
    monthlyPrice: monthly(500),
    name: "Priority support",
    yearlyPrice: yearly(5000),
    id: nextId("addon"),
    ...overrides,
  });
}

/** Seats bought ahead at $5 a month or $50 a year. */
export function payInAdvanceEntitlement(
  overrides: Partial<CatalogEntitlement> = {},
): CatalogEntitlement {
  return {
    currencyPrices: [],
    featureDescription: "",
    featureIcon: "",
    featureId: nextId("feat"),
    featureName: "Seat",
    featurePluralName: "Seats",
    featureSingularName: "Seat",
    featureType: "trait",
    id: nextId("pe"),
    meteredMonthlyPrice: monthly(500),
    meteredYearlyPrice: yearly(5000),
    priceBehavior: "pay_in_advance",
    valueType: "numeric",
    ...overrides,
  };
}

/** 100 credits for $10, with every plan. */
export function creditBundle(
  overrides: Partial<CatalogCreditBundle> = {},
): CatalogCreditBundle {
  return {
    bundleType: "fixed",
    creditId: nextId("cred"),
    creditName: "Credit",
    creditPluralName: "Credits",
    creditSingularName: "Credit",
    currencyPrices: [],
    expiryType: "no_expiry",
    expiryUnit: "days",
    id: nextId("bundle"),
    name: "100 credits",
    price: oneTime(1000),
    quantity: 100,
    ...overrides,
  };
}

export function customCreditAmount(
  overrides: Partial<CatalogCustomCreditAmount> = {},
): CatalogCustomCreditAmount {
  return {
    catalogId: nextId("cat"),
    creditId: nextId("cred"),
    creditName: "Token",
    creditPluralName: "Tokens",
    creditSingularName: "Token",
    currencyPrices: [],
    expiryType: "no_expiry",
    maxQuantity: 10000,
    minQuantity: 100,
    unitPrice: oneTime(1),
    ...overrides,
  };
}

/** A top-up the company may choose: 500 credits when it falls below 100. */
export function autoTopup(
  overrides: Partial<CatalogAutoTopup> = {},
): CatalogAutoTopup {
  return {
    amount: 500,
    availability: "user_controlled",
    creditId: nextId("cred"),
    currencyPrices: [],
    enabled: true,
    planCreditGrantId: nextId("grant"),
    thresholdCredits: 100,
    unitPrice: catalogPrice({ interval: "one-time", price: 2 }),
    ...overrides,
  };
}

export function checkoutField(
  overrides: Partial<CatalogCheckoutField> = {},
): CatalogCheckoutField {
  return {
    id: nextId("cfc"),
    name: "PO Number",
    required: false,
    ...overrides,
  };
}

/** The environment's catalog, checkout on, collecting nothing extra. */
export function catalog(overrides: Partial<Catalog> = {}): Catalog {
  return {
    addOns: [],
    capabilities: { badgeVisibility: false, checkout: true },
    checkoutSettings: {
      bundlePurchaseBehavior: "quantity",
      collectAddress: false,
      collectEmail: false,
      collectPhone: false,
      collectTaxId: false,
      customFields: [],
      prorationBehavior: "invoice_immediately",
      taxCollectionEnabled: false,
    },
    creditBundles: [],
    customCreditAmounts: [],
    customPlanCta: {},
    defaultCurrency: "usd",
    id: nextId("cat"),
    name: "Default",
    plans: [],
    preventSelfServiceDowngrade: false,
    ...overrides,
  } as Catalog;
}

/** An active monthly USD subscription. */
export function subscription(
  overrides: Partial<CompanySubscription> = {},
): CompanySubscription {
  return {
    cancelAtPeriodEnd: false,
    currency: "usd",
    nextBillAt: daysFromNow(30),
    period: "month",
    periodEnd: daysFromNow(30),
    status: "active",
    ...overrides,
  };
}

/** A company on no plan, with no subscription. */
export function company(overrides: Partial<Company> = {}): Company {
  return {
    addOns: [],
    id: nextId("comp"),
    name: "Acme",
    ...overrides,
  };
}

/** The company as `GET /company` reports it on `plan` with a subscription. */
export function companyOn(
  plan: CatalogPlan,
  overrides: Partial<Company> = {},
): Company {
  return company({
    plan: {
      description: plan.description,
      id: plan.id,
      includedCreditIds: [],
      name: plan.name,
      period: "month",
      price: plan.monthlyPrice?.price ?? null,
    },
    subscription: subscription(),
    ...overrides,
  });
}

/** A priced snapshot: $25 due now and each month, a card required. */
export function priceSnapshot(
  overrides: Partial<CheckoutPriceSnapshot> = {},
): CheckoutPriceSnapshot {
  return {
    amountOff: 0,
    currency: "usd",
    customerBalanceApplied: 0,
    customerBalanceRemaining: 0,
    discountAmount: 0,
    discounts: [],
    dueNow: 2500,
    isScheduledDowngrade: false,
    newCharges: 2500,
    optInRequired: false,
    paymentMethodRequired: true,
    percentOff: 0,
    periodStart: NOW,
    pricedAt: NOW,
    promoCodeApplied: false,
    proration: 0,
    totalPerBillingPeriod: 2500,
    ...overrides,
  };
}

export type ProrationDetail = NonNullable<
  CheckoutPriceSnapshot["prorationDetail"]
>;
export type ProrationDetailLine = ProrationDetail["lines"][number];

/** The unused half of a $25 month, given back. */
export function prorationLine(
  overrides: Partial<ProrationDetailLine> = {},
): ProrationDetailLine {
  return {
    amount: -1250,
    kind: "credit",
    periodEnd: daysFromNow(30),
    periodStart: NOW,
    ...overrides,
  };
}

/**
 * A plan change prorated now: half a $25 month back, half a $50 month owed.
 * The credit, charge and total follow the lines unless overridden.
 */
export function prorationDetail(
  overrides: Partial<ProrationDetail> = {},
): ProrationDetail {
  const lines = overrides.lines ?? [
    prorationLine(),
    prorationLine({ amount: 2500, kind: "charge" }),
  ];
  const credit = lines
    .filter((line) => line.amount < 0)
    .reduce((sum, line) => sum + line.amount, 0);
  const charge = lines
    .filter((line) => line.amount >= 0)
    .reduce((sum, line) => sum + line.amount, 0);
  return {
    billedAt: NOW,
    charge,
    credit,
    lines,
    timing: "now",
    total: credit + charge,
    ...overrides,
  };
}

export function problem(
  overrides: Partial<CheckoutProblem> = {},
): CheckoutProblem {
  return {
    blocking: true,
    code: "payment_method_required",
    message: "Add a payment method to complete this checkout.",
    source: "requirement",
    ...overrides,
  };
}

/** An open checkout priced at `priceSnapshot()`. */
export function checkoutDraft(overrides: Partial<Checkout> = {}): Checkout {
  return {
    companyId: "comp_1",
    createdAt: NOW,
    id: nextId("chk"),
    lastActivityAt: NOW,
    priceSnapshot: priceSnapshot(),
    pricedAt: NOW,
    problems: [],
    selections: {
      addOnIds: [],
      autoTopupOverrides: [],
      creditBundles: [],
      customCreditAmounts: [],
      customFieldValues: [],
      intent: "change",
      payInAdvance: [],
      skipTrial: false,
    },
    status: "open",
    updatedAt: NOW,
    version: 1,
    ...overrides,
  } as Checkout;
}
