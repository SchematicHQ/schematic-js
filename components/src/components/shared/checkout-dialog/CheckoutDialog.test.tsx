import { act, fireEvent, screen, waitFor } from "@testing-library/react";

import {
  CatalogCustomCreditAmountResponseDataFromJSON,
  CheckoutBundlePurchaseBehavior,
  ComponentHydrateResponseDataFromJSON,
  type PreviewCheckoutResponse,
} from "../../../api/checkoutexternal";
import { FETCH_DEBOUNCE_TIMEOUT } from "../../../const";
import {
  EmbedContext,
  initialContext,
  type CheckoutState,
} from "../../../context";
import hydrateResponse from "../../../test/mocks/handlers/response/hydrate.json";
import { render } from "../../../test/setup";
import type { HydrateDataWithCompanyContext } from "../../../types";

import { CheckoutDialog } from "./CheckoutDialog";

type Json = Record<string, unknown>;

const FREE_PLAN_ID = "plan_free";
const LEGACY_PLAN_ID = "plan_legacy";

/**
 * A company with no billing subscription on a free (price-less) plan: the
 * credit-only purchase flow, where the bundles are the entire order.
 */
function buildCreditOnlyData(
  behavior: CheckoutBundlePurchaseBehavior,
): HydrateDataWithCompanyContext {
  const raw = structuredClone(hydrateResponse.data) as unknown as Json;

  const freePlan: Json = {
    ...(raw.active_plans as Json[])[0],
    id: FREE_PLAN_ID,
    name: "Free",
    current: true,
    is_free: true,
    monthly_price: null,
    yearly_price: null,
    currency_prices: [],
    included_credit_grants: [],
  };
  raw.active_plans = [freePlan];

  const company = raw.company as Json;
  company.billing_subscription = null;
  company.plan = {
    ...(company.plan as Json),
    id: FREE_PLAN_ID,
    name: "Free",
    plan_price: 0,
  };
  raw.subscription = null;

  raw.checkout_settings = {
    ...(raw.checkout_settings as Json),
    bundle_purchase_behavior: behavior,
  };

  return ComponentHydrateResponseDataFromJSON(raw);
}

/**
 * A company with an active subscription on a plan that is no longer live: the
 * plan is gone from `active_plans`, so the dialog can select no plan, and the
 * bundles are again the entire order.
 */
function buildLegacyPlanData(
  behavior: CheckoutBundlePurchaseBehavior,
): HydrateDataWithCompanyContext {
  const raw = structuredClone(hydrateResponse.data) as unknown as Json;

  raw.active_plans = (raw.active_plans as Json[]).map((plan) => ({
    ...plan,
    current: false,
  }));

  const company = raw.company as Json;
  company.plan = {
    ...(company.plan as Json),
    id: LEGACY_PLAN_ID,
    name: "Legacy Pro",
  };

  raw.checkout_settings = {
    ...(raw.checkout_settings as Json),
    bundle_purchase_behavior: behavior,
  };

  return ComponentHydrateResponseDataFromJSON(raw);
}

/**
 * A company with no subscription and no plan, shopping a catalog priced only
 * yearly: nothing points the dialog at a period, and no plan offers monthly.
 */
function buildYearlyOnlyData(): HydrateDataWithCompanyContext {
  const raw = structuredClone(hydrateResponse.data) as unknown as Json;

  raw.active_plans = (raw.active_plans as Json[]).map((plan) => ({
    ...plan,
    current: false,
    monthly_price: null,
  }));

  const company = raw.company as Json;
  company.billing_subscription = null;
  company.plan = null;
  raw.subscription = null;

  return ComponentHydrateResponseDataFromJSON(raw);
}

/** $10.00 due now, matching the single bundle in the hydrate fixture. */
function buildPreviewResponse(): PreviewCheckoutResponse {
  const now = new Date("2026-01-01T00:00:00Z");

  return {
    data: {
      amountOff: 0,
      dueNow: 1000,
      finance: {
        amountOff: 0,
        currency: "usd",
        customerBalanceApplied: 0,
        customerBalanceRemaining: 0,
        discountAmount: 0,
        discounts: [],
        dueNow: 1000,
        newCharges: 1000,
        percentOff: 0,
        periodEnd: now,
        periodStart: now,
        promoCodeApplied: false,
        proration: 0,
        taxRequireBillingDetails: false,
        totalPerBillingPeriod: 0,
        upcomingInvoiceLineItems: [],
      },
      isScheduledDowngrade: false,
      newCharges: 1000,
      optInRequired: false,
      paymentMethodRequired: true,
      percentOff: 0,
      periodStart: now,
      problems: [],
      promoCodeApplied: false,
      proration: 0,
      unbilledUsageFeatureIds: [],
      usageViolations: [],
    },
    params: {},
  };
}

