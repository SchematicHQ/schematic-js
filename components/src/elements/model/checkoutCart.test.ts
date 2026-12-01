import { cardPaymentMethod } from "../fixtures/builders";
import {
  autoTopup,
  catalog,
  catalogAddOn,
  catalogPlan,
  checkoutField,
  company,
  companyOn,
  creditBundle,
  customCreditAmount,
  monthly,
  oneTime,
  payInAdvanceEntitlement,
  subscription,
  yearly,
  type Currency,
} from "../fixtures/checkout";

import {
  cartReducer,
  catalogName,
  catalogPriceName,
  checkoutCurrencies,
  clampCustomCreditAmount,
  initialCart,
  type CheckoutCart,
} from "./checkoutCart";
import { checkoutSelections } from "./checkoutSelections";

const pro = catalogPlan({ current: true, name: "Pro" });
const team = catalogPlan({ name: "Team" });

describe("initialCart", () => {
  test("opens on the company's plan, period, add-ons and card", () => {
    const addOn = catalogAddOn({ current: true });
    const card = cardPaymentMethod({ isDefault: true });
    const cart = initialCart({
      catalog: catalog({ addOns: [addOn], plans: [pro, team] }),
      company: companyOn(pro, {
        subscription: subscription({ period: "year" }),
      }),
      paymentMethods: [card],
    });
    expect(cart).toMatchObject({
      addOnIds: [addOn.id],
      currency: "usd",
      paymentMethodId: card.externalId,
      period: "year",
      planId: pro.id,
      trial: true,
    });
  });

  test("leaves a plan the company could trial for it to choose", () => {
    const trialable = catalogPlan({
      companyCanTrial: true,
      current: true,
      isTrialable: true,
    });
    const cart = initialCart({ catalog: catalog({ plans: [trialable] }) });
    expect(cart.planId).toBeUndefined();
  });

  test("drops a picked plan with no price in a subscriber's currency", () => {
    const euro = catalogPlan({
      currencyPrices: [{ currency: "eur", monthlyPrice: monthly(2300, "eur") }],
      name: "Euro",
    });
    const cat = catalog({ plans: [euro, team] });
    const eurCompany = company({
      subscription: subscription({ currency: "eur" }),
    });
    const pick = (planId: string) =>
      initialCart({
        catalog: cat,
        company: eurCompany,
        config: { selection: { planId } },
      }).planId;
    expect(pick(team.id)).toBeUndefined();
    expect(pick(euro.id)).toBe(euro.id);
  });

  // BypassConfig.planId, period, addOnIds, payInAdvanceQuantities, promoCode,
  // startTrialIfAvailable and currency, one row each.
  test.each<
    [string, Parameters<typeof initialCart>[0]["config"], Partial<CheckoutCart>]
  >([
    ["planId", { selection: { planId: team.id } }, { planId: team.id }],
    [
      "planId null is no plan",
      { selection: { planId: null } },
      { planId: undefined },
    ],
    [
      "an unknown planId is no plan",
      { selection: { planId: "plan_x" } },
      { planId: undefined },
    ],
    ["period", { selection: { period: "quarter" } }, { period: "quarter" }],
    [
      "addOnIds",
      { selection: { addOnIds: ["addon_9"] } },
      { addOnIds: ["addon_9"] },
    ],
    [
      "quantities, clamped",
      { selection: { quantities: { feat_a: 3.7, feat_b: -2 } } },
      { quantities: { feat_a: 3, feat_b: 0 } },
    ],
    [
      "promoCode",
      { selection: { promoCode: "SAVE10" } },
      { promoCode: "SAVE10" },
    ],
    ["trial", { selection: { trial: false } }, { trial: false }],
    [
      "currency, any case",
      { selection: { currency: "EUR" } },
      { currency: "eur" },
    ],
    [
      "a currency not sold is ignored",
      { selection: { currency: "gbp" } },
      { currency: "usd" },
    ],
  ])("%s", (_name, config, expected) => {
    const euro = catalogPlan({
      currencyPrices: [{ currency: "eur", monthlyPrice: monthly(2300, "eur") }],
    });
    const cart = initialCart({
      catalog: catalog({ plans: [pro, team, euro] }),
      config,
    });
    expect(cart).toMatchObject(expected);
  });

  test("a subscription fixes the currency, whatever the selection says", () => {
    const cart = initialCart({
      catalog: catalog({
        plans: [
          catalogPlan({
            currencyPrices: [
              { currency: "eur", monthlyPrice: monthly(1, "eur") },
            ],
          }),
        ],
      }),
      // The wire does not promise lowercase.
      company: company({
        subscription: subscription({ currency: "EUR" as Currency }),
      }),
      config: { selection: { currency: "usd" } },
    });
    expect(cart.currency).toBe("eur");
  });

  test("seeds pay-in-advance quantities from what the company has now", () => {
    const cart = initialCart({
      catalog: catalog({ plans: [pro] }),
      featureUsage: [
        {
          featureId: "feat_seats",
          priceBehavior: "pay_in_advance",
          allocation: 4,
        },
        { featureId: "feat_calls", priceBehavior: "overage", allocation: 1000 },
      ] as never,
      config: { selection: { quantities: { feat_other: 2 } } },
    });
    expect(cart.quantities).toEqual({ feat_seats: 4, feat_other: 2 });
  });

  test("takes a bundle bought one at a time as one, and prefills saved field values", () => {
    const field = checkoutField({ value: "PO-1" });
    const base = catalog({ plans: [pro] });
    const cart = initialCart({
      catalog: {
        ...base,
        checkoutSettings: {
          ...base.checkoutSettings,
          bundlePurchaseBehavior: "individual",
          customFields: [field],
        },
      },
      config: { selection: { creditBundles: { bundle_1: 5, bundle_2: 0 } } },
    });
    expect(cart.bundles).toEqual({ bundle_1: 1 });
    expect(cart.customFields).toEqual({ [field.id]: "PO-1" });
  });

  test("clamps custom credit amounts into their range, and drops zeros and credits the catalog does not sell", () => {
    const low = customCreditAmount();
    const high = customCreditAmount();
    const none = customCreditAmount();
    const cart = initialCart({
      catalog: catalog({
        customCreditAmounts: [low, high, none],
        plans: [pro],
      }),
      config: {
        selection: {
          customCreditAmounts: {
            [low.creditId]: 40,
            [high.creditId]: 25000,
            [none.creditId]: 0,
            cred_unknown: 500,
          },
        },
      },
    });
    expect(cart.customCredits).toEqual({
      [low.creditId]: 100,
      [high.creditId]: 10000,
    });
  });
});

