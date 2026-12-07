import { fireEvent, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import {
  CatalogCustomCreditAmountResponseDataFromJSON,
  ComponentHydrateResponseDataFromJSON,
  PlanEntitlementResponseDataFromJSON,
  ResponseError,
} from "../../../api/checkoutexternal";
import {
  EmbedContext,
  initialContext,
  type EmbedContextProps,
} from "../../../context";
import hydrateResponse from "../../../test/mocks/handlers/response/hydrate.json";
import { render } from "../../../test/setup";
import type {
  CreditBundle,
  CustomCreditAmount,
  SelectedPlan,
  UsageBasedEntitlement,
} from "../../../types";

import { SubscriptionSidebar } from "./SubscriptionSidebar";

type Json = Record<string, unknown>;

const ONE_TIME_ADD_ON_ID = "plan_one_time";

/**
 * The fixture ships two recurring add-ons; the second becomes a one-time
 * charge so both flavors are selected at once.
 */
function buildAddOns(): SelectedPlan[] {
  const raw = structuredClone(hydrateResponse.data) as unknown as Json;
  const addOns = raw.active_add_ons as Json[];

  addOns[1] = {
    ...addOns[1],
    id: ONE_TIME_ADD_ON_ID,
    name: "Onboarding",
    charge_type: "one_time",
    monthly_price: null,
    quarterly_price: null,
    yearly_price: null,
    currency_prices: [],
    one_time_price: {
      currency: "usd",
      external_price_id: "price_onboarding",
      id: "bilpp_onboarding",
      interval: "one-time",
      price: 25000,
      price_decimal: "25000",
      provider_type: "stripe",
      scheme: "per_unit",
    },
  };

  return ComponentHydrateResponseDataFromJSON(raw).activeAddOns.map(
    (addOn) => ({ ...addOn, isSelected: true }),
  );
}

/**
 * A seat-style pay-in-advance entitlement on a graduated tiered price: the
 * first seat is included and every seat after it costs $250. Tiered prices
 * leave the parent `price` at 0 and carry the real amounts on `price_tier`,
 * which is what made the total drop the charge entirely.
 */
function buildTieredPayInAdvanceEntitlement(
  quantity: number,
): UsageBasedEntitlement {
  const entitlement = PlanEntitlementResponseDataFromJSON({
    id: "pltl_tiered_seats",
    environment_id: "env_66p5iXPxRJU",
    created_at: "2025-10-01T15:45:30.611471Z",
    updated_at: "2025-10-01T15:45:30.611471Z",
    currency_prices: [],
    feature_id: "feat_tiered_seats",
    feature: {
      id: "feat_tiered_seats",
      created_at: "2025-10-01T14:42:58.193974Z",
      updated_at: "2025-10-01T14:42:58.193974Z",
      environment_id: "env_66p5iXPxRJU",
      feature_type: "trait",
      name: "Advanced Analytics Seat",
      plural_name: "advanced analytics seats",
      singular_name: "advanced analytics seat",
    },
    plan_id: "plan_6Nne9wATKg2",
    price_behavior: "pay_in_advance",
    value_type: "numeric",
    value_numeric: 0,
    warning_tiers: [],
    metered_monthly_price: {
      id: "bilpp_tiered_seats",
      billing_scheme: "tiered",
      created_at: "2025-10-01T15:45:30.539441Z",
      currency: "usd",
      interval: "month",
      is_active: true,
      package_size: 1,
      price: 0,
      price_decimal: "0",
      price_external_id: "price_tiered_seats",
      price_id: "bilpp_tiered_seats",
      price_tier: [
        {
          flat_amount: null,
          per_unit_price: 0,
          per_unit_price_decimal: null,
          up_to: 1,
        },
        {
          flat_amount: null,
          per_unit_price: 25000,
          per_unit_price_decimal: "25000",
          up_to: null,
        },
      ],
      product_external_id: "prod_tiered_seats",
      product_id: "bilp_tiered_seats",
      product_name: "Advanced Analytics Seat",
      scheme: "tiered",
      usage_type: "licensed",
    },
  });

  return { ...entitlement, allocation: 0, usage: 0, quantity };
}

/**
 * A fixture plan as the plan being checked out. Basic ($5.00/mo) is the
 * company's current plan.
 */
function buildSelectedPlan(name = "Basic"): SelectedPlan {
  const plan = ComponentHydrateResponseDataFromJSON(
    structuredClone(hydrateResponse.data),
  ).activePlans.find((activePlan) => activePlan.name === name)!;

  return { ...plan, isSelected: true };
}

/** The fixture's credit bundle with `count` of it added to the checkout. */
function buildCreditBundles(count: number): CreditBundle[] {
  return ComponentHydrateResponseDataFromJSON(
    structuredClone(hydrateResponse.data),
  ).creditBundles.map((bundle) => ({ ...bundle, count }));
}

function buildCustomCreditAmount(quantity: number): CustomCreditAmount {
  return {
    ...CatalogCustomCreditAmountResponseDataFromJSON({
      catalog_id: "catalog_custom",
      credit_id: "bilcr_SEzUjtGmNaD",
      credit_name: "Normal Token",
      credit_plural_name: "normal tokens",
      credit_singular_name: "normal token",
      currency_prices: [],
      expiry_type: "duration",
      expiry_unit: "days",
      expiry_unit_count: 30,
      min_quantity: 100,
      max_quantity: 1000,
      unit_price: {
        currency: "usd",
        id: "price_custom",
        interval: "one-time",
        interval_count: 1,
        package_size: 1,
        price: 5,
        price_tiers: [],
        scheme: "per_unit",
      },
    }),
    quantity,
  };
}

function renderSidebar(
  addOns: SelectedPlan[],
  usageBasedEntitlements: UsageBasedEntitlement[] = [],
  selectedPlan?: SelectedPlan,
  {
    currency,
    hydrateData = structuredClone(hydrateResponse.data),
    planPeriod = "month",
    creditBundles,
    customCreditAmounts,
    isCreditOnlyPurchase,
    checkout,
    checkoutStage,
    error,
    setConfirmPaymentIntent = () => {},
    setError = () => {},
    setLayout = () => {},
  }: {
    currency?: string;
    hydrateData?: unknown;
    planPeriod?: string;
    creditBundles?: CreditBundle[];
    customCreditAmounts?: CustomCreditAmount[];
    isCreditOnlyPurchase?: boolean;
    checkout?: EmbedContextProps["checkout"];
    checkoutStage?: string;
    error?: string;
    setConfirmPaymentIntent?: (params: {
      clientSecret: string;
      callback: (confirmed: boolean, message?: string) => void;
    }) => void;
    setError?: (msg?: string) => void;
    setLayout?: EmbedContextProps["setLayout"];
  } = {},
) {
  return render(
    <EmbedContext.Provider
      value={{
        ...initialContext,
        data: ComponentHydrateResponseDataFromJSON(hydrateData),
        layout: "checkout",
        setLayout,
        setCheckoutState: () => {},
        clearCheckoutState: () => {},
        debug: () => {},
        ...(checkout && { checkout }),
      }}
    >
      <SubscriptionSidebar
        planPeriod={planPeriod}
        selectedPlan={selectedPlan}
        addOns={addOns}
        creditBundles={creditBundles}
        customCreditAmounts={customCreditAmounts}
        isCreditOnlyPurchase={isCreditOnlyPurchase}
        checkoutStage={checkoutStage}
        usageBasedEntitlements={usageBasedEntitlements}
        isLoading={false}
        isPaymentMethodRequired={false}
        error={error}
        setError={setError}
        setIsLoading={() => {}}
        setConfirmPaymentIntent={setConfirmPaymentIntent}
        currency={currency}
      />
    </EmbedContext.Provider>,
  );
}

beforeAll(() => {
  // jsdom does not implement this, and the sidebar observes its button.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
  );
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("`SubscriptionSidebar` custom credit amounts", () => {
  it("lists a custom amount under Credits with its one-time total", () => {
    renderSidebar([], [], buildSelectedPlan(), {
      customCreditAmounts: [buildCustomCreditAmount(250)],
    });

    expect(screen.getByText("Credits")).toBeInTheDocument();
    expect(screen.getByText("250 normal tokens")).toBeInTheDocument();
    expect(
      screen.getByText("expires 30 days after purchase"),
    ).toBeInTheDocument();
    expect(screen.getByText("$12.50")).toBeInTheDocument();
    expect(screen.getByText("one time")).toBeInTheDocument();
  });

  it("renders no Credits section for a custom amount that is not bought", () => {
    renderSidebar([], [], buildSelectedPlan(), {
      customCreditAmounts: [buildCustomCreditAmount(0)],
    });

    expect(screen.queryByText("Credits")).not.toBeInTheDocument();
  });

  it("checks out a credit-only custom amount without a plan", async () => {
    const checkout = vi.fn(async () => undefined);
    renderSidebar([], [], undefined, {
      customCreditAmounts: [buildCustomCreditAmount(250)],
      isCreditOnlyPurchase: true,
      checkout,
      checkoutStage: "checkout",
    });

    fireEvent.click(screen.getAllByText("Buy credits")[0]);

    await waitFor(() => {
      expect(checkout).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          newPlanId: "",
          newPriceId: "",
          creditBundles: [],
          customCreditAmounts: [
            {
              catalogId: "catalog_custom",
              creditId: "bilcr_SEzUjtGmNaD",
              quantity: 250,
            },
          ],
        }),
      );
    });
  });
});