function renderCheckoutDialog({
  behavior = CheckoutBundlePurchaseBehavior.Individual,
  data,
  checkoutState = { credits: true },
  previewCheckout,
}: {
  behavior?: CheckoutBundlePurchaseBehavior;
  data?: HydrateDataWithCompanyContext;
  checkoutState?: CheckoutState;
  previewCheckout: () => Promise<PreviewCheckoutResponse | undefined>;
}) {
  return render(
    <EmbedContext.Provider
      value={{
        ...initialContext,
        data: data ?? buildCreditOnlyData(behavior),
        layout: "checkout",
        checkoutState,
        previewCheckout,
        setLayout: () => {},
        setCheckoutState: () => {},
        clearCheckoutState: () => {},
        debug: () => {},
      }}
    >
      <CheckoutDialog />
    </EmbedContext.Provider>,
  );
}

const dueToday = () => screen.queryByText("Due today:");

/** Fires the debounced preview and lets its state updates settle. */
async function flushDebounce() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(FETCH_DEBOUNCE_TIMEOUT);
  });
}

// jsdom implements neither of these, and the dialog reaches for both on mount.
beforeAll(() => {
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

  HTMLDialogElement.prototype.show = function show(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.showModal = function showModal(
    this: HTMLDialogElement,
  ) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
  };
  Element.prototype.scrollTo = function scrollTo() {};
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("`CheckoutDialog` credit-only purchases", () => {
  it("buys credits for a company whose plan is no longer live", async () => {
    const previewCheckout = vi.fn(async () => buildPreviewResponse());
    renderCheckoutDialog({
      data: buildLegacyPlanData(CheckoutBundlePurchaseBehavior.Individual),
      previewCheckout,
    });

    fireEvent.click(await screen.findByText("Choose bundle"));

    await waitFor(() => {
      expect(dueToday()).toBeInTheDocument();
    });

    // Having a subscription is not a reason to withhold the credit-only path:
    // no plan is sent, so the backend charges for the bundles standalone and
    // leaves the subscription alone.
    expect(previewCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        newPlanId: "",
        newPriceId: "",
        addOnIds: [],
        creditBundles: [{ bundleId: "bilcrb_d4T2hNmJLyB", quantity: 1 }],
      }),
    );

    expect(screen.getByText("Buy credits").closest("button")).toBeEnabled();
  });

  it("clears the running total when the last chosen bundle is deselected", async () => {
    const previewCheckout = vi.fn(async () => buildPreviewResponse());
    renderCheckoutDialog({ previewCheckout });

    fireEvent.click(await screen.findByText("Choose bundle"));

    await waitFor(() => {
      expect(dueToday()).toBeInTheDocument();
    });

    fireEvent.click(await screen.findByText("Bundle selected"));

    // Nothing is being bought anymore, so the preview from the previous
    // selection must not linger in the sidebar.
    await waitFor(() => {
      expect(dueToday()).not.toBeInTheDocument();
    });
    // The empty order needs no plan and no price, so it is never previewed.
    expect(previewCheckout).toHaveBeenCalledTimes(1);
  });

  it("clears the running total when the bundle quantity is set back to zero", async () => {
    const previewCheckout = vi.fn(async () => buildPreviewResponse());
    renderCheckoutDialog({
      behavior: CheckoutBundlePurchaseBehavior.Quantity,
      previewCheckout,
    });

    const input = await screen.findByRole("spinbutton");
    fireEvent.change(input, { target: { value: "1" } });

    await waitFor(() => {
      expect(dueToday()).toBeInTheDocument();
    });

    fireEvent.change(input, { target: { value: "0" } });

    await waitFor(() => {
      expect(dueToday()).not.toBeInTheDocument();
    });
  });

  it("ignores a preview that lands after the quantity was zeroed out", async () => {
    // The preview is debounced, so drive the clock explicitly: every step below
    // depends on knowing exactly which requests have been issued.
    vi.useFakeTimers();

    let resolvePreview:
      ((response: PreviewCheckoutResponse) => void) | undefined;
    const previewCheckout = vi.fn(
      () =>
        new Promise<PreviewCheckoutResponse>((resolve) => {
          resolvePreview = resolve;
        }),
    );

    renderCheckoutDialog({
      behavior: CheckoutBundlePurchaseBehavior.Quantity,
      previewCheckout,
    });

    const input = screen.getByRole("spinbutton");
    fireEvent.change(input, { target: { value: "1" } });
    await flushDebounce();

    expect(previewCheckout).toHaveBeenCalledTimes(1);

    // Zero out while that preview is still in flight; the quantity input stays
    // enabled during a preview, so this is reachable.
    fireEvent.change(input, { target: { value: "0" } });
    await flushDebounce();

    // The empty order is not previewed, so the in-flight request is the only
    // one left that can resolve.
    expect(previewCheckout).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolvePreview?.(buildPreviewResponse());
    });

    // The superseded response must not repopulate the cleared sidebar.
    expect(dueToday()).not.toBeInTheDocument();
  });
});