describe("clampCustomCreditAmount", () => {
  test.each([
    [-5, 0],
    [0, 0],
    [0.5, 0],
    [1, 100],
    [99, 100],
    [100, 100],
    [150.7, 150],
    [10000, 10000],
    [10001, 10000],
    [Number.NaN, 0],
  ])("%s → %s", (quantity, clamped) => {
    expect(clampCustomCreditAmount(quantity, 100, 10000)).toBe(clamped);
  });
});

describe("checkoutCurrencies", () => {
  test("offers what the plans are priced in, narrowed and ordered by the host", () => {
    const multi = catalog({
      plans: [
        catalogPlan({
          currencyPrices: [
            { currency: "eur", monthlyPrice: monthly(1, "eur") },
            { currency: "gbp", monthlyPrice: monthly(1, "gbp") },
          ],
        }),
      ],
    });
    expect(checkoutCurrencies(multi, undefined, undefined).options).toEqual([
      "usd",
      "eur",
      "gbp",
    ]);
    expect(
      checkoutCurrencies(multi, undefined, {
        currencies: ["GBP", "JPY", "usd"],
      }).options,
    ).toEqual(["gbp", "usd"]);
  });
});

describe("cartReducer", () => {
  const cart = initialCart({ catalog: catalog({ plans: [pro] }) });

  test("toggles add-ons, clamps quantities and drops a bundle counted to zero", () => {
    let next = cartReducer(cart, {
      type: "addOn",
      addOnId: "a",
      selected: true,
    });
    next = cartReducer(next, { type: "addOn", addOnId: "b", selected: true });
    next = cartReducer(next, { type: "addOn", addOnId: "a", selected: false });
    expect(next.addOnIds).toEqual(["b"]);

    next = cartReducer(next, {
      type: "quantity",
      featureId: "f",
      quantity: -1,
    });
    expect(next.quantities.f).toBe(0);

    next = cartReducer(next, { type: "bundle", bundleId: "x", quantity: 2 });
    next = cartReducer(next, { type: "bundle", bundleId: "x", quantity: 0 });
    expect(next.bundles).toEqual({});
  });

  test("counts a custom credit amount, and drops one counted to zero", () => {
    let next = cartReducer(cart, {
      type: "customCredit",
      creditId: "c",
      quantity: 500,
    });
    expect(next.customCredits).toEqual({ c: 500 });
    next = cartReducer(next, {
      type: "customCredit",
      creditId: "c",
      quantity: 0,
    });
    expect(next.customCredits).toEqual({});
  });

  test("merges a top-up choice and clears an empty promo code", () => {
    let next = cartReducer(cart, {
      type: "autoTopup",
      grantId: "g",
      choice: { enabled: true },
    });
    next = cartReducer(next, {
      type: "autoTopup",
      grantId: "g",
      choice: { amount: 300 },
    });
    expect(next.autoTopup.g).toEqual({ enabled: true, amount: 300 });
    expect(
      cartReducer(next, { type: "promoCode", promoCode: "" }).promoCode,
    ).toBeUndefined();
  });
});