describe("`SubscriptionSidebar` a charge that does not go through", () => {
  const unchanged = "Your plan has not changed. Try another payment method.";

  function refusal(status: number, body: unknown) {
    return new ResponseError(new Response(JSON.stringify(body), { status }));
  }

  function buy(
    checkout: () => Promise<unknown>,
    options: Parameters<typeof renderSidebar>[3] = {},
  ) {
    const setError = vi.fn();
    const setLayout = vi.fn();
    renderSidebar([], [], undefined, {
      customCreditAmounts: [buildCustomCreditAmount(250)],
      isCreditOnlyPurchase: true,
      checkout: checkout as EmbedContextProps["checkout"],
      checkoutStage: "checkout",
      setError,
      setLayout,
      ...options,
    });
    fireEvent.click(screen.getAllByText("Buy credits")[0]);
    return { setError, setLayout };
  }

  it("gives the provider's reason and says the plan has not changed", async () => {
    const { setError } = buy(async () => {
      throw refusal(402, {
        error: "Your card was declined.",
        problems: [{ code: "payment_declined" }],
      });
    });

    await waitFor(() =>
      expect(setError).toHaveBeenLastCalledWith(
        `Your card was declined. ${unchanged}`,
      ),
    );
  });

  it("gives the reason alone when the answer does not say the plan is unchanged", async () => {
    const { setError } = buy(async () => {
      throw refusal(402, { error: "Your card has insufficient funds." });
    });

    await waitFor(() =>
      expect(setError).toHaveBeenLastCalledWith(
        "Your card has insufficient funds.",
      ),
    );
  });

  it("keeps the general message for any other failure", async () => {
    const { setError } = buy(async () => {
      throw refusal(500, { error: "internal server error" });
    });

    await waitFor(() =>
      expect(setError).toHaveBeenLastCalledWith(
        "Error processing payment. Please try a different payment method.",
      ),
    );
  });

  it("gives the reason a payment was not confirmed", async () => {
    const setConfirmPaymentIntent = vi.fn();
    const { setError } = buy(
      async () => ({ data: { confirmPaymentIntentClientSecret: "pi_secret" } }),
      { setConfirmPaymentIntent },
    );

    await waitFor(() => expect(setConfirmPaymentIntent).toHaveBeenCalled());
    setConfirmPaymentIntent.mock.calls[0][0].callback(
      false,
      "We are unable to authenticate your payment method.",
    );

    expect(setError).toHaveBeenLastCalledWith(
      `We are unable to authenticate your payment method. ${unchanged}`,
    );
  });

  it("stays open to say a change landed unpaid, with the invoice to pay", async () => {
    const { setError, setLayout } = buy(
      async () => ({
        data: {
          paymentFailure: {
            invoiceUrl: "https://invoice.stripe.com/i/unpaid",
            message: "Your card was declined.",
          },
        },
      }),
      { error: "shown" },
    );

    await waitFor(() =>
      expect(setError).toHaveBeenLastCalledWith(
        "Your plan has changed, but the payment failed: Your card was declined.",
      ),
    );
    expect(setLayout).not.toHaveBeenCalledWith("portal");
    expect(screen.getByText("Pay invoice")).toHaveAttribute(
      "href",
      "https://invoice.stripe.com/i/unpaid",
    );
  });
});