describe("`CheckoutDialog` custom credit amounts", () => {
  const CATALOG_ID = "catalog_custom";
  const CREDIT_ID = "bilcr_custom";

  const rule = CatalogCustomCreditAmountResponseDataFromJSON({
    catalog_id: CATALOG_ID,
    credit_id: CREDIT_ID,
    credit_name: "Custom Token",
    credit_plural_name: "custom tokens",
    credit_singular_name: "custom token",
    currency_prices: [],
    expiry_type: "no_expiry",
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
  });

  function withRule(
    data: HydrateDataWithCompanyContext,
    creditBundles = data.creditBundles,
  ): HydrateDataWithCompanyContext {
    return { ...data, creditBundles, customCreditAmounts: [rule] };
  }

  const customInput = () =>
    screen.findByRole("spinbutton", { name: "custom tokens" });

  const lastRequest = (previewCheckout: ReturnType<typeof vi.fn>) =>
    previewCheckout.mock.lastCall?.[0] as {
      newPlanId: string;
      customCreditAmounts: unknown[];
    };

  it("buys a custom amount alone for a company with no paid plan", async () => {
    const previewCheckout = vi.fn(async () => buildPreviewResponse());
    renderCheckoutDialog({
      data: withRule(
        buildCreditOnlyData(CheckoutBundlePurchaseBehavior.Individual),
      ),
      previewCheckout,
    });

    fireEvent.change(await customInput(), { target: { value: "250" } });

    await waitFor(() => {
      expect(dueToday()).toBeInTheDocument();
    });

    expect(previewCheckout).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        newPlanId: "",
        newPriceId: "",
        addOnIds: [],
        creditBundles: [],
        customCreditAmounts: [
          { catalogId: CATALOG_ID, creditId: CREDIT_ID, quantity: 250 },
        ],
      }),
    );
  });

  it("never previews an out-of-range draft", async () => {
    vi.useFakeTimers();
    const previewCheckout = vi.fn(async () => buildPreviewResponse());
    renderCheckoutDialog({
      data: withRule(
        buildCreditOnlyData(CheckoutBundlePurchaseBehavior.Individual),
      ),
      previewCheckout,
    });

    const input = screen.getByRole("spinbutton", { name: "custom tokens" });
    fireEvent.change(input, { target: { value: "5" } });
    await flushDebounce();

    expect(previewCheckout).not.toHaveBeenCalled();

    fireEvent.blur(input);
    await flushDebounce();

    expect(lastRequest(previewCheckout).customCreditAmounts).toEqual([
      { catalogId: CATALOG_ID, creditId: CREDIT_ID, quantity: 100 },
    ]);
  });

  it("clears the running total when the custom amount is set back to zero", async () => {
    const previewCheckout = vi.fn(async () => buildPreviewResponse());
    renderCheckoutDialog({
      data: withRule(
        buildCreditOnlyData(CheckoutBundlePurchaseBehavior.Individual),
      ),
      previewCheckout,
    });

    const input = await customInput();
    fireEvent.change(input, { target: { value: "250" } });

    await waitFor(() => {
      expect(dueToday()).toBeInTheDocument();
    });

    fireEvent.change(input, { target: { value: "0" } });

    await waitFor(() => {
      expect(dueToday()).not.toBeInTheDocument();
    });
    expect(previewCheckout).toHaveBeenCalledTimes(1);
  });

  it("ignores a preview that lands after the custom amount was zeroed out", async () => {
    vi.useFakeTimers();

    let resolvePreview:
      ((response: PreviewCheckoutResponse) => void) | undefined;
    const previewCheckout = vi.fn(
      () =>
        new Promise<PreviewCheckoutResponse>((resolve) => {
          resolvePreview = resolve;
        }),
    );

    renderCheckoutDialog({
      data: withRule(
        buildCreditOnlyData(CheckoutBundlePurchaseBehavior.Individual),
      ),
      previewCheckout,
    });

    const input = screen.getByRole("spinbutton", { name: "custom tokens" });
    fireEvent.change(input, { target: { value: "250" } });
    await flushDebounce();

    expect(previewCheckout).toHaveBeenCalledTimes(1);

    fireEvent.change(input, { target: { value: "0" } });
    await flushDebounce();

    expect(previewCheckout).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolvePreview?.(buildPreviewResponse());
    });

    expect(dueToday()).not.toBeInTheDocument();
  });

  it("offers the credits stage when the catalog sells only custom amounts", async () => {
    renderCheckoutDialog({
      data: withRule(
        buildCreditOnlyData(CheckoutBundlePurchaseBehavior.Individual),
        [],
      ),
      previewCheckout: vi.fn(async () => buildPreviewResponse()),
    });

    expect(await customInput()).toBeInTheDocument();
    expect(screen.getByText("Select credits")).toBeInTheDocument();
    expect(
      screen.getByText("Optionally add credits to your subscription"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Choose bundle")).not.toBeInTheDocument();
  });

  it("keeps the custom amount when another plan is chosen", async () => {
    const raw = structuredClone(hydrateResponse.data) as unknown as Json;
    raw.checkout_settings = {
      ...(raw.checkout_settings as Json),
      bundle_purchase_behavior: CheckoutBundlePurchaseBehavior.Individual,
    };
    const data = withRule(ComponentHydrateResponseDataFromJSON(raw));
    const currentPlanId = data.company!.plan!.id;

    const previewCheckout = vi.fn(async () => buildPreviewResponse());
    renderCheckoutDialog({ data, previewCheckout });

    fireEvent.change(await customInput(), { target: { value: "250" } });
    await waitFor(() => {
      expect(lastRequest(previewCheckout).customCreditAmounts).toHaveLength(1);
    });

    fireEvent.click(screen.getByText("1. Plan"));
    fireEvent.click((await screen.findAllByText("Choose plan"))[0]);

    await waitFor(() => {
      expect(lastRequest(previewCheckout).newPlanId).not.toBe(currentPlanId);
    });
    expect(lastRequest(previewCheckout).customCreditAmounts).toEqual([
      { catalogId: CATALOG_ID, creditId: CREDIT_ID, quantity: 250 },
    ]);
  });
});

