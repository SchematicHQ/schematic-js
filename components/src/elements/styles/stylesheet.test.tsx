import {
  BillingDataProvider,
  type BillingData,
} from "@schematichq/schematic-react";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import { BalanceBadge } from "../BalanceBadge";
import { Checkout } from "../Checkout";
import { CreditBundles } from "../CreditBundles";
import { CreditBurndown } from "../CreditBurndown";
import { CreditLog } from "../CreditLog";
import { CreditUsage } from "../CreditUsage";
import { IncludedFeatures } from "../IncludedFeatures";
import { Invoices } from "../Invoices";
import { MeteredFeatures } from "../MeteredFeatures";
import { OverageLimit } from "../OverageLimit";
import { PaymentMethods } from "../PaymentMethods";
import { PlanManager } from "../PlanManager";
import { PricingTable } from "../PricingTable";
import { UnsubscribeButton } from "../UnsubscribeButton";
import { UpcomingBill } from "../UpcomingBill";
import { UsageControls } from "../UsageControls";
import { Tooltip } from "../common";
import {
  arrearsCreditBalance,
  cardPaymentMethod,
  catalogPrice,
  company,
  creditBalance,
  creditGrant,
  creditLedgerEntry,
  creditOverdraft,
  creditUsageHistory,
  creditUserUsage,
  daysFromNow,
  featureUsage,
  featureUserUsage,
  invoice,
  invoicePage,
  publicCatalogPlan,
  spendPolicy,
} from "../fixtures/builders";
import {
  autoTopup,
  catalog,
  catalogAddOn,
  catalogPlan,
  checkoutDraft,
  checkoutField,
  company as checkoutCompany,
  creditBundle,
  monthly,
  payInAdvanceEntitlement,
  priceSnapshot,
  problem,
  prorationDetail,
  prorationLine,
} from "../fixtures/checkout";
import { SCENARIOS, paymentMethodSet } from "../fixtures/scenarios";

import { withTokenDefaults } from "./tokens";

import { SCHEMATIC_TOKENS, schematicStylesCss } from ".";

/**
 * The sheet and the markup are one contract in two files. A rule that no
 * longer matches anything is a rename that only got halfway, so every rule
 * aimed at a shipped element is checked against the element in every state.
 *
 * Rules for elements not yet shipped match nothing by definition and are
 * skipped.
 */
const SHIPPED =
  /schematic-(invoices|upcoming-bill|payment-methods|checkout|included-features|metered-features|credit-usage|credit-log|credit-bundles|credit-burndown|overage-limit|usage-controls|balance-badge|plan-manager|pricing-table|plan-card|badge|toggle|select|unsubscribe|meter|usage-by-user|tooltip|tiers|dialog|row|chip|small|card|header|status|skeleton|muted|error|link-button)/;

/**
 * The pending fallback for an element that passes no skeleton of its own —
 * every shipped element passes one, so nothing here can match it — and the
 * loaded Add form, which renders inside Stripe's `<Elements>` and cannot be
 * staged without it. PaymentMethodForm.test.tsx covers the form's markup.
 */
const UNREACHABLE = new Set([
  ".schematic-skeleton:empty",
  ".schematic-payment-methods__save",
  ".schematic-payment-methods__address",
  ".schematic-payment-methods__select-existing",
]);

/**
 * The icon font's own rules: the base class and one `--<name>` per glyph in
 * the package. Only a handful of the glyphs are rendered by any element, so
 * the family is left out of the walk; icons.test.ts checks it against the
 * package instead.
 */
const ICON_FAMILY = /^\.schematic-icon(--[a-z0-9-]+)?(::before)?$/;

function shippedSelectors(): string[] {
  const stripped = schematicStylesCss
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/@(media|keyframes)[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  const out = new Set<string>();
  for (const [, head] of stripped.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    for (const one of head.split(",")) {
      const selector = one.trim();
      if (
        selector.startsWith(".schematic-") &&
        SHIPPED.test(selector) &&
        !ICON_FAMILY.test(selector) &&
        !UNREACHABLE.has(selector)
      ) {
        out.add(selector);
      }
    }
  }
  return Array.from(out).sort();
}

/**
 * Splits a selector on combinators, masking attribute values so a space
 * inside one is not read as a descendant step.
 */
function compounds(selector: string): string[] {
  return selector
    .replace(/\[[^\]]*\]/g, "[]")
    .split(/[\s>+~]+/)
    .filter((part) => part !== "");
}

