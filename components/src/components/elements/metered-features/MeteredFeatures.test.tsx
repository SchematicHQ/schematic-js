import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import {
  BillingCreditGrantReason,
  EntitlementPriceBehavior,
  type BillingCreditBundleView,
  type CreditCompanyGrantView,
  type FeatureUsageResponseData,
  type PlanCreditGrantView,
} from "../../../api/checkoutexternal";
import { defaultSettings } from "../../../context";
import { render } from "../../../test/setup";
import { toPrettyDate } from "../../../utils";

import { MeteredFeatures } from "./MeteredFeatures";

const CREDIT_ID = "token-credit";
const PLAN_ID = "plan-1";

const state = vi.hoisted(() => ({
  creditGrants: [] as unknown[],
  creditBundles: [] as unknown[],
  customCreditAmounts: [] as unknown[],
  features: [] as unknown[],
  includedCreditGrants: [] as unknown[],
  planId: undefined as string | undefined,
  canCheckout: false,
}));

// `UsageByUser` fetches on mount; these tests assert on the credit ledger, so
// resolve empty and let it render nothing.
const getCreditUsageByUser = vi.hoisted(() =>
  vi.fn(() => Promise.resolve(undefined)),
);

vi.mock("../../../hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../hooks")>();
  return {
    ...actual,
    useEmbed: () => ({
      data: {
        company: {
          plan: {
            id: state.planId,
            includedCreditGrants: state.includedCreditGrants,
          },
        },
        featureUsage: { features: state.features },
        creditGrants: state.creditGrants,
        creditBundles: state.creditBundles,
        customCreditAmounts: state.customCreditAmounts,
        capabilities: { checkout: state.canCheckout },
        displaySettings: { showCredits: true },
      },
      settings: defaultSettings,
      setCheckoutState: vi.fn(),
      getCreditUsageByUser,
      getFeatureUsageByUser: vi.fn(() => Promise.resolve(undefined)),
    }),
    useIsLightBackground: () => true,
    useWrapChildren: () => ({ ref: { current: null }, isWrapped: false }),
  };
});

// All grants share a `billingCreditId`, so `aggregateActiveGrantsByCredit`
// collapses them into a single ledger.
const createGrant = (index: number): CreditCompanyGrantView =>
  ({
    id: `grant-${index}`,
    billingCreditId: CREDIT_ID,
    billingCreditBundleId: `bundle-${index}`,
    creditName: "Tokens",
    creditDescription: "",
    creditIcon: "bolt",
    singularName: "credit",
    pluralName: "credits",
    grantReason: BillingCreditGrantReason.Purchased,
    quantity: 100,
    quantityRemaining: 100,
    quantityUsed: 0,
    createdAt: new Date(2026, 0, index + 1),
    expiresAt: null,
    zeroedOutDate: null,
  }) as unknown as CreditCompanyGrantView;

const grantsFor = (count: number) =>
  Array.from({ length: count }, (_, index) => createGrant(index));

const createBundle = (
  creditId: string,
  compatiblePlanIds: string[] = [],
): BillingCreditBundleView =>
  ({
    id: `bundle-${creditId}`,
    creditId,
    compatiblePlanIds,
    name: "1,000 tokens",
    quantity: 1000,
  }) as unknown as BillingCreditBundleView;

// A credit-burndown entitlement with no `feature`: the metered-feature loop
// skips it, so only the credit it consumes is under test.
const creditBurndownEntitlement = {
  planEntitlement: {
    priceBehavior: EntitlementPriceBehavior.CreditBurndown,
    valueCredit: {
      id: CREDIT_ID,
      name: "Tokens",
      singularName: "credit",
      pluralName: "credits",
      description: "",
      icon: "bolt",
    },
  },
} as unknown as FeatureUsageResponseData;

const planCreditGrant = {
  id: "plan-grant-1",
  creditId: CREDIT_ID,
  creditName: "Tokens",
  creditDescription: "",
  creditIcon: "bolt",
  singularName: "credit",
  pluralName: "credits",
  creditAmount: 100,
  planId: PLAN_ID,
} as unknown as PlanCreditGrantView;

const grantRows = () => screen.queryAllByText(/bundle purchased/);