describe("`SubscriptionSidebar` one-time add-ons", () => {
  it("lists a selected one-time add-on under its own heading", () => {
    renderSidebar(buildAddOns());

    const heading = screen.getByText("One-time charges");
    expect(heading).toBeInTheDocument();

    expect(screen.getByText("Onboarding")).toBeInTheDocument();
    expect(screen.getByText("$250.00")).toBeInTheDocument();
  });

  it("keeps recurring add-ons in the add-ons section", () => {
    renderSidebar(buildAddOns());

    expect(screen.getByText("Add-ons")).toBeInTheDocument();
    expect(screen.getByText("Simple Add-on")).toBeInTheDocument();
  });

  it("renders no one-time section when no one-time add-on is selected", () => {
    const addOns = buildAddOns().map((addOn) =>
      addOn.id === ONE_TIME_ADD_ON_ID ? { ...addOn, isSelected: false } : addOn,
    );

    renderSidebar(addOns);

    expect(screen.queryByText("One-time charges")).not.toBeInTheDocument();
  });
});

describe("`SubscriptionSidebar` tiered pay-in-advance entitlements", () => {
  // The selected plan is $5.00/mo, so the total is that plus whatever the
  // tiered seats contribute: 1 seat included + 3 × $250.00.
  it("adds the tiered cost of the chosen quantity to the total", () => {
    renderSidebar(
      [],
      [buildTieredPayInAdvanceEntitlement(4)],
      buildSelectedPlan(),
    );

    expect(
      screen.getByText(/You will be billed \$755\.00/),
    ).toBeInTheDocument();
  });

  it("prices the tiered entitlement's own line rather than leaving it blank", () => {
    renderSidebar(
      [],
      [buildTieredPayInAdvanceEntitlement(4)],
      buildSelectedPlan(),
    );

    expect(screen.getByText("4 advanced analytics seats")).toBeInTheDocument();
    expect(screen.getByText("$750.00")).toBeInTheDocument();
    expect(screen.getByText("Tier-based")).toBeInTheDocument();
  });

  it("leaves the total alone when no quantity is selected", () => {
    renderSidebar(
      [],
      [buildTieredPayInAdvanceEntitlement(0)],
      buildSelectedPlan(),
    );

    expect(screen.getByText(/You will be billed \$5\.00/)).toBeInTheDocument();
  });
});