function tree(
  node: React.ReactNode,
  data: BillingData,
  status?: never,
  actions?: React.ComponentProps<typeof BillingDataProvider>["actions"],
  featureUserUsage?: React.ComponentProps<
    typeof BillingDataProvider
  >["featureUserUsage"],
  creditUserUsage?: React.ComponentProps<
    typeof BillingDataProvider
  >["creditUserUsage"],
) {
  const { container } = render(
    <BillingDataProvider
      actions={actions}
      data={data}
      creditUserUsage={creditUserUsage}
      featureUserUsage={featureUserUsage}
      status={status}
    >
      {node}
    </BillingDataProvider>,
  );
  return container.firstElementChild as HTMLElement;
}

/**
 * Burndowns over six features (so "Other" draws) and five (so every hue does), running out
 * before the reset with a day under the pointer, and an overage limit drawn on the plot.
 */
function burndowns() {
  const busy = creditUsageHistory({ burn: 60 });
  busy.events.push(
    {
      amount: 200,
      eventAt: daysFromNow(-6),
      grantReason: "purchased",
      kind: "grant",
    },
    {
      amount: -50,
      eventAt: daysFromNow(-9),
      kind: "zero_out",
      zeroedOutReason: "expired",
    },
  );
  busy.days = busy.days.map((day) => ({
    ...day,
    byFeature: Array.from({ length: 6 }, (_, i) => ({
      amount: day.consumed / 6,
      featureId: `feat_${i}`,
      featureName: `Feature ${i}`,
    })),
  }));
  const credit = render(
    <BillingDataProvider creditUsageHistory={{ bcr_ai: busy }} data={{}}>
      <CreditBurndown
        creditId="bcr_ai"
        locale="en-US"
        onAddCredits={() => {}}
      />
    </BillingDataProvider>,
  ).container.firstElementChild as HTMLElement;
  fireEvent.focus(
    credit.querySelector(".schematic-credit-burndown__chart") as Element,
  );
  const named = render(
    <BillingDataProvider
      creditUsageHistory={{ bcr_ai: creditUsageHistory({ burn: 60 }) }}
      data={{
        creditBalances: [
          arrearsCreditBalance({ debt: 0, overdraft: { overdraftLimit: 500 } }),
        ],
      }}
    >
      <CreditBurndown creditId="bcr_ai" locale="en-US" showLegend={false} />
    </BillingDataProvider>,
  ).container.firstElementChild as HTMLElement;
  const five = creditUsageHistory();
  five.days = five.days.map((day) => ({
    ...day,
    byFeature: Array.from({ length: 5 }, (_, i) => ({
      amount: day.consumed / 5,
      featureId: `feat_${i}`,
      featureName: `Feature ${i}`,
    })),
  }));
  const fiveHues = render(
    <BillingDataProvider creditUsageHistory={{ bcr_ai: five }} data={{}}>
      <CreditBurndown creditId="bcr_ai" locale="en-US" />
    </BillingDataProvider>,
  ).container.firstElementChild as HTMLElement;
  const idle = render(
    <BillingDataProvider
      creditUsageHistory={{ bcr_ai: creditUsageHistory({ burn: 0 }) }}
      data={{}}
    >
      <CreditBurndown creditId="bcr_ai" locale="en-US" />
    </BillingDataProvider>,
  ).container.firstElementChild as HTMLElement;
  const overdrawn = render(
    <BillingDataProvider
      creditUsageHistory={{ bcr_ai: creditUsageHistory({ burn: 100 }) }}
      data={{}}
    >
      <CreditBurndown creditId="bcr_ai" locale="en-US" />
    </BillingDataProvider>,
  ).container.firstElementChild as HTMLElement;
  const paused = creditUsageHistory({ burn: 60 });
  paused.days = paused.days.map((day) => ({
    ...day,
    balance: day.balance - 330,
  }));
  const blocked = render(
    <BillingDataProvider
      creditUsageHistory={{ bcr_ai: paused }}
      data={{
        creditBalances: [
          arrearsCreditBalance({
            debt: 200,
            overdraft: { overdraftLimit: 200 },
          }),
        ],
      }}
    >
      <CreditBurndown creditId="bcr_ai" locale="en-US" />
    </BillingDataProvider>,
  ).container.firstElementChild as HTMLElement;
  const pending = tree(<CreditBurndown creditId="bcr_ai" locale="en-US" />, {});
  return [credit, fiveHues, named, idle, overdrawn, blocked, pending];
}

/** A default card expiring this month, judged against the real clock, so
 * the header warns of it. */
function expiringDefault() {
  const now = new Date();
  return cardPaymentMethod({
    isDefault: true,
    canRemove: false,
    cardExpMonth: now.getMonth() + 1,
    cardExpYear: now.getFullYear(),
  });
}

/** Opens the card's dialog and unfolds the other methods. Scoped to the
 * card: the other cards on the page offer the same actions. */
function unfold(root: HTMLElement) {
  fireEvent.click(
    root.querySelector(".schematic-payment-methods__edit") as Element,
  );
  fireEvent.click(
    root.querySelector(".schematic-payment-methods__choose") as Element,
  );
  return root;
}