describe("`CheckoutDialog` default billing period", () => {
  it("opens on a period the plans are priced in when nothing picks one", async () => {
    renderCheckoutDialog({
      data: buildYearlyOnlyData(),
      checkoutState: {},
      previewCheckout: vi.fn(async () => buildPreviewResponse()),
    });

    // Defaulting to monthly would filter out every plan, leaving the dialog on
    // a Plan stage that was never built.
    expect(await screen.findByText("Select plan")).toBeInTheDocument();
    expect(screen.getAllByText("Standard").length).toBeGreaterThan(0);
  });
});

describe("`CheckoutDialog` plan currency", () => {
  const BASIC_PLAN_ID = "plan_6Nne9wATKg2";
  const STANDARD_PLAN_ID = "plan_8HMdwCRkuc8";

  function buildSubscriberData(
    edit: (raw: Json) => void,
  ): HydrateDataWithCompanyContext {
    const raw = structuredClone(hydrateResponse.data) as unknown as Json;
    raw.checkout_settings = {
      ...(raw.checkout_settings as Json),
      bundle_purchase_behavior: CheckoutBundlePurchaseBehavior.Individual,
    };
    edit(raw);
    return ComponentHydrateResponseDataFromJSON(raw);
  }

  function addEuroPrice(raw: Json, planId: string, keepUsd: boolean) {
    raw.active_plans = (raw.active_plans as Json[]).map((plan) => {
      if (plan.id !== planId) {
        return plan;
      }
      const monthly = plan.monthly_price as Json;
      const euro = {
        currency: "eur",
        monthly_price: { ...monthly, id: "bilpp_eur", currency: "eur" },
      };
      return {
        ...plan,
        currency_prices: keepUsd
          ? [{ currency: "usd", monthly_price: monthly }, euro]
          : [euro],
      };
    });
  }

  it("offers a EUR subscriber only the plans priced in EUR", async () => {
    const data = buildSubscriberData((raw) => {
      (raw.subscription as Json).currency = "eur";
      addEuroPrice(raw, BASIC_PLAN_ID, false);
    });
    const previewCheckout = vi.fn(async () => buildPreviewResponse());
    renderCheckoutDialog({ data, checkoutState: {}, previewCheckout });

    expect(await screen.findByText("Select plan")).toBeInTheDocument();
    await waitFor(() => expect(previewCheckout).toHaveBeenCalled());
    expect(screen.getAllByText("Basic").length).toBeGreaterThan(0);
    expect(screen.queryByText("Standard")).not.toBeInTheDocument();
    expect(previewCheckout).not.toHaveBeenCalledWith(
      expect.objectContaining({ newPlanId: STANDARD_PLAN_ID }),
    );
  });

  it("still flags a host-picked plan with no price in the host-picked currency", async () => {
    const data = buildSubscriberData((raw) => {
      raw.subscription = null;
      addEuroPrice(raw, BASIC_PLAN_ID, true);
    });
    renderCheckoutDialog({
      data,
      checkoutState: {
        planId: STANDARD_PLAN_ID,
        bypassPlanSelection: true,
        selectedCurrency: "EUR",
      },
      previewCheckout: vi.fn(async () => buildPreviewResponse()),
    });

    expect(
      await screen.findByTestId("sch-currency-period-mismatch-notice"),
    ).toBeInTheDocument();
  });

  it("flags a host-picked plan with no price in a subscriber's currency", async () => {
    const data = buildSubscriberData((raw) => {
      (raw.subscription as Json).currency = "eur";
      addEuroPrice(raw, BASIC_PLAN_ID, false);
    });
    renderCheckoutDialog({
      data,
      checkoutState: { planId: STANDARD_PLAN_ID, bypassPlanSelection: true },
      previewCheckout: vi.fn(async () => buildPreviewResponse()),
    });

    expect(
      await screen.findByTestId("sch-currency-period-mismatch-notice"),
    ).toBeInTheDocument();
  });
});