describe("`SubscriptionSidebar` total currency", () => {
  function hydrateWithCompany(company: Json) {
    const raw = structuredClone(hydrateResponse.data) as unknown as Json;
    raw.company = { ...(raw.company as Json), ...company };
    return raw;
  }

  it("formats the total in the checkout currency when no plan is selected", () => {
    renderSidebar([], [], undefined, {
      currency: "EUR",
      hydrateData: hydrateWithCompany({ plan: null }),
    });

    expect(screen.getByText(/You will be billed €0\.00/)).toBeInTheDocument();
  });

  it("formats the current plan's total in its subscription currency", () => {
    const raw = hydrateWithCompany({});
    const company = raw.company as Json;
    company.billing_subscription = {
      ...(company.billing_subscription as Json),
      currency: "eur",
    };

    renderSidebar([], [], undefined, { currency: "EUR", hydrateData: raw });

    expect(screen.getByText(/You will be billed €5\.00/)).toBeInTheDocument();
  });
});

describe("`SubscriptionSidebar` checkout button label", () => {
  // The button only renders on a checkout stage.
  const checkoutStage = "checkout";

  // The sidebar renders the button inline and again as a sticky footer.
  const expectLabel = (label: string, otherLabel: string) => {
    expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.queryByText(otherLabel)).not.toBeInTheDocument();
  };

  const withOnlyOneTimeSelected = () =>
    buildAddOns().map((addOn) => ({
      ...addOn,
      isSelected: addOn.id === ONE_TIME_ADD_ON_ID,
    }));

  it("says 'Pay and close' when only a one-time add-on is bought on the current plan", () => {
    renderSidebar(withOnlyOneTimeSelected(), [], buildSelectedPlan(), {
      checkoutStage,
    });

    expectLabel("Pay and close", "Subscribe and close");
  });

  it("says 'Pay and close' when only credit bundles are bought on the current plan", () => {
    renderSidebar([], [], buildSelectedPlan(), {
      creditBundles: buildCreditBundles(1),
      checkoutStage,
    });

    expectLabel("Pay and close", "Subscribe and close");
  });

  it("says 'Pay and close' when only a custom credit amount is bought on the current plan", () => {
    renderSidebar([], [], buildSelectedPlan(), {
      customCreditAmounts: [buildCustomCreditAmount(250)],
      checkoutStage,
    });

    expectLabel("Pay and close", "Subscribe and close");
  });

  it("says 'Subscribe and close' when a recurring add-on is also added", () => {
    renderSidebar(buildAddOns(), [], buildSelectedPlan(), { checkoutStage });

    expectLabel("Subscribe and close", "Pay and close");
  });

  it("says 'Subscribe and close' when the plan changes", () => {
    renderSidebar(
      withOnlyOneTimeSelected(),
      [],
      buildSelectedPlan("Standard"),
      {
        checkoutStage,
      },
    );

    expectLabel("Subscribe and close", "Pay and close");
  });

  it("says 'Subscribe and close' when the billing period changes", () => {
    renderSidebar(withOnlyOneTimeSelected(), [], buildSelectedPlan(), {
      planPeriod: "year",
      checkoutStage,
    });

    expectLabel("Subscribe and close", "Pay and close");
  });

  it("says 'Subscribe and close' when nothing one-time is bought", () => {
    renderSidebar([], [], buildSelectedPlan(), { checkoutStage });

    expectLabel("Subscribe and close", "Pay and close");
  });
});