/** The dialog with a write that has just failed at its foot. */
async function failedWrite() {
  const root = unfold(
    tree(
      <PaymentMethods locale="en-US" />,
      SCENARIOS.paymentMethods(),
      undefined,
      {
        setDefaultPaymentMethod: vi.fn().mockRejectedValue(new Error("Nope")),
      },
    ),
  );
  fireEvent.click(
    root.querySelector(".schematic-payment-methods__set-default") as Element,
  );
  await waitFor(() =>
    expect(
      root.querySelector(".schematic-payment-methods__error"),
    ).not.toBeNull(),
  );
  return root;
}

/** The dialog opened straight onto the form, whose place is held while it
 * loads: a copy, since the form replaces its skeleton once its chunk loads. */
function adding() {
  const root = tree(
    <PaymentMethods locale="en-US" />,
    SCENARIOS.paymentMethodsEmpty(),
  );
  fireEvent.click(
    root.querySelector(".schematic-payment-methods__edit") as Element,
  );
  return root.cloneNode(true) as HTMLElement;
}

/** The credit log opened in place, with another page to load. */
function creditLogOpen() {
  const data = SCENARIOS.creditLog();
  const root = tree(<CreditLog locale="en-US" />, {
    creditLedger: {
      entries: [
        ...(data.creditLedger?.entries ?? []),
        creditLedgerEntry({ amount: 7 }),
        creditLedgerEntry({
          credit: { id: "bcr_export", name: "Export credit" },
        }),
      ],
      nextCursor: "next",
    },
  });
  fireEvent.click(
    root.querySelector(".schematic-credit-log__toggle") as Element,
  );
  return root;
}

function overageLimitEditing() {
  const root = tree(
    <OverageLimit locale="en-US" />,
    SCENARIOS.overageLimit(),
    undefined,
    {
      resetCreditOverdraft: async () => {},
      updateCreditOverdraft: async () => {},
    },
  );
  fireEvent.click(
    root.querySelector(".schematic-overage-limit__edit") as Element,
  );
  fireEvent.change(root.querySelector(".schematic-input") as Element, {
    target: { value: "0" },
  });
  fireEvent.click(
    root.querySelector(".schematic-overage-limit__save") as Element,
  );
  return root;
}

const overageWrites = {
  resetCreditOverdraft: async () => {},
  updateCreditOverdraft: async () => {},
};

function overageLimitConfirming() {
  const data = SCENARIOS.overageLimit();
  const [ai] = data.creditBalances ?? [];
  if (ai?.overdraft) {
    ai.overdraft.canDisablePostpaid = true;
  }
  const root = tree(
    <OverageLimit locale="en-US" />,
    data,
    undefined,
    overageWrites,
  );
  fireEvent.click(
    root.querySelector(".schematic-overage-limit__switch") as Element,
  );
  return root;
}

function overageLimitOff() {
  return tree(
    <OverageLimit locale="en-US" />,
    {
      creditBalances: [
        creditBalance({
          creditId: "bcr_ai",
          overdraft: creditOverdraft({
            canDisablePostpaid: true,
            debt: 1240,
            overdraftLimit: 0,
            overdraftLimitWhenOn: 2000,
            postpaidEnabled: false,
          }),
        }),
      ],
    },
    undefined,
    overageWrites,
  );
}

function overageLimitAt(debt: number) {
  return tree(<OverageLimit locale="en-US" />, {
    creditBalances: [
      creditBalance({
        creditId: "bcr_ai",
        overdraft: creditOverdraft({ debt, overdraftLimit: 2000 }),
      }),
    ],
  });
}

/**
 * Usage controls with the add dialog open on a person (none to pick) after
 * a failed save, and the edit dialog as it opens and confirming a remove.
 */
async function usageControlsOpen() {
  const multi = SCENARIOS.usageControls();
  multi.creditBalances = [
    ...(multi.creditBalances ?? []),
    creditBalance({ creditId: "bcr_x", creditName: "Export credit" }),
  ];
  const adding = tree(
    <UsageControls allowEdit locale="en-US" />,
    multi,
    undefined,
    { createSpendPolicy: vi.fn().mockRejectedValue(new Error("Nope")) },
    undefined,
    { bcr_ai: creditUserUsage({ users: [] }) },
  );
  fireEvent.click(
    adding.querySelector(".schematic-usage-controls__add") as Element,
  );
  fireEvent.change(adding.querySelector('input[type="number"]') as Element, {
    target: { value: "5" },
  });
  fireEvent.click(adding.querySelector('button[type="submit"]') as Element);
  await waitFor(() =>
    expect(
      adding.querySelector(".schematic-usage-controls__failure"),
    ).not.toBeNull(),
  );
  for (const button of Array.from(
    adding.querySelectorAll(".schematic-toggle__option"),
  )) {
    if (button.textContent === "One person") fireEvent.click(button);
  }

  const editing = tree(
    <UsageControls allowEdit locale="en-US" />,
    SCENARIOS.usageControls(),
  );
  fireEvent.click(
    editing.querySelector(".schematic-usage-controls__edit") as Element,
  );
  const confirming = tree(
    <UsageControls allowEdit locale="en-US" />,
    SCENARIOS.usageControls(),
  );
  fireEvent.click(
    confirming.querySelector(".schematic-usage-controls__edit") as Element,
  );
  fireEvent.click(
    confirming.querySelector(".schematic-usage-controls__remove") as Element,
  );
  return [adding, editing, confirming];
}