describe("`CheckoutDialog` period toggle", () => {
  const BASIC_PLAN_ID = "plan_6Nne9wATKg2";

  it("restores the current plan when the period is toggled away and back", async () => {
    const raw = structuredClone(hydrateResponse.data) as unknown as Json;
    raw.checkout_settings = {
      ...(raw.checkout_settings as Json),
      bundle_purchase_behavior: CheckoutBundlePurchaseBehavior.Individual,
    };
    raw.active_plans = (raw.active_plans as Json[]).map((plan) =>
      plan.id === BASIC_PLAN_ID ? { ...plan, yearly_price: null } : plan,
    );
    const previewCheckout = vi.fn(async () => buildPreviewResponse());
    renderCheckoutDialog({
      data: ComponentHydrateResponseDataFromJSON(raw),
      checkoutState: {},
      previewCheckout,
    });

    await waitFor(() =>
      expect(previewCheckout).toHaveBeenLastCalledWith(
        expect.objectContaining({ newPlanId: BASIC_PLAN_ID }),
      ),
    );

    fireEvent.click(await screen.findByText("Billed yearly"));
    await waitFor(() => expect(dueToday()).not.toBeInTheDocument());

    const calls = previewCheckout.mock.calls.length;
    fireEvent.click(await screen.findByText("Billed monthly"));

    await waitFor(() =>
      expect(previewCheckout.mock.calls.length).toBeGreaterThan(calls),
    );
    expect(previewCheckout).toHaveBeenLastCalledWith(
      expect.objectContaining({ newPlanId: BASIC_PLAN_ID }),
    );
    await waitFor(() => expect(dueToday()).toBeInTheDocument());
    expect(screen.getAllByText(/^Next/)[0].closest("button")).toBeEnabled();
  });

  it("keeps the plan's seat quantity when the period is toggled away and back", async () => {
    const SEATS_PLAN_ID = "plan_9Qeb3Aqc6jY";
    const SEATS_FEATURE_ID = "feat_47NF6M6F1MD";

    const raw = structuredClone(hydrateResponse.data) as unknown as Json;
    raw.active_plans = (raw.active_plans as Json[]).map((plan) =>
      plan.id === SEATS_PLAN_ID ? { ...plan, yearly_price: null } : plan,
    );
    const previewCheckout = vi.fn(async () => buildPreviewResponse());
    renderCheckoutDialog({
      data: ComponentHydrateResponseDataFromJSON(raw),
      checkoutState: {
        planId: SEATS_PLAN_ID,
        payInAdvanceQuantities: { [SEATS_FEATURE_ID]: 7 },
      },
      previewCheckout,
    });

    const lastSeats = () =>
      (
        (previewCheckout as ReturnType<typeof vi.fn>).mock.lastCall?.[0] as {
          payInAdvance: { quantity: number }[];
        }
      ).payInAdvance;

    await waitFor(() =>
      expect(previewCheckout).toHaveBeenLastCalledWith(
        expect.objectContaining({ newPlanId: SEATS_PLAN_ID }),
      ),
    );
    expect(lastSeats()).toEqual([expect.objectContaining({ quantity: 7 })]);

    fireEvent.click(await screen.findByText("Billed yearly"));
    await waitFor(() => expect(dueToday()).not.toBeInTheDocument());

    const calls = previewCheckout.mock.calls.length;
    fireEvent.click(await screen.findByText("Billed monthly"));

    await waitFor(() =>
      expect(previewCheckout.mock.calls.length).toBeGreaterThan(calls),
    );
    expect(previewCheckout).toHaveBeenLastCalledWith(
      expect.objectContaining({ newPlanId: SEATS_PLAN_ID }),
    );
    expect(lastSeats()).toEqual([expect.objectContaining({ quantity: 7 })]);
  });

  it("keeps an add-on's seat quantity when the period changes", async () => {
    const ADD_ON_ID = "plan_aDevbC1pNVr";
    const SEATS_FEATURE_ID = "feat_47NF6M6F1MD";

    const raw = structuredClone(hydrateResponse.data) as unknown as Json;
    // Give the add-on the Professional plan's pay-in-advance seats.
    const seats = (
      (raw.active_plans as Json[]).find(
        (plan) => plan.id === "plan_9Qeb3Aqc6jY",
      )!.entitlements as Json[]
    ).find(
      (entitlement) => (entitlement.feature as Json).id === SEATS_FEATURE_ID,
    );
    raw.active_add_ons = (raw.active_add_ons as Json[]).map((addOn) =>
      addOn.id === ADD_ON_ID ? { ...addOn, entitlements: [seats] } : addOn,
    );
    const previewCheckout = vi.fn(async () => buildPreviewResponse());
    renderCheckoutDialog({
      data: ComponentHydrateResponseDataFromJSON(raw),
      checkoutState: {
        addOnIds: [ADD_ON_ID],
        payInAdvanceQuantities: { [SEATS_FEATURE_ID]: 7 },
      },
      previewCheckout,
    });

    const lastSeats = () =>
      (
        (previewCheckout as ReturnType<typeof vi.fn>).mock.lastCall?.[0] as {
          payInAdvance: { quantity: number }[];
        }
      ).payInAdvance;

    await waitFor(() => expect(previewCheckout).toHaveBeenCalled());
    expect(lastSeats()).toEqual([expect.objectContaining({ quantity: 7 })]);

    const calls = previewCheckout.mock.calls.length;
    fireEvent.click(await screen.findByText("Billed yearly"));

    await waitFor(() =>
      expect(previewCheckout.mock.calls.length).toBeGreaterThan(calls),
    );
    expect(lastSeats()).toEqual([expect.objectContaining({ quantity: 7 })]);
  });
});

