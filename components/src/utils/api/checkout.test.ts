import type {
  BillingPriceView,
  PlanCreditGrantView,
} from "../../api/checkoutexternal";
import {
  BillingCreditAutoTopupAvailability,
  PlanIcon,
} from "../../api/checkoutexternal";
import type {
  AutoTopupConfig,
  CreditBundle,
  CustomCreditAmount,
  SelectedPlan,
  UsageBasedEntitlement,
} from "../../types";
import {
  buildAddOnCompatibilityLookup,
  buildAddOnRequestBody,
  buildAutoTopupRequestBody,
  buildCreditBundlesRequestBody,
  buildCustomCreditAmountsRequestBody,
  buildPayInAdvanceRequestBody,
  isAddOnCompatibleWithLookup,
  isCreditOnlyCheckout,
  isScheduledCheckoutConflictMessage,
} from "./checkout";

function makeUsageBasedEntitlement(
  overrides: Partial<UsageBasedEntitlement> = {},
): UsageBasedEntitlement {
  return {
    createdAt: new Date(),
    currencyPrices: [],
    environmentId: "env-1",
    featureId: "feat-1",
    id: "ent-1",
    planId: "plan-1",
    ruleId: "rule-1",
    updatedAt: new Date(),
    valueType: "numeric" as any,
    warningTiers: [],
    allocation: 0,
    usage: 0,
    quantity: 0,
    ...overrides,
  };
}

function makeSelectedPlan(overrides: Partial<SelectedPlan> = {}): SelectedPlan {
  return {
    availablePeriods: [],
    billingStrategy: "schematic_managed",
    chargeType: "recurring" as any,
    companyCanTrial: false,
    companyCount: 0,
    compatiblePlanIds: [],
    controlledBy: "self_serve" as any,
    createdAt: new Date(),
    credits: [],
    currencyPrices: [],
    current: false,
    custom: false,
    description: "",
    entitlements: [],
    features: [],
    icon: PlanIcon.Blue,
    id: "addon-1",
    includedCreditGrants: [],
    isCustom: false,
    isDefault: false,
    isFree: false,
    isTrialable: false,
    name: "Add-on",
    planType: "add_on" as any,
    updatedAt: new Date(),
    usageViolations: [],
    valid: true,
    versions: [],
    isSelected: false,
    ...overrides,
  };
}

function makeBillingPriceView(
  overrides: Partial<BillingPriceView> = {},
): BillingPriceView {
  return {
    billingScheme: "per_unit" as any,
    createdAt: new Date(),
    currency: "usd",
    id: "price-view-1",
    interval: "month" as any,
    intervalCount: 1,
    isActive: true,
    packageSize: 1,
    price: 1000,
    priceExternalId: "ext-1",
    priceId: "price-id-1",
    priceTier: [],
    productExternalId: "prod-ext-1",
    productId: "prod-1",
    productName: "Product",
    providerType: "stripe" as any,
    updatedAt: new Date(),
    usageType: "licensed" as any,
    ...overrides,
  };
}

function makeCreditBundle(overrides: Partial<CreditBundle> = {}): CreditBundle {
  return {
    bundleType: "one_time" as any,
    compatiblePlanIds: [],
    createdAt: new Date(),
    creditId: "credit-1",
    creditName: "Credits",
    currencyPrices: [],
    expiryType: "never" as any,
    expiryUnit: "month" as any,
    hasGrants: false,
    id: "bundle-1",
    name: "Bundle",
    status: "active" as any,
    updatedAt: new Date(),
    count: 0,
    ...overrides,
  };
}

function makeCustomCreditAmount(
  overrides: Partial<CustomCreditAmount> = {},
): CustomCreditAmount {
  return {
    catalogId: "catalog-1",
    creditId: "credit-1",
    creditName: "Credits",
    currencyPrices: [],
    expiryType: "never" as any,
    minQuantity: 100,
    maxQuantity: 1000,
    quantity: 0,
    ...overrides,
  };
}

function makePlanCreditGrant(
  overrides: Partial<PlanCreditGrantView> = {},
): PlanCreditGrantView {
  return {
    id: "grant-1",
    billingCreditAutoTopupAvailability: null,
    ...overrides,
  } as PlanCreditGrantView;
}

function makeAutoTopupConfig(
  overrides: Partial<AutoTopupConfig> = {},
): AutoTopupConfig {
  return {
    companyAutoTopupEnabled: true,
    companyAutoTopupThresholdCredits: 10,
    companyAutoTopupAmount: 100,
    ...overrides,
  };
}