/** The credits card with every ledger open and the long one shown whole. */
async function creditsOpen() {
  const root = tree(
    <CreditUsage buyMoreUrl="/buy" locale="en-US" />,
    SCENARIOS.credits(),
    undefined,
    undefined,
    undefined,
    { bcr_ai: creditUserUsage() },
  );
  for (const button of Array.from(
    root.querySelectorAll(".schematic-credit-usage__details"),
  )) {
    fireEvent.click(button);
  }
  fireEvent.click(
    root.querySelector(".schematic-credit-usage__see-all") as Element,
  );
  return root;
}

/**
 * The plan manager with a notice that links to an invoice, every section,
 * the auto top-up box, and a bundle list long enough to expand.
 */
function planManagerOpen() {
  const scenario = SCENARIOS.planManager();
  const [ai, ...rest] = scenario.creditBalances ?? [];
  const root = tree(
    <PlanManager
      changePlanUrl="/plans"
      editAutoTopupUrl="/topup"
      locale="en-US"
    />,
    {
      ...scenario,
      company: company({
        ...scenario.company,
        customPlanBilling: {
          activationStrategy: "on_publish",
          dueAt: new Date("2026-09-01T12:00:00Z"),
          invoiceUrl: "https://pay.example/inv",
          planId: "plan_pro",
        },
      }),
      creditBalances: [
        creditBalance({
          ...ai,
          grants: [
            ...ai.grants,
            ...[1, 2, 3].map((n) =>
              creditGrant({ bundleId: `bcb_${n}`, grantReason: "purchased" }),
            ),
          ],
        }),
        ...rest,
      ],
    },
  );
  for (const button of Array.from(
    root.querySelectorAll(".schematic-plan-manager__see-all"),
  )) {
    fireEvent.click(button);
  }
  return root;
}

/**
 * The company's table with every feature unfolded and every detail on, so
 * each card part renders.
 */
function pricingTableOpen() {
  const root = tree(
    <PricingTable
      locale="en-US"
      showFeatureDescriptions
      showHardLimit
      onSelectPlan={() => {}}
    />,
    SCENARIOS.pricingTable(),
  );
  for (const button of Array.from(
    root.querySelectorAll(".schematic-plan-card__show-all"),
  )) {
    fireEvent.click(button);
  }
  return root;
}

/** The public table priced in two currencies, so the picker shows. */
function pricingTableCurrencies() {
  const scenario = SCENARIOS.pricingTablePublic();
  const catalog = scenario.publicCatalog!;
  return tree(<PricingTable locale="en-US" />, {
    publicCatalog: {
      ...catalog,
      plans: [
        ...catalog.plans,
        publicCatalogPlan({
          name: "Euro",
          currencyPrices: [
            {
              currency: "eur",
              monthlyPrice: catalogPrice({ currency: "eur" }),
            },
          ],
        }),
      ],
    },
  });
}

/** The unsubscribe dialog, open, with "Manage plan" shown. */
function unsubscribeOpen() {
  const root = tree(
    <UnsubscribeButton locale="en-US" managePlanUrl="/plans" />,
    SCENARIOS.planManager(),
  );
  fireEvent.click(
    root.querySelector(".schematic-unsubscribe__open") as Element,
  );
  return root;
}

/**
 * A catalog with something in every step: a plan with a top-up and seats, one
 * the company is over the limit for, one it can trial, an add-on with seats of
 * its own, a bundle, and a payment step that collects a tax ID, a custom field
 * and an agreement.
 */