describe("checkoutSelections", () => {
  test("prices the plan with its add-ons and pay-in-advance lines", () => {
    const seats = payInAdvanceEntitlement();
    const plan = catalogPlan({ entitlements: [seats] });
    const addOn = catalogAddOn();
    const cat = catalog({ addOns: [addOn], plans: [plan] });
    const cart: CheckoutCart = {
      ...initialCart({
        catalog: cat,
        config: { selection: { planId: plan.id } },
      }),
      addOnIds: [addOn.id],
      quantities: { [seats.featureId]: 4 },
      promoCode: "SAVE10",
    };
    expect(checkoutSelections(cart, cat)).toEqual({
      addOns: [{ addOnId: addOn.id, priceId: addOn.monthlyPrice?.id }],
      autoTopupOverrides: [],
      creditBundles: [],
      currency: "usd",
      customCreditAmounts: [],
      customFieldValues: [],
      optInAccepted: undefined,
      payInAdvance: [{ priceId: seats.meteredMonthlyPrice?.id, quantity: 4 }],
      paymentMethodId: undefined,
      planId: plan.id,
      priceId: plan.monthlyPrice?.id,
      promoCode: "SAVE10",
      skipTrial: true,
    });
  });

  test("sends nothing for a plan not priced in the period", () => {
    const monthlyOnly = catalogPlan({ yearlyPrice: undefined });
    const cat = catalog({ plans: [monthlyOnly] });
    const cart = {
      ...initialCart({
        catalog: cat,
        config: { selection: { planId: monthlyOnly.id } },
      }),
      period: "year" as const,
    };
    expect(checkoutSelections(cart, cat)).toBeUndefined();
  });

  test("drops add-ons during a trial, and the add-ons a plan cannot carry", () => {
    const trialable = catalogPlan({ companyCanTrial: true, isTrialable: true });
    const other = catalogPlan();
    const onlyWithOther = catalogAddOn({ compatiblePlanIds: [other.id] });
    const anyPlan = catalogAddOn();
    const cat = catalog({
      addOns: [onlyWithOther, anyPlan],
      plans: [trialable, other],
    });
    const cart: CheckoutCart = {
      ...initialCart({
        catalog: cat,
        config: { selection: { planId: trialable.id } },
      }),
      addOnIds: [onlyWithOther.id, anyPlan.id],
    };
    expect(checkoutSelections(cart, cat)).toMatchObject({
      addOns: [],
      skipTrial: false,
    });
    expect(checkoutSelections({ ...cart, trial: false }, cat)).toMatchObject({
      addOns: [{ addOnId: anyPlan.id }],
      skipTrial: true,
    });
  });

  test("buys bundles on their own with no plan, and never a bundle at zero", () => {
    const bundle = creditBundle();
    const unpriced = creditBundle({ price: yearly(1, "eur") });
    const cat = catalog({ creditBundles: [bundle, unpriced], plans: [pro] });
    const cart: CheckoutCart = {
      ...initialCart({ catalog: cat, config: { selection: { planId: null } } }),
      bundles: { [bundle.id]: 2, [unpriced.id]: 1 },
    };
    const selections = checkoutSelections(cart, cat);
    expect(selections).toMatchObject({
      creditBundles: [{ bundleId: bundle.id, quantity: 2 }],
    });
    expect(selections).not.toHaveProperty("planId");
    expect(checkoutSelections({ ...cart, bundles: {} }, cat)).toBeUndefined();
  });

  test("buys custom credit amounts on their own with no plan, and none unpriced in the currency", () => {
    const tokens = customCreditAmount();
    const euro = customCreditAmount({ unitPrice: oneTime(1, "eur") });
    const cat = catalog({ customCreditAmounts: [tokens, euro], plans: [pro] });
    const cart: CheckoutCart = {
      ...initialCart({ catalog: cat, config: { selection: { planId: null } } }),
      customCredits: { [tokens.creditId]: 500, [euro.creditId]: 500 },
    };
    const selections = checkoutSelections(cart, cat);
    expect(selections).toMatchObject({
      creditBundles: [],
      customCreditAmounts: [
        {
          catalogId: tokens.catalogId,
          creditId: tokens.creditId,
          quantity: 500,
        },
      ],
    });
    expect(selections).not.toHaveProperty("planId");
    expect(
      checkoutSelections({ ...cart, customCredits: {} }, cat),
    ).toBeUndefined();
  });

  test("overrides only the top-ups the company may choose", () => {
    const choosable = autoTopup();
    const automatic = autoTopup({ availability: "automatic" });
    const plan = catalogPlan({ autoTopups: [choosable, automatic] });
    const cat = catalog({ plans: [plan] });
    const cart: CheckoutCart = {
      ...initialCart({
        catalog: cat,
        config: { selection: { planId: plan.id } },
      }),
      autoTopup: {
        [choosable.planCreditGrantId]: { enabled: false },
        [automatic.planCreditGrantId]: { enabled: false },
      },
    };
    expect(checkoutSelections(cart, cat)?.autoTopupOverrides).toEqual([
      {
        autoTopupAmount: undefined,
        autoTopupEnabled: false,
        autoTopupThresholdCredits: undefined,
        planCreditGrantId: choosable.planCreditGrantId,
      },
    ]);
  });

  test("sends only custom fields with a value", () => {
    const cat = catalog({ plans: [pro] });
    const cart: CheckoutCart = {
      ...initialCart({
        catalog: cat,
        config: { selection: { planId: pro.id } },
      }),
      customFields: { cfc_1: "PO-1", cfc_2: "  " },
    };
    expect(checkoutSelections(cart, cat)?.customFieldValues).toEqual([
      { id: "cfc_1", value: "PO-1" },
    ]);
  });
});