describe("buildAutoTopupRequestBody", () => {
  it("should return an empty array for empty credit grants", () => {
    const result = buildAutoTopupRequestBody({
      creditGrants: [],
      autoTopupConfigs: new Map(),
    });
    expect(result).toEqual([]);
  });

  it("should emit an override for a grant with a config and availability not off", () => {
    const creditGrants = [
      makePlanCreditGrant({
        id: "grant-1",
        billingCreditAutoTopupAvailability:
          BillingCreditAutoTopupAvailability.Automatic,
      }),
    ];
    const autoTopupConfigs = new Map([["grant-1", makeAutoTopupConfig()]]);

    const result = buildAutoTopupRequestBody({
      creditGrants,
      autoTopupConfigs,
    });

    expect(result).toEqual([
      {
        planCreditGrantId: "grant-1",
        autoTopupEnabled: true,
        autoTopupAmount: 100,
        autoTopupThresholdCredits: 10,
      },
    ]);
  });

  it("should skip a grant whose availability is off even when a config exists", () => {
    const creditGrants = [
      makePlanCreditGrant({
        id: "grant-1",
        billingCreditAutoTopupAvailability:
          BillingCreditAutoTopupAvailability.Off,
      }),
    ];
    const autoTopupConfigs = new Map([
      ["grant-1", makeAutoTopupConfig({ companyAutoTopupEnabled: false })],
    ]);

    const result = buildAutoTopupRequestBody({
      creditGrants,
      autoTopupConfigs,
    });

    expect(result).toEqual([]);
  });

  it("should skip a grant without a matching config", () => {
    const creditGrants = [
      makePlanCreditGrant({
        id: "grant-1",
        billingCreditAutoTopupAvailability:
          BillingCreditAutoTopupAvailability.Automatic,
      }),
    ];

    const result = buildAutoTopupRequestBody({
      creditGrants,
      autoTopupConfigs: new Map(),
    });

    expect(result).toEqual([]);
  });

  it("should emit overrides only for non-off grants in a mixed set", () => {
    const creditGrants = [
      makePlanCreditGrant({
        id: "grant-on",
        billingCreditAutoTopupAvailability:
          BillingCreditAutoTopupAvailability.Automatic,
      }),
      makePlanCreditGrant({
        id: "grant-off",
        billingCreditAutoTopupAvailability:
          BillingCreditAutoTopupAvailability.Off,
      }),
    ];
    const autoTopupConfigs = new Map([
      ["grant-on", makeAutoTopupConfig({ companyAutoTopupAmount: 50 })],
      ["grant-off", makeAutoTopupConfig()],
    ]);

    const result = buildAutoTopupRequestBody({
      creditGrants,
      autoTopupConfigs,
    });

    expect(result).toEqual([
      {
        planCreditGrantId: "grant-on",
        autoTopupEnabled: true,
        autoTopupAmount: 50,
        autoTopupThresholdCredits: 10,
      },
    ]);
  });
});