function checkoutData(individual = false): BillingData {
  const seats = payInAdvanceEntitlement();
  const main = catalogPlan({
    autoTopups: [autoTopup()],
    current: true,
    currencyPrices: [{ currency: "eur", monthlyPrice: monthly(2300, "eur") }],
    description: "For growing teams",
    entitlements: [seats],
    id: "plan_main",
  });
  const base = catalog({
    addOns: [
      catalogAddOn({
        current: true,
        entitlements: [payInAdvanceEntitlement()],
      }),
    ],
    creditBundles: [creditBundle()],
    customPlanCta: {
      ctaText: "Talk to sales",
      ctaUrl: "https://acme.test/sales",
      priceText: "Custom pricing",
    },
    plans: [
      main,
      catalogPlan({
        invalidReason: "feature_usage_exceeded",
        name: "Legacy",
        usageViolations: [
          { featureId: "feat_seats", featureName: "Seats", limit: 5, usage: 8 },
        ],
        valid: false,
      }),
      catalogPlan({
        invalidReason: "downgrade_not_permitted",
        name: "Basic",
        valid: false,
      }),
      catalogPlan({
        companyCanTrial: true,
        id: "plan_trial",
        isTrialable: true,
        name: "Trial",
        trialDays: 14,
      }),
    ],
    preventSelfServiceDowngrade: true,
    preventSelfServiceDowngradeButtonText: "Ask support",
    preventSelfServiceDowngradeUrl: "https://acme.test/support",
  });
  return {
    catalog: {
      ...base,
      checkoutSettings: {
        ...base.checkoutSettings,
        bundlePurchaseBehavior: individual ? "individual" : "quantity",
        collectTaxId: true,
        customFields: [
          checkoutField({ helperText: "From your PO", required: true }),
        ],
      },
    },
    company: checkoutCompany(),
    featureUsage: [],
    paymentMethods: [
      cardPaymentMethod({ isDefault: true }),
      cardPaymentMethod({ cardLast4: "1881" }),
    ],
    taxIds: [],
  };
}

/** A checkout priced with every total, a blocking problem and an advisory. */
const checkoutActions = () => ({
  createCheckout: vi.fn(async () => ({
    checkout: checkoutDraft({
      priceSnapshot: priceSnapshot({
        discountAmount: 200,
        isScheduledDowngrade: true,
        optInRequired: true,
        optInText: "I agree to the [terms](https://acme.test/terms).",
        optInTitle: "Terms",
        proration: -100,
        prorationDetail: prorationDetail({
          lines: [
            prorationLine({ amount: -1350, planId: "plan_main" }),
            prorationLine({ amount: 1250, kind: "charge" }),
          ],
        }),
        scheduledChangeTime: daysFromNow(30),
        taxAmount: 50,
        trialEnd: daysFromNow(14),
      }),
      problems: [
        problem(),
        problem({ blocking: false, code: "plan_unavailable" }),
      ],
    }),
  })),
});

/**
 * The checkout on `initial`, once it has priced — or, with the summary held
 * for the payment step, once the Next action has landed in the navigation.
 */
async function checkoutAt(
  props: Partial<React.ComponentProps<typeof Checkout>>,
  data: BillingData = checkoutData(),
  ready = ".schematic-checkout__totals",
) {
  const root = tree(
    <Checkout locale="en-US" open onOpenChange={() => {}} {...props} />,
    data,
    undefined,
    checkoutActions() as never,
  );
  await waitFor(() => expect(root.querySelector(ready)).not.toBeNull());
  return root;
}

/** The payment step with the proration's lines shown. */
async function checkoutWithProrationOpen() {
  const root = await checkoutAt({ steps: { initial: "payment" } });
  fireEvent.click(
    root.querySelector(".schematic-checkout__proration-toggle") as Element,
  );
  return root;
}

/** The payment step with a bundle beside the plan: one-time lines under their caption. */
async function checkoutWithBundle() {
  const data = checkoutData();
  return checkoutAt(
    {
      selection: {
        creditBundles: { [data.catalog?.creditBundles[0]?.id ?? ""]: 1 },
      },
      steps: { initial: "payment" },
    },
    data,
  );
}

async function checkoutUnpaid() {
  const root = tree(
    <Checkout
      locale="en-US"
      open
      steps={{ initial: "payment" }}
      onOpenChange={() => {}}
    />,
    checkoutData(),
    undefined,
    {
      createCheckout: vi.fn(async () => ({
        checkout: checkoutDraft({
          priceSnapshot: priceSnapshot({ paymentMethodRequired: false }),
        }),
      })),
      finalizeCheckout: vi.fn(async () => ({
        paymentFailure: {
          invoiceUrl: "https://invoice.test/in_1",
          message: "Your card was declined.",
        },
      })),
    } as never,
  );
  const pay = await waitFor(() => {
    const button = root.querySelector(
      '[data-testid="schematic-checkout-finalize"]:not(:disabled)',
    );
    expect(button).not.toBeNull();
    return button as Element;
  });
  fireEvent.click(pay);
  await waitFor(() =>
    expect(root.querySelector(".schematic-checkout__unpaid")).not.toBeNull(),
  );
  return root;
}