describe("`CheckoutDialog` one-time-only purchases", () => {
  const CURRENT_PLAN_ID = "plan_6Nne9wATKg2";
  const OTHER_PLAN_ID = "plan_8HMdwCRkuc8";
  const ONE_TIME_ADD_ON_ID = "plan_S9LDYYDpQ3X";

  /** The fixture company (on Basic, card on file) with no payment step. */
  function previewWithoutPaymentStep() {
    return vi.fn(async () => {
      const response = buildPreviewResponse();
      response.data.paymentMethodRequired = false;
      return response;
    });
  }

  const renderFixtureCompany = (checkoutState: CheckoutState) => {
    const raw = structuredClone(hydrateResponse.data) as unknown as Json;
    raw.checkout_settings = {
      ...(raw.checkout_settings as Json),
      bundle_purchase_behavior: CheckoutBundlePurchaseBehavior.Individual,
    };

    return renderCheckoutDialog({
      data: ComponentHydrateResponseDataFromJSON(raw),
      checkoutState,
      previewCheckout: previewWithoutPaymentStep(),
    });
  };

  /** Clicks "Next" until the checkout can be finalized. */
  async function advanceToFinalStage() {
    for (;;) {
      const next = screen.queryAllByText(/^Next/)[0]?.closest("button");
      if (!next) return;
      await act(async () => {
        fireEvent.click(next);
      });
    }
  }

  const expectLabel = async (label: string, otherLabel: string) => {
    await waitFor(() => {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(otherLabel)).not.toBeInTheDocument();
  };

  it("says 'Pay and close' for a one-time add-on chosen from the pricing table", async () => {
    renderFixtureCompany({
      period: "month",
      addOnId: ONE_TIME_ADD_ON_ID,
      usage: false,
    });

    await advanceToFinalStage();

    await expectLabel("Pay and close", "Subscribe and close");
  });

  it("says 'Pay and close' for credit bundles bought on the current plan", async () => {
    renderFixtureCompany({ credits: true });

    fireEvent.click(await screen.findByText("Choose bundle"));
    await advanceToFinalStage();

    await expectLabel("Pay and close", "Subscribe and close");
  });

  it("says 'Pay and close' when initializeWithPlan picks the current plan and a one-time add-on", async () => {
    renderFixtureCompany({
      planId: CURRENT_PLAN_ID,
      addOnIds: [ONE_TIME_ADD_ON_ID],
      bypassPlanSelection: true,
      bypassAddOnSelection: true,
      bypassCreditsSelection: true,
      bypassUsageSelection: true,
      bypassAddOnUsageSelection: true,
    });

    await advanceToFinalStage();

    await expectLabel("Pay and close", "Subscribe and close");
  });

  it("says 'Subscribe and close' when initializeWithPlan also changes the plan", async () => {
    renderFixtureCompany({
      planId: OTHER_PLAN_ID,
      addOnIds: [ONE_TIME_ADD_ON_ID],
      bypassPlanSelection: true,
      bypassAddOnSelection: true,
      bypassCreditsSelection: true,
      bypassUsageSelection: true,
      bypassAddOnUsageSelection: true,
    });

    await advanceToFinalStage();

    await expectLabel("Subscribe and close", "Pay and close");
  });
});

describe("`CheckoutDialog` auto top-up stage", () => {
  const PROFESSIONAL_PLAN_ID = "plan_9Qeb3Aqc6jY";
  const TOKEN_CREDIT_ID = "bilcr_SEzUjtGmNaD";

  /**
   * The fixture company checking out Professional, whose Normal Token grant
   * lets the buyer configure auto top-up.
   */
  function buildSelfServiceTopupData(
    creditVisibility?: { credit_id: string; visible: boolean }[],
  ): HydrateDataWithCompanyContext {
    const raw = structuredClone(hydrateResponse.data) as unknown as Json;

    raw.active_plans = (raw.active_plans as Json[]).map((plan) => {
      if (plan.id !== PROFESSIONAL_PLAN_ID) {
        return plan;
      }

      return {
        ...plan,
        included_credit_grants: (plan.included_credit_grants as Json[]).map(
          (grant) => ({
            ...grant,
            billing_credit_auto_topup_availability: "user_controlled",
            billing_credit_auto_topup_self_service: true,
          }),
        ),
        ...(creditVisibility && { credit_visibility: creditVisibility }),
      };
    });

    return ComponentHydrateResponseDataFromJSON(raw);
  }

  const renderProfessionalCheckout = (data: HydrateDataWithCompanyContext) =>
    renderCheckoutDialog({
      data,
      checkoutState: { planId: PROFESSIONAL_PLAN_ID },
      previewCheckout: vi.fn(async () => buildPreviewResponse()),
    });

  it("offers the step when the plan's credit allows self-service top-up", async () => {
    renderProfessionalCheckout(buildSelfServiceTopupData());

    expect((await screen.findAllByText(/Auto top-up/)).length).toBeGreaterThan(
      0,
    );
  });

  it("drops the step when the catalog hides that credit", async () => {
    renderProfessionalCheckout(
      buildSelfServiceTopupData([
        { credit_id: TOKEN_CREDIT_ID, visible: false },
      ]),
    );

    expect(await screen.findByText("Select plan")).toBeInTheDocument();
    expect(screen.queryByText(/Auto top-up/)).not.toBeInTheDocument();
  });
});

describe("`CheckoutDialog` trialable plan with seats", () => {
  const SEATS_PLAN_ID = "plan_9Qeb3Aqc6jY";

  /** A company with no plan shopping a trialable plan with pay-in-advance seats. */
  function buildTrialableSeatsData(): HydrateDataWithCompanyContext {
    const raw = structuredClone(hydrateResponse.data) as unknown as Json;

    raw.active_plans = (raw.active_plans as Json[]).map((plan) => ({
      ...plan,
      current: false,
      ...(plan.id === SEATS_PLAN_ID && {
        is_trialable: true,
        company_can_trial: true,
        trial_days: 14,
      }),
    }));
    raw.active_add_ons = [];

    const company = raw.company as Json;
    company.billing_subscription = null;
    company.plan = null;
    company.add_ons = [];
    raw.subscription = null;

    return ComponentHydrateResponseDataFromJSON(raw);
  }

  /** The "Choose plan" button on the plan card that names the given plan. */
  function chooseButtonOnCard(planName: string) {
    const button = screen.getAllByText("Choose plan").find((element) => {
      let card: HTMLElement | null = element;
      while (
        card &&
        !/Basic|Standard|Professional|Enterprise/.test(card.textContent ?? "")
      ) {
        card = card.parentElement;
      }
      return card?.textContent?.includes(planName);
    });
    if (!button) {
      throw new Error(`No "Choose plan" button on the ${planName} card`);
    }
    return button;
  }

  const lastPayInAdvance = (previewCheckout: ReturnType<typeof vi.fn>) =>
    (previewCheckout.mock.lastCall?.[0] as { payInAdvance: unknown[] })
      .payInAdvance;

  it("sends the seat quantity with the trial preview and the paid preview after it", async () => {
    const previewCheckout = vi.fn(async () => buildPreviewResponse());
    renderCheckoutDialog({
      data: buildTrialableSeatsData(),
      checkoutState: {},
      previewCheckout,
    });

    fireEvent.click(await screen.findByText("Start 14 day trial"));
    await waitFor(() => expect(previewCheckout).toHaveBeenCalled());
    expect(lastPayInAdvance(previewCheckout)).toHaveLength(1);

    const calls = previewCheckout.mock.calls.length;
    fireEvent.click(chooseButtonOnCard("Professional"));
    await waitFor(() =>
      expect(previewCheckout.mock.calls.length).toBeGreaterThan(calls),
    );
    expect(lastPayInAdvance(previewCheckout)).toHaveLength(1);
  });

  it("keeps the first Choose plan click off the trial", async () => {
    const previewCheckout = vi.fn(async () => buildPreviewResponse());
    renderCheckoutDialog({
      data: buildTrialableSeatsData(),
      checkoutState: { startTrialIfAvailable: true },
      previewCheckout,
    });

    fireEvent.click(chooseButtonOnCard("Professional"));
    await waitFor(() => expect(previewCheckout).toHaveBeenCalled());
    await act(async () => {});

    for (const [request] of previewCheckout.mock.calls as unknown as [
      { skipTrial: boolean },
    ][]) {
      expect(request.skipTrial).toBe(true);
    }
    expect(screen.queryByText("Trial selected")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getAllByText(/^Next/)[0].closest("button")).toBeEnabled(),
    );
  });
});