describe("buildPayInAdvanceRequestBody", () => {
  it("should return an empty array for empty entitlements", () => {
    const result = buildPayInAdvanceRequestBody({
      entitlements: [],
      period: "month",
    });
    expect(result).toEqual([]);
  });

  it("should pick monthly price when period is month", () => {
    const entitlements = [
      makeUsageBasedEntitlement({
        meteredMonthlyPrice: makeBillingPriceView({
          priceId: "monthly-price-1",
        }),
        meteredYearlyPrice: makeBillingPriceView({
          priceId: "yearly-price-1",
        }),
        quantity: 5,
      }),
    ];

    const result = buildPayInAdvanceRequestBody({
      entitlements,
      period: "month",
    });

    expect(result).toEqual([{ priceId: "monthly-price-1", quantity: 5 }]);
  });

  it("should pick yearly price when period is year", () => {
    const entitlements = [
      makeUsageBasedEntitlement({
        meteredMonthlyPrice: makeBillingPriceView({
          priceId: "monthly-price-1",
        }),
        meteredYearlyPrice: makeBillingPriceView({
          priceId: "yearly-price-1",
        }),
        quantity: 10,
      }),
    ];

    const result = buildPayInAdvanceRequestBody({
      entitlements,
      period: "year",
    });

    expect(result).toEqual([{ priceId: "yearly-price-1", quantity: 10 }]);
  });

  it("should skip entitlements without a matching price for the period", () => {
    const entitlements = [
      makeUsageBasedEntitlement({
        meteredMonthlyPrice: undefined,
        meteredYearlyPrice: makeBillingPriceView({
          priceId: "yearly-price-1",
        }),
        quantity: 5,
      }),
    ];

    const result = buildPayInAdvanceRequestBody({
      entitlements,
      period: "month",
    });
    expect(result).toEqual([]);
  });

  it("should skip entitlements without a priceId on the matching price", () => {
    const priceWithNoPriceId = makeBillingPriceView();
    // Force priceId to be falsy
    (priceWithNoPriceId as any).priceId = "";

    const entitlements = [
      makeUsageBasedEntitlement({
        meteredMonthlyPrice: priceWithNoPriceId,
        quantity: 5,
      }),
    ];

    const result = buildPayInAdvanceRequestBody({
      entitlements,
      period: "month",
    });
    expect(result).toEqual([]);
  });

  it("should handle multiple entitlements and filter correctly", () => {
    const entitlements = [
      makeUsageBasedEntitlement({
        meteredMonthlyPrice: makeBillingPriceView({
          priceId: "price-a",
        }),
        quantity: 3,
      }),
      makeUsageBasedEntitlement({
        meteredMonthlyPrice: undefined,
        quantity: 7,
      }),
      makeUsageBasedEntitlement({
        meteredMonthlyPrice: makeBillingPriceView({
          priceId: "price-c",
        }),
        quantity: 1,
      }),
    ];

    const result = buildPayInAdvanceRequestBody({
      entitlements,
      period: "month",
    });

    expect(result).toEqual([
      { priceId: "price-a", quantity: 3 },
      { priceId: "price-c", quantity: 1 },
    ]);
  });

  it("should include entitlements with zero quantity if they have a priceId", () => {
    const entitlements = [
      makeUsageBasedEntitlement({
        meteredMonthlyPrice: makeBillingPriceView({
          priceId: "price-zero",
        }),
        quantity: 0,
      }),
    ];

    const result = buildPayInAdvanceRequestBody({
      entitlements,
      period: "month",
    });
    expect(result).toEqual([{ priceId: "price-zero", quantity: 0 }]);
  });
});