describe("catalogName", () => {
  test("names a plan or add-on the catalog sells, and nothing else", () => {
    const addOn = catalogAddOn({ name: "Support" });
    const cat = catalog({ addOns: [addOn], plans: [pro, team] });
    expect(catalogName(cat, team.id)).toBe("Team");
    expect(catalogName(cat, addOn.id)).toBe("Support");
    expect(catalogName(cat, "plan_gone")).toBeUndefined();
    expect(catalogName(cat, null)).toBeUndefined();
    expect(catalogName(cat, undefined)).toBeUndefined();
  });
});

describe("catalogPriceName", () => {
  test("names the plan a price belongs to, or the feature a seat price does", () => {
    const seats = payInAdvanceEntitlement();
    const priced = catalogPlan({ entitlements: [seats], name: "Scale" });
    const addOn = catalogAddOn({ name: "Support" });
    const cat = catalog({ addOns: [addOn], plans: [priced, team] });
    expect(catalogPriceName(cat, priced.yearlyPrice?.id)).toBe("Scale");
    expect(catalogPriceName(cat, addOn.monthlyPrice?.id)).toBe("Support");
    expect(catalogPriceName(cat, seats.meteredMonthlyPrice?.id)).toBe("Seats");
    expect(catalogPriceName(cat, "price_gone")).toBeUndefined();
    expect(catalogPriceName(cat, null)).toBeUndefined();
  });
});