describe("`SubscriptionSidebar` during a trial of the current plan", () => {
  const checkoutStage = "checkout";

  function trialingHydrateData(status = "trialing") {
    const raw = structuredClone(hydrateResponse.data) as unknown as Json;
    const company = raw.company as Json;
    company.billing_subscription = {
      ...(company.billing_subscription as Json),
      status,
    };
    return raw;
  }

  // The sidebar renders the button inline and again as a sticky footer.
  const checkoutButtons = () =>
    screen
      .getAllByText("Subscribe and close")
      .map((label) => label.closest("button"));

  it("disables checkout when nothing changes", () => {
    renderSidebar([], [], buildSelectedPlan(), {
      hydrateData: trialingHydrateData(),
      checkoutStage,
    });

    for (const button of checkoutButtons()) {
      expect(button).toBeDisabled();
    }
  });

  it("enables checkout when a recurring add-on is added", () => {
    renderSidebar(buildAddOns(), [], buildSelectedPlan(), {
      hydrateData: trialingHydrateData(),
      checkoutStage,
    });

    for (const button of checkoutButtons()) {
      expect(button).toBeEnabled();
    }
  });

  it("enables checkout when a custom credit amount is added", () => {
    renderSidebar([], [], buildSelectedPlan(), {
      hydrateData: trialingHydrateData(),
      customCreditAmounts: [buildCustomCreditAmount(250)],
      checkoutStage,
    });

    for (const label of screen.getAllByText("Pay and close")) {
      expect(label.closest("button")).toBeEnabled();
    }
  });

  it("enables checkout when the billing period changes", () => {
    renderSidebar([], [], buildSelectedPlan(), {
      hydrateData: trialingHydrateData(),
      planPeriod: "year",
      checkoutStage,
    });

    for (const button of checkoutButtons()) {
      expect(button).toBeEnabled();
    }
  });

  it("enables checkout for another plan", () => {
    renderSidebar([], [], buildSelectedPlan("Standard"), {
      hydrateData: trialingHydrateData(),
      checkoutStage,
    });

    for (const button of checkoutButtons()) {
      expect(button).toBeEnabled();
    }
  });

  it("leaves an unchanged paid subscription alone", () => {
    renderSidebar([], [], buildSelectedPlan(), {
      hydrateData: trialingHydrateData("active"),
      checkoutStage,
    });

    for (const button of checkoutButtons()) {
      expect(button).toBeEnabled();
    }
  });
});