describe("buildAddOnRequestBody", () => {
  it("should return an empty array for empty addOns", () => {
    const result = buildAddOnRequestBody({
      addOns: [],
      period: "month",
      shouldTrial: false,
    });
    expect(result).toEqual([]);
  });

  it("should exclude add-ons that are not selected", () => {
    const addOns = [
      makeSelectedPlan({
        id: "addon-1",
        isSelected: false,
        monthlyPrice: {
          id: "mp-1",
          price: 500,
          currency: "usd",
          externalPriceId: "ext-1",
          interval: "month" as any,
          intervalCount: 1,
          providerType: "stripe" as any,
          scheme: "per_unit" as any,
        },
      }),
    ];

    const result = buildAddOnRequestBody({
      addOns,
      period: "month",
      shouldTrial: false,
    });
    expect(result).toEqual([]);
  });

  it("should exclude all add-ons when shouldTrial is true", () => {
    const addOns = [
      makeSelectedPlan({
        id: "addon-1",
        isSelected: true,
        monthlyPrice: {
          id: "mp-1",
          price: 500,
          currency: "usd",
          externalPriceId: "ext-1",
          interval: "month" as any,
          intervalCount: 1,
          providerType: "stripe" as any,
          scheme: "per_unit" as any,
        },
      }),
    ];

    const result = buildAddOnRequestBody({
      addOns,
      period: "month",
      shouldTrial: true,
    });
    expect(result).toEqual([]);
  });

  it("should include a selected add-on with a monthly price when period is month", () => {
    const addOns = [
      makeSelectedPlan({
        id: "addon-1",
        isSelected: true,
        monthlyPrice: {
          id: "mp-1",
          price: 500,
          currency: "usd",
          externalPriceId: "ext-1",
          interval: "month" as any,
          intervalCount: 1,
          providerType: "stripe" as any,
          scheme: "per_unit" as any,
        },
      }),
    ];

    const result = buildAddOnRequestBody({
      addOns,
      period: "month",
      shouldTrial: false,
    });
    expect(result).toEqual([{ addOnId: "addon-1", priceId: "mp-1" }]);
  });

  it("should include a selected add-on with a yearly price when period is year", () => {
    const addOns = [
      makeSelectedPlan({
        id: "addon-1",
        isSelected: true,
        yearlyPrice: {
          id: "yp-1",
          price: 5000,
          currency: "usd",
          externalPriceId: "ext-1",
          interval: "year" as any,
          intervalCount: 1,
          providerType: "stripe" as any,
          scheme: "per_unit" as any,
        },
      }),
    ];

    const result = buildAddOnRequestBody({
      addOns,
      period: "year",
      shouldTrial: false,
    });
    expect(result).toEqual([{ addOnId: "addon-1", priceId: "yp-1" }]);
  });

  it("should include a selected add-on with zero price", () => {
    const addOns = [
      makeSelectedPlan({
        id: "addon-1",
        isSelected: true,
        monthlyPrice: {
          id: "mp-1",
          price: 0,
          currency: "usd",
          externalPriceId: "ext-1",
          interval: "month" as any,
          intervalCount: 1,
          providerType: "stripe" as any,
          scheme: "per_unit" as any,
        },
      }),
    ];

    const result = buildAddOnRequestBody({
      addOns,
      period: "month",
      shouldTrial: false,
    });
    expect(result).toEqual([{ addOnId: "addon-1", priceId: "mp-1" }]);
  });

  it("should exclude a selected add-on without a price for the period", () => {
    const addOns = [
      makeSelectedPlan({
        id: "addon-1",
        isSelected: true,
        monthlyPrice: undefined,
        yearlyPrice: undefined,
      }),
    ];

    const result = buildAddOnRequestBody({
      addOns,
      period: "month",
      shouldTrial: false,
    });
    expect(result).toEqual([]);
  });

  it("should use oneTimePrice for one_time charge type add-ons regardless of period", () => {
    const addOns = [
      makeSelectedPlan({
        id: "addon-ot",
        isSelected: true,
        chargeType: "one_time" as any,
        oneTimePrice: {
          id: "otp-1",
          price: 2000,
          currency: "usd",
          externalPriceId: "ext-1",
          interval: "month" as any,
          intervalCount: 1,
          providerType: "stripe" as any,
          scheme: "per_unit" as any,
        },
        monthlyPrice: undefined,
        yearlyPrice: undefined,
      }),
    ];

    const resultMonth = buildAddOnRequestBody({
      addOns,
      period: "month",
      shouldTrial: false,
    });
    expect(resultMonth).toEqual([{ addOnId: "addon-ot", priceId: "otp-1" }]);

    const resultYear = buildAddOnRequestBody({
      addOns,
      period: "year",
      shouldTrial: false,
    });
    expect(resultYear).toEqual([{ addOnId: "addon-ot", priceId: "otp-1" }]);
  });

  it("should handle multiple add-ons with mixed selection states", () => {
    const addOns = [
      makeSelectedPlan({
        id: "addon-1",
        isSelected: true,
        monthlyPrice: {
          id: "mp-1",
          price: 500,
          currency: "usd",
          externalPriceId: "ext-1",
          interval: "month" as any,
          intervalCount: 1,
          providerType: "stripe" as any,
          scheme: "per_unit" as any,
        },
      }),
      makeSelectedPlan({
        id: "addon-2",
        isSelected: false,
        monthlyPrice: {
          id: "mp-2",
          price: 300,
          currency: "usd",
          externalPriceId: "ext-2",
          interval: "month" as any,
          intervalCount: 1,
          providerType: "stripe" as any,
          scheme: "per_unit" as any,
        },
      }),
      makeSelectedPlan({
        id: "addon-3",
        isSelected: true,
        monthlyPrice: {
          id: "mp-3",
          price: 700,
          currency: "usd",
          externalPriceId: "ext-3",
          interval: "month" as any,
          intervalCount: 1,
          providerType: "stripe" as any,
          scheme: "per_unit" as any,
        },
      }),
    ];

    const result = buildAddOnRequestBody({
      addOns,
      period: "month",
      shouldTrial: false,
    });
    expect(result).toEqual([
      { addOnId: "addon-1", priceId: "mp-1" },
      { addOnId: "addon-3", priceId: "mp-3" },
    ]);
  });
});