/** Every checkout render that reaches a selector in the sheet. */
async function everyCheckout() {
  const unpaid = checkoutUnpaid();
  return [
    await checkoutAt({ selection: { planId: "plan_main" } }),
    await checkoutWithProrationOpen(),
    await checkoutAt({ selection: { planId: "plan_trial" } }),
    await checkoutAt(
      { display: { layout: "stacked", summary: "payment" } },
      checkoutData(),
      ".schematic-checkout__nav .schematic-cta",
    ),
    await checkoutAt({ steps: { initial: "autoTopup" } }),
    await checkoutAt({ steps: { initial: "usage", skip: ["autoTopup"] } }),
    await checkoutAt({ steps: { initial: "addOns" } }),
    await checkoutAt({ steps: { initial: "addOnUsage" } }),
    await checkoutAt({ steps: { initial: "credits" } }),
    await checkoutAt({ steps: { initial: "credits" } }, checkoutData(true)),
    await checkoutAt({ steps: { initial: "payment" } }),
    await checkoutAt({
      selection: { promoCode: "SAVE10" },
      steps: { initial: "payment" },
    }),
    // A bundle beside the plan: the one-time lines under their caption.
    await checkoutWithBundle(),
    await checkoutAt({ display: { container: "inline" } }),
    await unpaid,
    tree(<Checkout locale="en-US" open onOpenChange={() => {}} />, {
      ...checkoutData(),
      catalog: catalog({
        capabilities: { badgeVisibility: false, checkout: false },
      }),
    }),
  ];
}