beforeEach(() => {
  state.creditGrants = [];
  state.creditBundles = [];
  state.customCreditAmounts = [];
  state.features = [];
  state.includedCreditGrants = [];
  state.planId = undefined;
  state.canCheckout = false;
  getCreditUsageByUser.mockClear();
});

describe("`MeteredFeatures` grant ledger truncation", () => {
  test("keeps the ledger toggle out of reach until balance details open", () => {
    state.creditGrants = grantsFor(18);

    render(<MeteredFeatures />);

    expect(screen.getByText("See balance details")).toBeInTheDocument();
    // The rows and their toggle are rendered but hidden inside the collapsed
    // TransitionBox, so assert on the balance-details control instead.
    expect(screen.queryByText("Hide balance details")).not.toBeInTheDocument();
  });

  test("caps the open ledger at the visible limit", () => {
    state.creditGrants = grantsFor(18);

    render(<MeteredFeatures />);
    fireEvent.click(screen.getByText("See balance details"));

    expect(grantRows()).toHaveLength(3);
    expect(screen.getByText("See all (18)")).toBeInTheDocument();
  });

  test("orders the ledger newest-first", () => {
    state.creditGrants = grantsFor(18);

    render(<MeteredFeatures />);
    fireEvent.click(screen.getByText("See balance details"));

    // `createGrant` dates ascend with the index, so grant 18 is the newest.
    const expected = [17, 16, 15].map((index) =>
      toPrettyDate(new Date(2026, 0, index + 1), {
        locale: "en-US",
        month: "short",
      }),
    );

    expect(grantRows().map((node) => node.textContent)).toEqual(
      expected.map((date) => `100 credit bundle purchased ${date}`),
    );
  });

  test("expands to every grant and collapses back", () => {
    state.creditGrants = grantsFor(18);

    render(<MeteredFeatures />);
    fireEvent.click(screen.getByText("See balance details"));

    fireEvent.click(screen.getByText("See all (18)"));
    expect(grantRows()).toHaveLength(18);
    expect(screen.getByText("Hide all")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Hide all"));
    expect(grantRows()).toHaveLength(3);
  });

  test("resets the ledger when balance details are closed and reopened", () => {
    state.creditGrants = grantsFor(18);

    render(<MeteredFeatures />);
    fireEvent.click(screen.getByText("See balance details"));
    fireEvent.click(screen.getByText("See all (18)"));
    expect(grantRows()).toHaveLength(18);

    fireEvent.click(screen.getByText("Hide balance details"));
    fireEvent.click(screen.getByText("See balance details"));

    expect(grantRows()).toHaveLength(3);
    expect(screen.getByText("See all (18)")).toBeInTheDocument();
  });

  test("renders no ledger toggle when the grant count is at the limit", () => {
    state.creditGrants = grantsFor(3);

    render(<MeteredFeatures />);
    fireEvent.click(screen.getByText("See balance details"));

    expect(grantRows()).toHaveLength(3);
    expect(screen.queryByText(/See all/)).not.toBeInTheDocument();
  });
});

describe("`MeteredFeatures` credit `Buy More`", () => {
  beforeEach(() => {
    state.creditGrants = grantsFor(1);
    state.planId = PLAN_ID;
    state.canCheckout = true;
  });

  test("shows `Buy More` when a purchasable bundle exists for the credit", () => {
    state.creditBundles = [createBundle(CREDIT_ID)];

    render(<MeteredFeatures />);

    expect(screen.getByText("Buy More")).toBeInTheDocument();
  });

  test("shows `Buy More` when the credit is sold only as a custom amount", () => {
    state.customCreditAmounts = [{ creditId: CREDIT_ID }];

    render(<MeteredFeatures />);

    expect(screen.getByText("Buy More")).toBeInTheDocument();
  });

  test("hides `Buy More` when the only custom amount is for another credit", () => {
    state.customCreditAmounts = [{ creditId: "other-credit" }];

    render(<MeteredFeatures />);

    expect(screen.queryByText("Buy More")).not.toBeInTheDocument();
  });

  test("hides `Buy More` when the catalog has no bundle for the credit", () => {
    // Bundles created on the Credit Type page but never added under
    // Catalog -> Configuration -> Credit Bundles never reach hydrate, so the
    // Credits stage would have nothing to show — and it is not registered as a
    // stage in that case, leaving no breadcrumb to navigate away from.
    state.creditBundles = [];

    render(<MeteredFeatures />);

    // The credit row itself still renders — only the dead-end CTA is gone.
    expect(screen.getAllByText("Tokens").length).toBeGreaterThan(0);
    expect(screen.queryByText("Buy More")).not.toBeInTheDocument();
  });

  test("hides `Buy More` when the only bundles are for other credits", () => {
    state.creditBundles = [createBundle("other-credit")];

    render(<MeteredFeatures />);

    expect(screen.queryByText("Buy More")).not.toBeInTheDocument();
  });

  test("hides `Buy More` when no bundle is compatible with the current plan", () => {
    state.creditBundles = [createBundle(CREDIT_ID, ["other-plan"])];

    render(<MeteredFeatures />);

    expect(screen.queryByText("Buy More")).not.toBeInTheDocument();
  });

  test("hides `Buy More` when checkout is not available", () => {
    state.creditBundles = [createBundle(CREDIT_ID)];
    state.canCheckout = false;

    render(<MeteredFeatures />);

    expect(screen.queryByText("Buy More")).not.toBeInTheDocument();
  });
});

describe("`MeteredFeatures` plan credits without a balance", () => {
  beforeEach(() => {
    state.planId = PLAN_ID;
    state.canCheckout = true;
    state.creditBundles = [createBundle(CREDIT_ID)];
  });

  test("renders a credit the plan consumes before the company holds any grant", () => {
    state.features = [creditBurndownEntitlement];

    render(<MeteredFeatures />);

    expect(screen.getByText("Tokens")).toBeInTheDocument();
    expect(screen.getByText("Buy More")).toBeInTheDocument();
    // Nothing to open: there is no ledger behind an empty balance.
    expect(screen.queryByText("See balance details")).not.toBeInTheDocument();
  });

  test("does not add a second row for a credit the company already holds", () => {
    state.features = [creditBurndownEntitlement];
    state.includedCreditGrants = [planCreditGrant];
    state.creditGrants = grantsFor(1);

    render(<MeteredFeatures />);

    expect(screen.getAllByText("Tokens")).toHaveLength(1);
    expect(screen.getByText("See balance details")).toBeInTheDocument();
  });

  test("still hides `Buy More` on an empty balance with nothing purchasable", () => {
    state.features = [creditBurndownEntitlement];
    state.creditBundles = [];

    render(<MeteredFeatures />);

    expect(screen.getByText("Tokens")).toBeInTheDocument();
    expect(screen.queryByText("Buy More")).not.toBeInTheDocument();
  });

  test("does not request usage by user for an empty balance", () => {
    state.features = [creditBurndownEntitlement];

    render(<MeteredFeatures />);

    expect(screen.getByText("Tokens")).toBeInTheDocument();
    expect(getCreditUsageByUser).not.toHaveBeenCalled();
  });

  test("requests usage by user for a credit the company holds", () => {
    state.features = [creditBurndownEntitlement];
    state.creditGrants = grantsFor(1);

    render(<MeteredFeatures />);

    expect(getCreditUsageByUser).toHaveBeenCalledWith(
      CREDIT_ID,
      expect.any(Number),
    );
  });
});

describe("`MeteredFeatures` credit balance", () => {
  test("shows the remaining balance as a number, not a meter", () => {
    state.creditGrants = [
      { ...createGrant(0), quantityRemaining: 62.5, quantityUsed: 37.5 },
      { ...createGrant(1), quantityRemaining: 100, quantityUsed: 0 },
    ];

    render(<MeteredFeatures />);

    expect(screen.getByText("162.5 credits remaining")).toBeInTheDocument();
  });

  test("shows a zero balance for a plan credit with no grants", () => {
    state.planId = PLAN_ID;
    state.features = [creditBurndownEntitlement];

    render(<MeteredFeatures />);

    expect(screen.getByText("0 credits remaining")).toBeInTheDocument();
  });
});