describe("buildAddOnCompatibilityLookup / isAddOnCompatibleWithLookup", () => {
  const compatibilities = [
    {
      sourcePlanId: "addon-restricted",
      compatiblePlanIds: ["plan-a", "plan-b"],
    },
    { sourcePlanId: "addon-empty", compatiblePlanIds: [] },
  ];
  const lookup = buildAddOnCompatibilityLookup(compatibilities);

  it("treats an add-on with no compatibility entry as compatible", () => {
    expect(isAddOnCompatibleWithLookup(lookup, "addon-unknown", "plan-a")).toBe(
      true,
    );
  });

  it("treats an add-on with an empty compatiblePlanIds as compatible", () => {
    expect(isAddOnCompatibleWithLookup(lookup, "addon-empty", "plan-a")).toBe(
      true,
    );
  });

  it("returns true when the plan is in compatiblePlanIds", () => {
    expect(
      isAddOnCompatibleWithLookup(lookup, "addon-restricted", "plan-b"),
    ).toBe(true);
  });

  it("returns false when the plan is not in compatiblePlanIds", () => {
    expect(
      isAddOnCompatibleWithLookup(lookup, "addon-restricted", "plan-c"),
    ).toBe(false);
  });

  it("returns false for a restricted add-on when no plan is provided", () => {
    expect(
      isAddOnCompatibleWithLookup(lookup, "addon-restricted", undefined),
    ).toBe(false);
  });

  it("treats any add-on as compatible for an empty lookup", () => {
    const emptyLookup = buildAddOnCompatibilityLookup();
    expect(
      isAddOnCompatibleWithLookup(emptyLookup, "addon-restricted", "plan-a"),
    ).toBe(true);
  });

  it("keeps the first entry when a source plan id is duplicated", () => {
    const dupLookup = buildAddOnCompatibilityLookup([
      { sourcePlanId: "addon-dup", compatiblePlanIds: ["plan-a"] },
      { sourcePlanId: "addon-dup", compatiblePlanIds: ["plan-b"] },
    ]);

    expect(isAddOnCompatibleWithLookup(dupLookup, "addon-dup", "plan-a")).toBe(
      true,
    );
    expect(isAddOnCompatibleWithLookup(dupLookup, "addon-dup", "plan-b")).toBe(
      false,
    );
  });
});

describe("buildCreditBundlesRequestBody", () => {
  it("should return an empty array for empty credit bundles", () => {
    const result = buildCreditBundlesRequestBody([]);
    expect(result).toEqual([]);
  });

  it("should include bundles with count greater than zero", () => {
    const bundles = [
      makeCreditBundle({ id: "bundle-1", count: 3 }),
      makeCreditBundle({ id: "bundle-2", count: 1 }),
    ];

    const result = buildCreditBundlesRequestBody(bundles);

    expect(result).toEqual([
      { bundleId: "bundle-1", quantity: 3 },
      { bundleId: "bundle-2", quantity: 1 },
    ]);
  });

  it("should exclude bundles with count of zero", () => {
    const bundles = [makeCreditBundle({ id: "bundle-1", count: 0 })];

    const result = buildCreditBundlesRequestBody(bundles);
    expect(result).toEqual([]);
  });

  it("should exclude bundles with negative count", () => {
    const bundles = [makeCreditBundle({ id: "bundle-1", count: -1 })];

    const result = buildCreditBundlesRequestBody(bundles);
    expect(result).toEqual([]);
  });

  it("should handle a mix of zero and positive counts", () => {
    const bundles = [
      makeCreditBundle({ id: "bundle-1", count: 0 }),
      makeCreditBundle({ id: "bundle-2", count: 5 }),
      makeCreditBundle({ id: "bundle-3", count: 0 }),
      makeCreditBundle({ id: "bundle-4", count: 2 }),
    ];

    const result = buildCreditBundlesRequestBody(bundles);

    expect(result).toEqual([
      { bundleId: "bundle-2", quantity: 5 },
      { bundleId: "bundle-4", quantity: 2 },
    ]);
  });

  it("should map id to bundleId and count to quantity", () => {
    const bundles = [makeCreditBundle({ id: "my-bundle-id", count: 42 })];

    const result = buildCreditBundlesRequestBody(bundles);

    expect(result).toHaveLength(1);
    expect(result[0]).toHaveProperty("bundleId", "my-bundle-id");
    expect(result[0]).toHaveProperty("quantity", 42);
    expect(result[0]).not.toHaveProperty("id");
    expect(result[0]).not.toHaveProperty("count");
  });
});

describe("buildCustomCreditAmountsRequestBody", () => {
  it("returns an empty array for no custom amounts", () => {
    expect(buildCustomCreditAmountsRequestBody([])).toEqual([]);
  });

  it("sends only amounts being bought, keyed by catalog and credit", () => {
    const result = buildCustomCreditAmountsRequestBody([
      makeCustomCreditAmount({ creditId: "credit-1", quantity: 0 }),
      makeCustomCreditAmount({ creditId: "credit-2", quantity: 250 }),
    ]);

    expect(result).toEqual([
      { catalogId: "catalog-1", creditId: "credit-2", quantity: 250 },
    ]);
  });
});