describe("`CheckoutDialog` reopened during a trial", () => {
  const SEATS_PLAN_ID = "plan_9Qeb3Aqc6jY";
  const SEATS_FEATURE_ID = "feat_47NF6M6F1MD";

  /** A company trialing a trialable plan with 25 pay-in-advance seats. */
  function buildTrialingSeatsData(): HydrateDataWithCompanyContext {
    const raw = structuredClone(hydrateResponse.data) as unknown as Json;

    const plans: Json[] = (raw.active_plans as Json[]).map((plan) => ({
      ...plan,
      current: plan.id === SEATS_PLAN_ID,
      ...(plan.id === SEATS_PLAN_ID && {
        is_trialable: true,
        company_can_trial: true,
        trial_days: 14,
      }),
    }));
    raw.active_plans = plans;
    raw.active_add_ons = [];

    const seatsPlan = plans.find((plan) => plan.id === SEATS_PLAN_ID)!;
    const seatsEntitlement = (seatsPlan.entitlements as Json[]).find(
      (entitlement) => (entitlement.feature as Json).id === SEATS_FEATURE_ID,
    )!;

    const company = raw.company as Json;
    company.plan = {
      ...(company.plan as Json),
      id: SEATS_PLAN_ID,
      name: seatsPlan.name,
    };
    company.add_ons = [];
    company.billing_subscription = {
      ...(company.billing_subscription as Json),
      status: "trialing",
    };

    const featureUsage = raw.feature_usage as { features: Json[] };
    featureUsage.features = [
      ...featureUsage.features,
      {
        ...featureUsage.features[1],
        allocation: 25,
        effective_limit: 25,
        usage: 0,
        entitlement_id: seatsEntitlement.id,
        feature: {
          ...(featureUsage.features[1].feature as Json),
          id: SEATS_FEATURE_ID,
        },
        price_behavior: "pay_in_advance",
      },
    ];

    return ComponentHydrateResponseDataFromJSON(raw);
  }

  it("opens on the trialing plan with its current seat quantity", async () => {
    const previewCheckout = vi.fn(async () => buildPreviewResponse());
    renderCheckoutDialog({
      data: buildTrialingSeatsData(),
      checkoutState: {},
      previewCheckout,
    });

    await waitFor(() =>
      expect(previewCheckout).toHaveBeenLastCalledWith(
        expect.objectContaining({ newPlanId: SEATS_PLAN_ID }),
      ),
    );
    expect(
      (
        (previewCheckout as ReturnType<typeof vi.fn>).mock.lastCall?.[0] as {
          payInAdvance: { quantity: number }[];
        }
      ).payInAdvance,
    ).toEqual([expect.objectContaining({ quantity: 25 })]);
    expect(screen.getByText("Trial in progress")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getAllByText(/^Next/)[0].closest("button")).toBeEnabled(),
    );
    expect(screen.getAllByText(/^Next/)[0]).toHaveTextContent("Quantity");
  });
});