describe("`SubscriptionSidebar` per-license credits", () => {
  const LICENSE_ID = "license-seat";

  /** The tiered seat entitlement as the license a per-license grant scales by. */
  function buildSeatEntitlement(quantity: number): UsageBasedEntitlement {
    const entitlement = buildTieredPayInAdvanceEntitlement(quantity);

    return {
      ...entitlement,
      feature: { ...entitlement.feature!, licenseId: LICENSE_ID },
    };
  }

  /** Basic granting 100 credits per seat, with the catalog's say on showing it. */
  function buildPlanWithSeatCredits(visible?: boolean): SelectedPlan {
    return {
      ...buildSelectedPlan(),
      includedCreditGrants: [
        {
          id: "grant-seat",
          creditId: "credit-seat",
          creditName: "Credits",
          creditAmount: 100,
          licenseId: LICENSE_ID,
          scaling: "per_license",
          resetCadence: "monthly",
        },
      ],
      ...(typeof visible === "boolean" && {
        creditVisibility: [{ creditId: "credit-seat", visible }],
      }),
    } as unknown as SelectedPlan;
  }

  it("says how many credits the chosen seats include", () => {
    renderSidebar([], [buildSeatEntitlement(3)], buildPlanWithSeatCredits());

    expect(screen.getByText("Includes 300 Credits/mo")).toBeInTheDocument();
  });

  it("leaves out a credit the catalog hides", () => {
    renderSidebar(
      [],
      [buildSeatEntitlement(3)],
      buildPlanWithSeatCredits(false),
    );

    expect(screen.queryByText(/^Includes 300/)).not.toBeInTheDocument();
  });
});

describe("`SubscriptionSidebar` add-ons without a monthly price", () => {
  const YEARLY_ADD_ON_ID = "plan_aDevbC1pNVr";

  /** The fixture's Simple Add-on, priced yearly only ($50.00/yr). */
  function buildYearlyOnlyAddOn(): SelectedPlan {
    const raw = structuredClone(hydrateResponse.data) as unknown as Json;
    const addOn = (raw.active_add_ons as Json[]).find(
      ({ id }) => id === YEARLY_ADD_ON_ID,
    )!;
    addOn.monthly_price = null;

    const parsed = ComponentHydrateResponseDataFromJSON(raw).activeAddOns.find(
      ({ id }) => id === YEARLY_ADD_ON_ID,
    )!;
    return { ...parsed, isSelected: true };
  }

  const isStruckThrough = (element: HTMLElement) => {
    for (
      let node: HTMLElement | null = element;
      node;
      node = node.parentElement
    ) {
      if (getComputedStyle(node).textDecoration.includes("line-through")) {
        return true;
      }
    }
    return false;
  };

  it("lists a yearly-only add-on being bought at its yearly price", () => {
    renderSidebar([buildYearlyOnlyAddOn()], [], buildSelectedPlan(), {
      planPeriod: "year",
    });

    expect(screen.getByText("Add-ons")).toBeInTheDocument();
    expect(isStruckThrough(screen.getByText("Simple Add-on"))).toBe(false);
    expect(screen.getByText("$50.00")).toBeInTheDocument();
  });

  it("keeps a current yearly-only add-on as current rather than removed", () => {
    const raw = structuredClone(hydrateResponse.data) as unknown as Json;
    const company = raw.company as Json;
    company.add_ons = [
      {
        ...(company.plan as Json),
        id: YEARLY_ADD_ON_ID,
        name: "Simple Add-on",
        plan_period: "year",
        plan_price: 5000,
      },
    ];

    renderSidebar([buildYearlyOnlyAddOn()], [], buildSelectedPlan(), {
      planPeriod: "year",
      hydrateData: raw,
    });

    const names = screen.getAllByText("Simple Add-on");
    expect(names).toHaveLength(1);
    expect(isStruckThrough(names[0])).toBe(false);
  });
});

describe("`SubscriptionSidebar` usage-based costs in the billing sentence", () => {
  const meteredEntitlement = (): UsageBasedEntitlement => ({
    ...buildTieredPayInAdvanceEntitlement(0),
    priceBehavior: "pay_as_you_go",
  });

  it("leaves the usage clause out when the only priced entitlement is paid in advance", () => {
    renderSidebar(
      [],
      [buildTieredPayInAdvanceEntitlement(4)],
      buildSelectedPlan(),
    );

    expect(screen.getByText(/You will be billed/)).not.toHaveTextContent(
      "plus usage based costs",
    );
  });

  it("adds the usage clause for a metered entitlement", () => {
    renderSidebar([], [meteredEntitlement()], buildSelectedPlan());

    expect(screen.getByText(/You will be billed/)).toHaveTextContent(
      "plus usage based costs",
    );
  });
});