describe("isCreditOnlyCheckout", () => {
  const pricedAddOn = (isSelected: boolean) =>
    makeSelectedPlan({
      isSelected,
      monthlyPrice: {
        id: "mp-1",
        price: 500,
        currency: "usd",
        externalPriceId: "ext-1",
        interval: "month" as any,
        intervalCount: 1,
        providerType: "stripe" as any,
        scheme: "per_unit" as any,
      },
    });

  const options = (
    overrides: Partial<Parameters<typeof isCreditOnlyCheckout>[0]> = {},
  ) => ({
    creditBundles: [],
    customCreditAmounts: [],
    addOns: [],
    period: "month",
    ...overrides,
  });

  it("is true for bundles alone", () => {
    expect(
      isCreditOnlyCheckout(
        options({ creditBundles: [makeCreditBundle({ count: 1 })] }),
      ),
    ).toBe(true);
  });

  it("is true for a custom amount alone", () => {
    expect(
      isCreditOnlyCheckout(
        options({
          customCreditAmounts: [makeCustomCreditAmount({ quantity: 100 })],
        }),
      ),
    ).toBe(true);
  });

  it("is false when nothing is bought", () => {
    expect(
      isCreditOnlyCheckout(
        options({
          creditBundles: [makeCreditBundle({ count: 0 })],
          customCreditAmounts: [makeCustomCreditAmount({ quantity: 0 })],
        }),
      ),
    ).toBe(false);
  });

  it("is false with a plan", () => {
    expect(
      isCreditOnlyCheckout(
        options({
          plan: makeSelectedPlan({ planType: "plan" as any }),
          customCreditAmounts: [makeCustomCreditAmount({ quantity: 100 })],
        }),
      ),
    ).toBe(false);
  });

  it("is false with a priced add-on selected", () => {
    expect(
      isCreditOnlyCheckout(
        options({
          addOns: [pricedAddOn(true)],
          customCreditAmounts: [makeCustomCreditAmount({ quantity: 100 })],
        }),
      ),
    ).toBe(false);
  });

  it("ignores an unselected add-on", () => {
    expect(
      isCreditOnlyCheckout(
        options({
          addOns: [pricedAddOn(false)],
          customCreditAmounts: [makeCustomCreditAmount({ quantity: 100 })],
        }),
      ),
    ).toBe(true);
  });
});

describe("isScheduledCheckoutConflictMessage", () => {
  // Mirror the four 409 messages the API can emit (api/apps/errors/errors.go).
  // All four must trip the matcher so the UI shows the friendly "downgrade
  // pending" copy instead of the generic fallback.
  it.each([
    "a scheduled checkout already exists for this company",
    "cannot purchase add-ons while a scheduled downgrade is pending; cancel the scheduled downgrade first",
    "cannot purchase pay-in-advance entitlements while a scheduled downgrade is pending; cancel the scheduled downgrade first",
    "cannot purchase credits while a scheduled downgrade is pending; cancel the scheduled downgrade first",
  ])("matches the API conflict message: %s", (msg) => {
    expect(isScheduledCheckoutConflictMessage(msg)).toBe(true);
  });

  it("matches when the backend tweaks casing or surrounding wording", () => {
    expect(
      isScheduledCheckoutConflictMessage(
        "A Scheduled Checkout already exists.",
      ),
    ).toBe(true);
    expect(
      isScheduledCheckoutConflictMessage(
        "request blocked: scheduled downgrade pending",
      ),
    ).toBe(true);
  });

  it.each([
    "Invalid promo code",
    "self-service downgrade not permitted",
    "internal server error",
    "",
  ])("does not match unrelated message: %s", (msg) => {
    expect(isScheduledCheckoutConflictMessage(msg)).toBe(false);
  });

  it("returns false for non-string inputs", () => {
    expect(isScheduledCheckoutConflictMessage(undefined)).toBe(false);
    expect(isScheduledCheckoutConflictMessage(null)).toBe(false);
    expect(isScheduledCheckoutConflictMessage(409)).toBe(false);
    expect(
      isScheduledCheckoutConflictMessage({
        message: "scheduled downgrade pending",
      }),
    ).toBe(false);
  });
});