/** Every render that reaches a selector in the sheet. */
async function everyCard() {
  const noUrl = SCENARIOS.pro();
  noUrl.invoices = invoicePage([invoice({ url: null })]);
  const boom = new Error("Boom");
  // The default is expiring; a card is among the others, so a row shows an
  // expiry.
  const everyExpiry = () => ({
    paymentMethods: [
      expiringDefault(),
      ...paymentMethodSet().slice(1),
      cardPaymentMethod({ cardExpMonth: 1, cardExpYear: 2020 }),
    ],
  });

  // First: they wait on a price, and a render made before them would have
  // moved past the state it was staged in by the time they are done.
  const checkouts = await everyCheckout();
  return [
    ...checkouts,
    pricingTableOpen(),
    pricingTableCurrencies(),
    tree(<PricingTable locale="en-US" />, {}, {
      catalog: { isPending: true },
    } as never),
    tree(<PricingTable locale="en-US" />, {}, {
      catalog: { error: boom },
    } as never),
    // An icon set to an emoji renders as text in each element's circle.
    tree(<IncludedFeatures locale="en-US" />, {
      featureUsage: [featureUsage({ featureIcon: "🚀" })],
    }),
    tree(<MeteredFeatures locale="en-US" />, {
      featureUsage: [featureUsage({ featureIcon: "🚀" })],
    }),
    tree(<CreditUsage locale="en-US" />, {
      ...SCENARIOS.credits(),
      creditBalances: SCENARIOS.credits().creditBalances?.map((balance) => ({
        ...balance,
        creditIcon: "🪙",
      })),
    }),
    tree(<CreditUsage locale="en-US" />, {
      ...SCENARIOS.credits(),
      creditBalances: SCENARIOS.credits().creditBalances?.map((balance) => ({
        ...balance,
        remaining: -146,
        grants: [
          creditGrant({
            grantReason: "postpaid_overdraft",
            quantity: 0,
            quantityRemaining: -146,
          }),
        ],
      })),
    }),
    tree(<PaymentMethods locale="en-US" />, everyExpiry()),
    unfold(tree(<PaymentMethods locale="en-US" />, everyExpiry())),
    tree(
      <PaymentMethods locale="en-US" />,
      SCENARIOS.paymentMethodsNoDefault(),
    ),
    tree(<PaymentMethods locale="en-US" />, SCENARIOS.paymentMethodsEmpty()),
    adding(),
    tree(<PaymentMethods locale="en-US" />, {}, {
      paymentMethods: { isPending: true },
    } as never),
    tree(<PaymentMethods locale="en-US" />, {}, {
      paymentMethods: { error: boom },
    } as never),
    tree(<PaymentMethods locale="en-US" />, SCENARIOS.paymentMethods(), {
      paymentMethods: { error: boom },
    } as never),
    await failedWrite(),
    tree(<Invoices limit={1} locale="en-US" />, SCENARIOS.pro()),
    tree(<Invoices collapsible={false} locale="en-US" />, SCENARIOS.pro()),
    tree(<Invoices locale="en-US" />, noUrl),
    tree(<Invoices locale="en-US" />, SCENARIOS.trialing()),
    tree(<Invoices locale="en-US" />, {}, {
      invoices: { isPending: true },
    } as never),
    tree(<Invoices locale="en-US" />, {}, {
      invoices: { error: boom },
    } as never),
    tree(<Invoices locale="en-US" />, SCENARIOS.pro(), {
      invoices: { error: boom },
    } as never),
    tree(
      <IncludedFeatures locale="en-US" showHardLimit />,
      SCENARIOS.featureUsage(),
    ),
    // The tiered row sits past the first four, hidden until See all.
    tree(
      <IncludedFeatures locale="en-US" visibleFeatures={["feat_builds"]} />,
      SCENARIOS.featureUsage(),
    ),
    tree(<IncludedFeatures locale="en-US" />, SCENARIOS.featureUsageEmpty()),
    tree(<IncludedFeatures locale="en-US" />, {}, {
      featureUsage: { isPending: true },
    } as never),
    tree(<IncludedFeatures locale="en-US" />, {}, {
      featureUsage: { error: boom },
    } as never),
    tree(<IncludedFeatures locale="en-US" />, SCENARIOS.featureUsage(), {
      featureUsage: { error: boom },
    } as never),
    tree(
      <MeteredFeatures addMoreUrl="/buy" locale="en-US" showHardLimit />,
      SCENARIOS.featureUsage(),
      undefined,
      undefined,
      { feat_api: featureUserUsage() },
    ),
    tree(<MeteredFeatures locale="en-US" />, {}, {
      featureUsage: { isPending: true },
    } as never),
    tree(<MeteredFeatures locale="en-US" />, {}, {
      featureUsage: { error: boom },
    } as never),
    await creditsOpen(),
    tree(<CreditBundles locale="en-US" />, SCENARIOS.creditBundles()),
    tree(
      <CreditBundles credits={["bcr_none"]} locale="en-US" />,
      SCENARIOS.creditBundles(),
    ),
    tree(<CreditBundles locale="en-US" />, {}, {
      catalog: { isPending: true },
    } as never),
    tree(<CreditBundles locale="en-US" />, {}, {
      catalog: { error: boom },
    } as never),
    tree(<BalanceBadge locale="en-US" />, {
      creditBalances: [creditBalance()],
      spendPolicies: [],
    }),
    tree(<BalanceBadge href="/billing" locale="en-US" />, {
      creditBalances: [creditBalance({ remaining: 0 })],
      spendPolicies: [],
    }),
    tree(<BalanceBadge locale="en-US" onClick={() => {}} />, {
      creditBalances: [creditBalance({ creditId: "bcr_ai" })],
      spendPolicies: [
        spendPolicy({ consumed: 44, scopeType: "company", windowAmount: 50 }),
      ],
    }),
    tree(<BalanceBadge locale="en-US" />, {}),
    tree(
      <Tooltip align="start" autoPosition={false} label="About">
        Details
      </Tooltip>,
      {},
    ),
    tree(
      <Tooltip align="center" autoPosition={false} label="About">
        Details
      </Tooltip>,
      {},
    ),
    tree(<CreditLog locale="en-US" />, SCENARIOS.creditLog()),
    tree(<CreditLog locale="en-US" seeAllUrl="/log" />, SCENARIOS.creditLog()),
    tree(
      <CreditLog locale="en-US" onSeeAll={() => {}} />,
      SCENARIOS.creditLog(),
    ),
    creditLogOpen(),
    tree(<OverageLimit locale="en-US" />, SCENARIOS.overageLimit()),
    overageLimitAt(0),
    overageLimitAt(1720),
    overageLimitAt(2000),
    overageLimitEditing(),
    overageLimitConfirming(),
    overageLimitOff(),
    tree(<OverageLimit locale="en-US" />, {}, {
      creditBalances: { isPending: true },
    } as never),
    tree(<OverageLimit locale="en-US" />, {}, {
      creditBalances: { error: boom },
    } as never),
    ...burndowns(),
    tree(<CreditLog locale="en-US" />, {
      creditLedger: { entries: [] },
    }),
    tree(<CreditLog locale="en-US" />, {}, {
      creditLedger: { isPending: true },
    } as never),
    tree(<CreditLog locale="en-US" />, {}, {
      creditLedger: { error: boom },
    } as never),
    ...(await usageControlsOpen()),
    tree(<UsageControls allowEdit locale="en-US" />, {
      ...SCENARIOS.usageControls(),
      spendPolicies: [],
    }),
    tree(<UsageControls locale="en-US" />, {}, {
      spendPolicies: { isPending: true },
    } as never),
    tree(<UsageControls locale="en-US" />, {}, {
      spendPolicies: { error: boom },
    } as never),
    planManagerOpen(),
    unsubscribeOpen(),
    tree(<PlanManager locale="en-US" />, {}, {
      company: { isPending: true },
    } as never),
    tree(<PlanManager locale="en-US" />, {}, {
      company: { error: boom },
    } as never),
    tree(<CreditUsage locale="en-US" />, {}, {
      creditBalances: { isPending: true },
    } as never),
    tree(<CreditUsage locale="en-US" />, {}, {
      creditBalances: { error: boom },
    } as never),
    tree(
      <div className="schematic-card-group">
        <MeteredFeatures locale="en-US" showHeader />
        <CreditUsage locale="en-US" />
        <PlanManager locale="en-US" />
      </div>,
      {
        ...SCENARIOS.featureUsage(),
        ...SCENARIOS.credits(),
        ...SCENARIOS.planManager(),
      },
    ),
    tree(
      <div className="schematic-card-group">
        <CreditUsage locale="en-US" />
        <UpcomingBill locale="en-US" />
      </div>,
      {},
      {
        creditBalances: { isPending: true },
        upcomingInvoice: { error: boom },
      } as never,
    ),
    tree(<UpcomingBill locale="en-US" />, SCENARIOS.pro()),
    tree(<UpcomingBill locale="en-US" />, SCENARIOS.trialing()),
    tree(<UpcomingBill locale="en-US" />, SCENARIOS.unbilled()),
    tree(<UpcomingBill locale="en-US" />, {}, {
      upcomingInvoice: { isPending: true },
    } as never),
    tree(<UpcomingBill locale="en-US" />, {}, {
      upcomingInvoice: { error: boom },
    } as never),
    tree(<UpcomingBill locale="en-US" />, SCENARIOS.pro(), {
      upcomingInvoice: { error: boom },
    } as never),
  ];
}

describe("the packaged stylesheet", () => {
  test("every rule aimed at a shipped element still matches its markup", async () => {
    const cards = await everyCard();
    const unmatched = shippedSelectors().filter((selector) => {
      // Interaction states and pseudo-elements cannot be staged in a
      // render, and the expanded toggle is the collapsed one with its
      // attribute flipped — or the reverse, for a toggle staged open.
      const probe = selector
        .replace(/:not\(:disabled\)/g, "")
        .replace(/:(hover|focus-visible|focus-within|disabled)/g, "")
        .replace(/::[a-z-]+/g, "")
        .replace(/\[aria-expanded="(true|false)"\]/, "");
      return !cards.some(
        (root) => root.matches(probe) || root.querySelector(probe) !== null,
      );
    });
    expect(unmatched).toEqual([]);
  }, 15_000);

  test("no rule aimed at a shipped element reaches for a tag or a position", () => {
    const reaching = shippedSelectors().filter((selector) =>
      compounds(selector).some((compound) => !compound.includes(".")),
    );
    expect(reaching).toEqual([]);
  });
});

/** A colour written out rather than taken from a token. */
const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

/**
 * The sheet with every `var()` fallback removed. Walks the parens rather
 * than matching them, since fallbacks nest: `var(--x, light-dark(#fff, #000))`.
 */
function withoutFallbacks(css: string): string {
  let out = "";
  for (let i = 0; i < css.length; i += 1) {
    if (!css.startsWith("var(", i)) {
      out += css[i];
      continue;
    }
    let depth = 0;
    let cut = -1;
    let j = i + 3;
    for (; j < css.length; j += 1) {
      const c = css[j];
      if (c === "(") depth += 1;
      else if (c === ")") {
        depth -= 1;
        if (depth === 0) break;
      } else if (c === "," && depth === 1 && cut === -1) cut = j;
    }
    out += cut === -1 ? css.slice(i, j + 1) : `${css.slice(i, cut)})`;
    i = j;
  }
  return out;
}

describe("the palette", () => {
  test("reaches the rules as fallbacks, never as a declaration", () => {
    // See tokens.ts: a `:root` rule would beat a host's layered declarations.
    expect(schematicStylesCss).not.toMatch(/:root/);
    expect(schematicStylesCss.match(/var\(--schematic-[a-z-]+\)/g)).toBeNull();
  });

  test("no rule hard-codes a colour", () => {
    const rules = withoutFallbacks(schematicStylesCss);
    const offenders = rules
      .split("\n")
      .filter(
        (line) => COLOUR_LITERAL.test(line) && !line.trim().startsWith("*"),
      );
    expect(offenders).toEqual([]);
  });

  test("every colour token carries both themes", () => {
    const unthemed = Object.entries(SCHEMATIC_TOKENS)
      .filter(([, value]) => COLOUR_LITERAL.test(value))
      .filter(([, value]) => !value.includes("light-dark("))
      .map(([name]) => name);
    expect(unthemed).toEqual([]);
  });

  test("a token with no entry fails loudly rather than resolving to nothing", () => {
    expect(() =>
      withTokenDefaults("a { color: var(--schematic-nope); }"),
    ).toThrow(/Unknown Schematic token: --schematic-nope/);
  });

  test("a fallback already written by hand is left alone", () => {
    const css = "a { color: var(--schematic-text, red); }";
    expect(withTokenDefaults(css)).toBe(css);
  });
});
