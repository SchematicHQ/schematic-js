import {
  BillingDataProvider,
  type BillingData,
} from "@schematichq/schematic-react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { vi } from "vitest";

import { Checkout } from "./Checkout";
import { Invoices } from "./Invoices";
import { OverageLimit } from "./OverageLimit";
import { PaymentMethods } from "./PaymentMethods";
import { PricingTable } from "./PricingTable";
import { UpcomingBill } from "./UpcomingBill";
import { UsageControls } from "./UsageControls";
import {
  NOW,
  cardPaymentMethod,
  catalogPrice,
  discount,
  invoice,
  invoicePage,
  publicCatalogPlan,
  upcomingInvoice,
} from "./fixtures/builders";
import {
  catalog,
  catalogPlan,
  checkoutDraft,
  companyOn,
  creditBundle,
  priceSnapshot,
  prorationDetail,
  prorationLine,
} from "./fixtures/checkout";
import {
  SCENARIOS,
  paymentMethodSet,
  usageControlsUsers,
} from "./fixtures/scenarios";

/**
 * A host that skips <SchematicStyles /> writes CSS against these class names
 * and data attributes, so they are API. A rename, addition, or removal fails
 * here first, which is the moment to decide whether docs and a major version
 * change with it.
 */
function classNames(root: HTMLElement): string[] {
  const names = new Set<string>();
  for (const node of root.querySelectorAll<HTMLElement>("[class]")) {
    for (const name of node.classList) {
      names.add(name);
    }
  }
  return Array.from(names).sort();
}

function renderInvoices(
  data: BillingData,
  status?: React.ComponentProps<typeof BillingDataProvider>["status"],
) {
  const { container } = render(
    <BillingDataProvider data={data} status={status}>
      <Invoices collapsible limit={1} locale="en-US" />
    </BillingDataProvider>,
  );
  return container.firstElementChild as HTMLElement;
}

function renderUpcomingBill(
  data: BillingData,
  status?: React.ComponentProps<typeof BillingDataProvider>["status"],
) {
  const { container } = render(
    <BillingDataProvider data={data} status={status}>
      <UpcomingBill locale="en-US" />
    </BillingDataProvider>,
  );
  return container.firstElementChild as HTMLElement;
}

function renderPaymentMethods(
  data: BillingData,
  status?: React.ComponentProps<typeof BillingDataProvider>["status"],
  actions?: React.ComponentProps<typeof BillingDataProvider>["actions"],
) {
  const { container } = render(
    <BillingDataProvider actions={actions} data={data} status={status}>
      <PaymentMethods locale="en-US" />
    </BillingDataProvider>,
  );
  return container.firstElementChild as HTMLElement;
}

describe("Invoices markup contract", () => {
  test("the loaded card", () => {
    const root = renderInvoices(SCENARIOS.pro());
    expect(root.className).toBe(
      "schematic-element schematic-card schematic-invoices",
    );
    expect(root).toHaveAttribute("data-state", "ready");
    expect(classNames(root)).toEqual([
      "schematic-chevron",
      "schematic-header",
      "schematic-header__title",
      "schematic-icon",
      "schematic-icon--chevron-down",
      "schematic-invoices__actions",
      "schematic-invoices__amount",
      "schematic-invoices__chevron",
      "schematic-invoices__date",
      "schematic-invoices__link",
      "schematic-invoices__list",
      "schematic-invoices__row",
      "schematic-invoices__see-more",
      "schematic-link-button",
      "schematic-link-button__label",
    ]);
    expect(screen.getByTestId("schematic-invoice")).toBeInTheDocument();
    expect(root.querySelector(".schematic-invoices__see-more")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  test("the empty card", () => {
    const root = renderInvoices(SCENARIOS.trialing());
    expect(root).toHaveAttribute("data-state", "ready");
    expect(classNames(root)).toEqual([
      "schematic-header",
      "schematic-header__title",
      "schematic-invoices__empty",
      "schematic-muted",
    ]);
  });

  test("the credit note, once the list is expanded", () => {
    const root = renderInvoices(SCENARIOS.pro());
    fireEvent.click(screen.getByRole("button", { name: "See more" }));
    expect(classNames(root)).toContain("schematic-invoices__credit");
  });

  test("the pending card keeps the card's own shape", () => {
    const root = renderInvoices({}, { invoices: { isPending: true } });
    expect(root.className).toBe(
      "schematic-element schematic-card schematic-invoices",
    );
    expect(root).toHaveAttribute("data-state", "pending");
    expect(root).toHaveAttribute("aria-busy", "true");
    // No live region; see StatusFrame.
    expect(root).not.toHaveAttribute("role");
    expect(classNames(root)).toEqual([
      "schematic-hidden",
      "schematic-skeleton",
      "schematic-skeleton__cell",
      "schematic-skeleton__heading",
      "schematic-skeleton__row",
    ]);
  });

  test("the pending card promises the columns the list will render", () => {
    const root = renderInvoices({}, { invoices: { isPending: true } });
    // `limit` is 1 here.
    expect(root.querySelectorAll(".schematic-skeleton__row")).toHaveLength(1);
    expect(
      Array.from(
        root.querySelectorAll<HTMLElement>(".schematic-skeleton__cell"),
        (cell) => cell.dataset.column,
      ),
    ).toEqual(["date", "amount"]);
  });

  test("a hidden column is absent from the skeleton too", () => {
    render(
      <BillingDataProvider data={{}} status={{ invoices: { isPending: true } }}>
        <Invoices showAmount={false} showHeader={false} />
      </BillingDataProvider>,
    );
    const pending = screen
      .getByText("Loading invoices")
      .closest("[data-state='pending']") as HTMLElement;
    // The default `limit` of 10 is capped at SKELETON_ROWS.
    const rows = pending.querySelectorAll(".schematic-skeleton__row");
    expect(rows).toHaveLength(4);
    expect(
      Array.from(
        rows[0].querySelectorAll<HTMLElement>(".schematic-skeleton__cell"),
        (cell) => cell.dataset.column,
      ),
    ).toEqual(["date"]);
    expect(pending.querySelector(".schematic-skeleton__heading")).toBeNull();
  });

  test("the failed card", () => {
    const root = renderInvoices({}, { invoices: { error: new Error("Boom") } });
    expect(root.className).toBe(
      "schematic-element schematic-card schematic-invoices",
    );
    expect(root).toHaveAttribute("data-state", "error");
    expect(classNames(root)).toEqual([
      "schematic-cta",
      "schematic-cta--ghost",
      "schematic-cta--small",
      "schematic-error",
      "schematic-status",
      "schematic-status__message",
      "schematic-status__retry",
    ]);
  });

  test("a failure with rows still on screen", () => {
    const root = renderInvoices(SCENARIOS.pro(), {
      invoices: { error: new Error("Boom") },
    });
    expect(root).toHaveAttribute("data-state", "ready");
    expect(classNames(root)).toContain("schematic-status-note");
  });
});

describe("UpcomingBill markup contract", () => {
  test("the loaded card", () => {
    const root = renderUpcomingBill(SCENARIOS.pro());
    expect(root.className).toBe(
      "schematic-element schematic-card schematic-upcoming-bill",
    );
    expect(root).toHaveAttribute("data-state", "ready");
    expect(classNames(root)).toEqual([
      "schematic-chip",
      "schematic-header",
      "schematic-header__title",
      "schematic-row",
      "schematic-row__label",
      "schematic-row__value",
      "schematic-small",
      "schematic-upcoming-bill__amount",
      "schematic-upcoming-bill__balance-applied",
      "schematic-upcoming-bill__balance-remaining",
      "schematic-upcoming-bill__code",
      "schematic-upcoming-bill__discount",
      "schematic-upcoming-bill__discount-row",
      "schematic-upcoming-bill__discount-value",
      "schematic-upcoming-bill__discounts",
      "schematic-upcoming-bill__estimate",
      "schematic-upcoming-bill__rows",
      "schematic-upcoming-bill__total",
    ]);
  });

  test("the card with nothing to bill", () => {
    const root = renderUpcomingBill(SCENARIOS.unbilled());
    expect(root).toHaveAttribute("data-state", "ready");
    expect(classNames(root)).toEqual([
      "schematic-muted",
      "schematic-upcoming-bill__empty",
    ]);
  });

  test("a bill with no balance or discounts drops the rows block", () => {
    const root = renderUpcomingBill(SCENARIOS.trialing());
    expect(classNames(root)).not.toContain("schematic-upcoming-bill__rows");
  });

  test("a bill with no due date drops the header", () => {
    const root = renderUpcomingBill({
      upcomingInvoice: upcomingInvoice({ dueDate: null }),
    });
    expect(classNames(root)).not.toContain("schematic-header");
  });

  test("the pending card keeps the card's own shape", () => {
    const root = renderUpcomingBill(
      {},
      { upcomingInvoice: { isPending: true } },
    );
    expect(root.className).toBe(
      "schematic-element schematic-card schematic-upcoming-bill",
    );
    expect(root).toHaveAttribute("data-state", "pending");
    expect(root).toHaveAttribute("aria-busy", "true");
    expect(root).not.toHaveAttribute("role");
    expect(classNames(root)).toEqual([
      "schematic-hidden",
      "schematic-skeleton",
      "schematic-skeleton__cell",
      "schematic-skeleton__heading",
      "schematic-skeleton__row",
    ]);
    expect(
      Array.from(
        root.querySelectorAll<HTMLElement>(".schematic-skeleton__cell"),
        (cell) => cell.dataset.column,
      ),
    ).toEqual(["amount", "row"]);
  });

  test("the failed card", () => {
    const root = renderUpcomingBill(
      {},
      { upcomingInvoice: { error: new Error("Boom") } },
    );
    expect(root.className).toBe(
      "schematic-element schematic-card schematic-upcoming-bill",
    );
    expect(root).toHaveAttribute("data-state", "error");
    expect(classNames(root)).toEqual([
      "schematic-cta",
      "schematic-cta--ghost",
      "schematic-cta--small",
      "schematic-error",
      "schematic-status",
      "schematic-status__message",
      "schematic-status__retry",
    ]);
  });

  test("a failure with the bill still on screen", () => {
    const root = renderUpcomingBill(SCENARIOS.pro(), {
      upcomingInvoice: { error: new Error("Boom") },
    });
    expect(root).toHaveAttribute("data-state", "ready");
    expect(classNames(root)).toContain("schematic-status-note");
  });
});

describe("PaymentMethods markup contract", () => {
  beforeEach(() => {
    // Expiry is judged against the clock; the fixtures are dated from NOW.
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("the loaded card: the default method as a pill, with Edit", () => {
    const root = renderPaymentMethods(SCENARIOS.paymentMethods());
    expect(root.className).toBe(
      "schematic-element schematic-card schematic-payment-methods",
    );
    expect(root).toHaveAttribute("data-state", "ready");
    expect(classNames(root)).toEqual([
      "schematic-header",
      "schematic-header__title",
      "schematic-icon",
      "schematic-icon--visa",
      "schematic-link-button",
      "schematic-payment-methods__current",
      "schematic-payment-methods__edit",
      "schematic-payment-methods__icon",
      "schematic-payment-methods__label",
      "schematic-payment-methods__last4",
      "schematic-payment-methods__method",
    ]);
    const method = root.querySelector<HTMLElement>(
      ".schematic-payment-methods__method",
    );
    expect(method?.dataset).toMatchObject({ brand: "visa", kind: "card" });
    expect(screen.getByTestId("schematic-payment-method-current")).toBe(
      root.querySelector(".schematic-payment-methods__current"),
    );
    expect(root.querySelector("dialog")).toBeNull();
  });

  test("the card with a default card about to expire", () => {
    const root = renderPaymentMethods({
      paymentMethods: [
        cardPaymentMethod({
          isDefault: true,
          cardExpMonth: 10,
          cardExpYear: 2026,
        }),
      ],
    });
    expect(classNames(root)).toEqual(
      expect.arrayContaining([
        "schematic-small",
        "schematic-payment-methods__expiry-warning",
      ]),
    );
    expect(
      root.querySelector(".schematic-payment-methods__expiry-warning"),
    ).toHaveAttribute("data-expiry", "soon");
  });

  test("the empty card", () => {
    const root = renderPaymentMethods(SCENARIOS.paymentMethodsEmpty());
    expect(root).toHaveAttribute("data-state", "ready");
    expect(classNames(root)).toEqual([
      "schematic-header",
      "schematic-header__title",
      "schematic-link-button",
      "schematic-payment-methods__current",
      "schematic-payment-methods__edit",
      "schematic-payment-methods__empty",
    ]);
  });

  test("the card with no default reads as empty, whatever is on file", () => {
    const root = renderPaymentMethods(SCENARIOS.paymentMethodsNoDefault());
    const names = classNames(root);
    expect(names).toContain("schematic-payment-methods__empty");
    expect(names).not.toContain("schematic-payment-methods__method");
  });

  test("the dialog, with the other methods unfolded", () => {
    const root = renderPaymentMethods({
      paymentMethods: [
        ...paymentMethodSet(),
        cardPaymentMethod({ cardLast4: "1881" }),
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Choose different payment method" }),
    );
    const dialog = root.querySelector("dialog") as HTMLElement;
    expect(dialog.className).toBe(
      "schematic-dialog schematic-payment-methods__dialog",
    );
    expect(dialog).toHaveAttribute("open");
    expect(classNames(dialog)).toEqual([
      "schematic-chevron",
      "schematic-cta",
      "schematic-dialog__body",
      "schematic-dialog__close",
      "schematic-dialog__header",
      "schematic-dialog__title",
      "schematic-header",
      "schematic-header__title",
      "schematic-icon",
      "schematic-icon--bank",
      "schematic-icon--chevron-up",
      "schematic-icon--close",
      "schematic-icon--link",
      "schematic-icon--visa",
      "schematic-link-button",
      "schematic-payment-methods__add-new",
      "schematic-payment-methods__chevron",
      "schematic-payment-methods__choose",
      "schematic-payment-methods__choose-label",
      "schematic-payment-methods__current",
      "schematic-payment-methods__expires",
      "schematic-payment-methods__icon",
      "schematic-payment-methods__label",
      "schematic-payment-methods__last4",
      "schematic-payment-methods__list",
      "schematic-payment-methods__method",
      "schematic-payment-methods__remove",
      "schematic-payment-methods__remove-current",
      "schematic-payment-methods__row",
      "schematic-payment-methods__set-default",
    ]);
    const rows = dialog.querySelectorAll<HTMLElement>(
      ".schematic-payment-methods__row",
    );
    expect(rows).toHaveLength(3);
    expect(rows[0].dataset).toMatchObject({
      brand: "us_bank_account",
      kind: "bank",
    });
    expect(rows[1].dataset).toMatchObject({ brand: "link", kind: "wallet" });
    expect(rows[2].dataset).toMatchObject({ brand: "visa", kind: "card" });
    expect(screen.getAllByTestId("schematic-payment-method")[0]).toBe(rows[0]);
    expect(
      dialog.querySelector(".schematic-payment-methods__choose"),
    ).toHaveAttribute("aria-expanded", "true");
  });

  test("the dialog on the form, whose place is held while it loads", () => {
    const root = renderPaymentMethods(SCENARIOS.paymentMethodsEmpty());
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    const dialog = root.querySelector("dialog") as HTMLElement;
    expect(classNames(dialog)).toEqual([
      "schematic-dialog__body",
      "schematic-dialog__close",
      "schematic-dialog__header",
      "schematic-dialog__title",
      "schematic-hidden",
      "schematic-icon",
      "schematic-icon--close",
      "schematic-payment-methods__form",
      "schematic-skeleton",
      "schematic-skeleton__cell",
      "schematic-skeleton__row",
    ]);
    expect(
      dialog.querySelector(".schematic-payment-methods__form"),
    ).toHaveAttribute("data-state", "pending");
  });

  test("the pending card keeps the card's own shape", () => {
    const root = renderPaymentMethods(
      {},
      { paymentMethods: { isPending: true } },
    );
    expect(root.className).toBe(
      "schematic-element schematic-card schematic-payment-methods",
    );
    expect(root).toHaveAttribute("data-state", "pending");
    expect(root).toHaveAttribute("aria-busy", "true");
    expect(root).not.toHaveAttribute("role");
    expect(classNames(root)).toEqual([
      "schematic-hidden",
      "schematic-skeleton",
      "schematic-skeleton__cell",
      "schematic-skeleton__heading",
      "schematic-skeleton__row",
    ]);
    expect(
      Array.from(
        root.querySelectorAll<HTMLElement>(".schematic-skeleton__cell"),
        (cell) => cell.dataset.column,
      ),
    ).toEqual(["method", "action"]);
  });

  test("the failed card", () => {
    const root = renderPaymentMethods(
      {},
      { paymentMethods: { error: new Error("Boom") } },
    );
    expect(root.className).toBe(
      "schematic-element schematic-card schematic-payment-methods",
    );
    expect(root).toHaveAttribute("data-state", "error");
    expect(classNames(root)).toEqual([
      "schematic-cta",
      "schematic-cta--ghost",
      "schematic-cta--small",
      "schematic-error",
      "schematic-status",
      "schematic-status__message",
      "schematic-status__retry",
    ]);
  });

  test("a failure with rows still on screen", () => {
    const root = renderPaymentMethods(SCENARIOS.paymentMethods(), {
      paymentMethods: { error: new Error("Boom") },
    });
    expect(root).toHaveAttribute("data-state", "ready");
    expect(classNames(root)).toContain("schematic-status-note");
  });

  test("a failed write, reported at the foot of the dialog", async () => {
    const root = renderPaymentMethods(SCENARIOS.paymentMethods(), undefined, {
      setDefaultPaymentMethod: vi.fn().mockRejectedValue(new Error("Nope")),
    });
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Choose different payment method" }),
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Set default" })[0]);
    await waitFor(() =>
      expect(classNames(root)).toContain("schematic-payment-methods__error"),
    );
    expect(classNames(root)).toEqual(
      expect.arrayContaining([
        "schematic-error",
        "schematic-status-note",
        "schematic-payment-methods__error",
        "schematic-payment-methods__error-message",
        "schematic-payment-methods__error-retry",
      ]),
    );
    expect(root).toHaveAttribute("data-state", "ready");
  });
});

/** The public table priced in two currencies, so the picker shows. */
function twoCurrencies(): BillingData {
  return {
    publicCatalog: {
      ...SCENARIOS.pricingTablePublic().publicCatalog!,
      plans: [
        publicCatalogPlan({
          currencyPrices: [
            { currency: "usd", monthlyPrice: catalogPrice() },
            {
              currency: "eur",
              monthlyPrice: catalogPrice({ currency: "eur" }),
            },
          ],
        }),
      ],
    },
  };
}

/**
 * Every node an element renders carries a class, so a host's CSS never has
 * to reach by tag or position and never breaks when a node moves.
 */
function unclassed(root: HTMLElement): string[] {
  const nodes = [root, ...root.querySelectorAll<HTMLElement>("*")];
  return nodes
    .filter(
      (node) =>
        !Array.from(node.classList).some((name) =>
          name.startsWith("schematic-"),
        ),
    )
    .map((node) => `${node.tagName.toLowerCase()}.${node.className}`);
}

describe("every node carries a schematic class", () => {
  const pending = { isPending: true };
  const failed = { error: new Error("Boom") };

  test.each([
    ["loaded", SCENARIOS.pro(), undefined],
    ["empty", SCENARIOS.trialing(), undefined],
    ["pending", {}, { invoices: pending }],
    ["failed", {}, { invoices: failed }],
    ["failed with rows on screen", SCENARIOS.pro(), { invoices: failed }],
  ] as const)("Invoices, %s", (_state, data, status) => {
    expect(unclassed(renderInvoices(data, status))).toEqual([]);
  });

  test("Invoices, a row whose invoice has no hosted URL", () => {
    const data = SCENARIOS.pro();
    data.invoices = invoicePage([invoice({ url: null })]);
    expect(unclassed(renderInvoices(data))).toEqual([]);
  });

  test("Invoices, expanded past the collapsed rows", () => {
    const root = renderInvoices(SCENARIOS.pro());
    fireEvent.click(screen.getByRole("button", { name: "See more" }));
    expect(unclassed(root)).toEqual([]);
  });

  test.each([
    ["loaded", SCENARIOS.pro(), undefined],
    ["loaded, nothing to bill", SCENARIOS.unbilled(), undefined],
    ["loaded, no balance or discounts", SCENARIOS.trialing(), undefined],
    ["pending", {}, { upcomingInvoice: pending }],
    ["failed", {}, { upcomingInvoice: failed }],
    [
      "failed with the bill on screen",
      SCENARIOS.pro(),
      { upcomingInvoice: failed },
    ],
  ] as const)("UpcomingBill, %s", (_state, data, status) => {
    expect(unclassed(renderUpcomingBill(data, status))).toEqual([]);
  });

  test("UpcomingBill, a coupon with no promo code", () => {
    const root = renderUpcomingBill({
      upcomingInvoice: upcomingInvoice({
        discounts: [discount({ customerFacingCode: null })],
      }),
    });
    expect(unclassed(root)).toEqual([]);
  });

  test.each([
    ["loaded", SCENARIOS.paymentMethods(), undefined],
    ["loaded, no default", SCENARIOS.paymentMethodsNoDefault(), undefined],
    ["empty", SCENARIOS.paymentMethodsEmpty(), undefined],
    ["pending", {}, { paymentMethods: pending }],
    ["failed", {}, { paymentMethods: failed }],
    [
      "failed with rows on screen",
      SCENARIOS.paymentMethods(),
      { paymentMethods: failed },
    ],
  ] as const)("PaymentMethods, %s", (_state, data, status) => {
    expect(unclassed(renderPaymentMethods(data, status))).toEqual([]);
  });

  test("PaymentMethods, the dialog with the other methods unfolded", () => {
    const root = renderPaymentMethods({
      paymentMethods: [
        ...paymentMethodSet(),
        cardPaymentMethod({ cardLast4: "1881" }),
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Choose different payment method" }),
    );
    expect(unclassed(root)).toEqual([]);
  });

  test("PaymentMethods, the dialog on the form", () => {
    const root = renderPaymentMethods(SCENARIOS.paymentMethodsEmpty());
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(unclassed(root)).toEqual([]);
  });

  test("PaymentMethods, a failed write", async () => {
    const root = renderPaymentMethods(SCENARIOS.paymentMethods(), undefined, {
      removePaymentMethod: vi.fn().mockRejectedValue(new Error("Nope")),
    });
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Choose different payment method" }),
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]);
    await screen.findByRole("alert");
    expect(unclassed(root)).toEqual([]);
  });

  test.each([
    ["loaded", SCENARIOS.overageLimit(), undefined],
    ["pending", {}, { creditBalances: pending }],
    ["failed", {}, { creditBalances: failed }],
  ] as const)("OverageLimit, %s", (_state, data, status) => {
    const { container } = render(
      <BillingDataProvider data={data} status={status}>
        <OverageLimit locale="en-US" />
      </BillingDataProvider>,
    );
    expect(unclassed(container.firstElementChild as HTMLElement)).toEqual([]);
  });

  test("OverageLimit, the form holding a value it refuses", () => {
    const { container } = render(
      <BillingDataProvider
        actions={{
          resetCreditOverdraft: async () => {},
          updateCreditOverdraft: async () => {},
        }}
        data={SCENARIOS.overageLimit()}
      >
        <OverageLimit locale="en-US" />
      </BillingDataProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Limit" }), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(unclassed(container.firstElementChild as HTMLElement)).toEqual([]);
  });

  test.each([
    ["loaded", SCENARIOS.usageControls(), undefined],
    ["pending", {}, { spendPolicies: pending }],
    ["failed", {}, { spendPolicies: failed }],
  ] as const)("UsageControls, %s", (_state, data, status) => {
    const { container } = render(
      <BillingDataProvider data={data} status={status}>
        <UsageControls allowEdit locale="en-US" />
      </BillingDataProvider>,
    );
    expect(unclassed(container.firstElementChild as HTMLElement)).toEqual([]);
  });

  test("UsageControls, the add dialog on a person after a failed save", async () => {
    render(
      <BillingDataProvider
        actions={{
          createSpendPolicy: async () => {
            throw new Error("Boom");
          },
        }}
        creditUserUsage={usageControlsUsers()}
        data={SCENARIOS.usageControls()}
      >
        <UsageControls allowEdit locale="en-US" />
      </BillingDataProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add a policy" }));
    const dialog = document.querySelector("dialog") as HTMLDialogElement;
    fireEvent.change(within(dialog).getByLabelText("Amount (AI credits)"), {
      target: { value: "5" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await within(dialog).findByRole("alert");
    fireEvent.click(within(dialog).getByRole("button", { name: "One person" }));
    expect(unclassed(dialog)).toEqual([]);
  });

  test("UsageControls, the edit dialog confirming a remove", () => {
    render(
      <BillingDataProvider
        actions={{ removeSpendPolicy: async () => {} }}
        data={SCENARIOS.usageControls()}
      >
        <UsageControls allowEdit locale="en-US" />
      </BillingDataProvider>,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Edit limit for Cy: 25 AI credits per use",
      }),
    );
    const dialog = document.querySelector("dialog") as HTMLDialogElement;
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    expect(dialog).toHaveTextContent("Remove this limit?");
    expect(unclassed(dialog)).toEqual([]);
  });

  test.each([
    ["company, unfolded", SCENARIOS.pricingTable(), undefined],
    ["public", SCENARIOS.pricingTablePublic(), undefined],
    ["public, in two currencies", twoCurrencies(), undefined],
    ["pending", {}, { catalog: pending }],
    ["failed", {}, { catalog: failed }],
  ] as const)("PricingTable, %s", (_state, data, status) => {
    const { container } = render(
      <BillingDataProvider data={data} status={status}>
        <PricingTable
          locale="en-US"
          showFeatureDescriptions
          showHardLimit
          onSelectPlan={() => {}}
        />
      </BillingDataProvider>,
    );
    const root = container.firstElementChild as HTMLElement;
    for (const button of Array.from(
      root.querySelectorAll(".schematic-plan-card__show-all"),
    )) {
      fireEvent.click(button);
    }
    expect(unclassed(root)).toEqual([]);
  });
});

/**
 * The checkout on `initial`, once it has priced — or, with the summary held
 * for the payment step, once its Next action has landed in the navigation.
 */
const contractStarter = catalogPlan({ current: true, name: "Starter" });
const contractPro = catalogPlan({ name: "Pro" });

async function renderCheckout(
  initial: "plan" | "payment",
  display: React.ComponentProps<typeof Checkout>["display"] = undefined,
  checkout = checkoutDraft(),
  props: Partial<React.ComponentProps<typeof Checkout>> = {},
  data: Partial<BillingData> = {},
  actions: React.ComponentProps<typeof BillingDataProvider>["actions"] = {},
) {
  const starter = contractStarter;
  const { container } = render(
    <BillingDataProvider
      actions={{
        createCheckout: vi.fn(async () => ({ checkout })),
        ...actions,
      }}
      data={{
        catalog: catalog({ plans: [starter, contractPro] }),
        company: companyOn(starter),
        featureUsage: [],
        paymentMethods: [cardPaymentMethod({ isDefault: true })],
        ...data,
      }}
    >
      <Checkout
        display={display}
        locale="en-US"
        open
        steps={{ initial }}
        onOpenChange={() => {}}
        {...props}
      />
    </BillingDataProvider>,
  );
  const root = container.firstElementChild as HTMLElement;
  const ready =
    display?.summary === "payment" && initial !== "payment"
      ? ".schematic-checkout__nav .schematic-cta"
      : ".schematic-checkout__totals";
  await waitFor(() => expect(root.querySelector(ready)).not.toBeNull());
  return root;
}

describe("Checkout markup contract", () => {
  test("the root, stacked", async () => {
    const root = await renderCheckout("plan", { layout: "stacked" });
    expect(root.className).toBe(
      "schematic-dialog schematic-checkout schematic-checkout--stacked",
    );
  });

  test("the root, in the page", async () => {
    const root = await renderCheckout("plan", { container: "inline" });
    expect(root.tagName).toBe("SECTION");
    expect(root.className).toBe(
      "schematic-checkout schematic-checkout--inline",
    );
    // The dialog's header and body, without its close control.
    expect(classNames(root)).toEqual([
      "schematic-badge",
      "schematic-checkout__action",
      "schematic-checkout__card",
      "schematic-checkout__card-badges",
      "schematic-checkout__card-name",
      "schematic-checkout__card-period",
      "schematic-checkout__card-price",
      "schematic-checkout__cards",
      "schematic-checkout__controls",
      "schematic-checkout__disclaimer",
      "schematic-checkout__frame",
      "schematic-checkout__heading",
      "schematic-checkout__layout",
      "schematic-checkout__line",
      "schematic-checkout__line-amount",
      "schematic-checkout__lines",
      "schematic-checkout__main",
      "schematic-checkout__savings",
      "schematic-checkout__section",
      "schematic-checkout__step",
      "schematic-checkout__step-link",
      "schematic-checkout__stepper",
      "schematic-checkout__summary",
      "schematic-checkout__summary-title",
      "schematic-checkout__total",
      "schematic-checkout__total--due",
      "schematic-checkout__total-amount",
      "schematic-checkout__totals",
      "schematic-cta",
      "schematic-cta--outline",
      "schematic-cta--small",
      "schematic-dialog__body",
      "schematic-dialog__header",
      "schematic-dialog__title",
      "schematic-element",
      "schematic-toggle",
      "schematic-toggle__option",
    ]);
  });

  test("the plan step with the summary held for payment", async () => {
    const root = await renderCheckout("plan", { summary: "payment" });
    expect(root.querySelector(".schematic-checkout__layout")).toHaveAttribute(
      "data-summary",
      "payment",
    );
    expect(classNames(root)).toEqual([
      "schematic-badge",
      "schematic-checkout__card",
      "schematic-checkout__card-badges",
      "schematic-checkout__card-name",
      "schematic-checkout__card-period",
      "schematic-checkout__card-price",
      "schematic-checkout__cards",
      "schematic-checkout__controls",
      "schematic-checkout__frame",
      "schematic-checkout__heading",
      "schematic-checkout__layout",
      "schematic-checkout__main",
      "schematic-checkout__nav",
      "schematic-checkout__savings",
      "schematic-checkout__section",
      "schematic-checkout__step",
      "schematic-checkout__step-link",
      "schematic-checkout__stepper",
      "schematic-cta",
      "schematic-cta--outline",
      "schematic-cta--small",
      "schematic-dialog__body",
      "schematic-dialog__close",
      "schematic-dialog__header",
      "schematic-dialog__title",
      "schematic-element",
      "schematic-icon",
      "schematic-icon--close",
      "schematic-toggle",
      "schematic-toggle__option",
    ]);
  });

  test("the plan step, priced", async () => {
    const root = await renderCheckout("plan");
    expect(root.className).toBe("schematic-dialog schematic-checkout");
    expect(root.querySelector(".schematic-checkout__layout")).toHaveAttribute(
      "data-step",
      "plan",
    );
    expect(classNames(root)).toEqual([
      "schematic-badge",
      "schematic-checkout__action",
      "schematic-checkout__card",
      "schematic-checkout__card-badges",
      "schematic-checkout__card-name",
      "schematic-checkout__card-period",
      "schematic-checkout__card-price",
      "schematic-checkout__cards",
      "schematic-checkout__controls",
      "schematic-checkout__disclaimer",
      "schematic-checkout__frame",
      "schematic-checkout__heading",
      "schematic-checkout__layout",
      "schematic-checkout__line",
      "schematic-checkout__line-amount",
      "schematic-checkout__lines",
      "schematic-checkout__main",
      "schematic-checkout__savings",
      "schematic-checkout__section",
      "schematic-checkout__step",
      "schematic-checkout__step-link",
      "schematic-checkout__stepper",
      "schematic-checkout__summary",
      "schematic-checkout__summary-title",
      "schematic-checkout__total",
      "schematic-checkout__total--due",
      "schematic-checkout__total-amount",
      "schematic-checkout__totals",
      "schematic-cta",
      "schematic-cta--outline",
      "schematic-cta--small",
      "schematic-dialog__body",
      "schematic-dialog__close",
      "schematic-dialog__header",
      "schematic-dialog__title",
      "schematic-element",
      "schematic-icon",
      "schematic-icon--close",
      "schematic-toggle",
      "schematic-toggle__option",
    ]);
  });

  test("the payment step with the card on file", async () => {
    const root = await renderCheckout("payment");
    expect(classNames(root)).toEqual([
      "schematic-checkout__action",
      "schematic-checkout__disclaimer",
      "schematic-checkout__field",
      "schematic-checkout__field-label",
      "schematic-checkout__frame",
      "schematic-checkout__heading",
      "schematic-checkout__inline",
      "schematic-checkout__input",
      "schematic-checkout__layout",
      "schematic-checkout__line",
      "schematic-checkout__line-amount",
      "schematic-checkout__lines",
      "schematic-checkout__main",
      "schematic-checkout__nav",
      "schematic-checkout__section",
      "schematic-checkout__section-title",
      "schematic-checkout__step",
      "schematic-checkout__step-link",
      "schematic-checkout__stepper",
      "schematic-checkout__summary",
      "schematic-checkout__summary-title",
      "schematic-checkout__total",
      "schematic-checkout__total--due",
      "schematic-checkout__total-amount",
      "schematic-checkout__totals",
      "schematic-cta",
      "schematic-cta--outline",
      "schematic-cta--small",
      "schematic-dialog__body",
      "schematic-dialog__close",
      "schematic-dialog__header",
      "schematic-dialog__title",
      "schematic-element",
      "schematic-icon",
      "schematic-icon--close",
      "schematic-icon--visa",
      "schematic-link-button",
      "schematic-payment-methods__current",
      "schematic-payment-methods__icon",
      "schematic-payment-methods__label",
      "schematic-payment-methods__last4",
      "schematic-payment-methods__method",
    ]);
  });

  test("the payment step with other methods on file", async () => {
    const root = await renderCheckout(
      "payment",
      undefined,
      checkoutDraft(),
      {},
      {
        paymentMethods: [
          cardPaymentMethod({ isDefault: true }),
          cardPaymentMethod({ cardLast4: "1881" }),
        ],
      },
    );
    expect(classNames(root)).toEqual([
      "schematic-checkout__action",
      "schematic-checkout__disclaimer",
      "schematic-checkout__field",
      "schematic-checkout__field-label",
      "schematic-checkout__frame",
      "schematic-checkout__heading",
      "schematic-checkout__inline",
      "schematic-checkout__input",
      "schematic-checkout__layout",
      "schematic-checkout__line",
      "schematic-checkout__line-amount",
      "schematic-checkout__lines",
      "schematic-checkout__main",
      "schematic-checkout__methods",
      "schematic-checkout__nav",
      "schematic-checkout__section",
      "schematic-checkout__section-title",
      "schematic-checkout__step",
      "schematic-checkout__step-link",
      "schematic-checkout__stepper",
      "schematic-checkout__summary",
      "schematic-checkout__summary-title",
      "schematic-checkout__total",
      "schematic-checkout__total--due",
      "schematic-checkout__total-amount",
      "schematic-checkout__totals",
      "schematic-checkout__use-method",
      "schematic-cta",
      "schematic-cta--outline",
      "schematic-cta--small",
      "schematic-dialog__body",
      "schematic-dialog__close",
      "schematic-dialog__header",
      "schematic-dialog__title",
      "schematic-element",
      "schematic-icon",
      "schematic-icon--close",
      "schematic-icon--visa",
      "schematic-link-button",
      "schematic-payment-methods__current",
      "schematic-payment-methods__icon",
      "schematic-payment-methods__label",
      "schematic-payment-methods__last4",
      "schematic-payment-methods__list",
      "schematic-payment-methods__method",
      "schematic-payment-methods__row",
    ]);
  });

  test("the payment step with a prorated change", async () => {
    const root = await renderCheckout(
      "payment",
      undefined,
      checkoutDraft({
        priceSnapshot: priceSnapshot({
          proration: 1250,
          prorationDetail: prorationDetail({
            lines: [
              prorationLine({ planId: contractStarter.id }),
              prorationLine({
                amount: 2500,
                kind: "charge",
                planId: contractPro.id,
              }),
            ],
          }),
        }),
      }),
    );
    fireEvent.click(
      root.querySelector(".schematic-checkout__proration-toggle") as Element,
    );
    expect(classNames(root)).toEqual([
      "schematic-checkout__action",
      "schematic-checkout__disclaimer",
      "schematic-checkout__field",
      "schematic-checkout__field-label",
      "schematic-checkout__frame",
      "schematic-checkout__heading",
      "schematic-checkout__inline",
      "schematic-checkout__input",
      "schematic-checkout__layout",
      "schematic-checkout__line",
      "schematic-checkout__line-amount",
      "schematic-checkout__lines",
      "schematic-checkout__main",
      "schematic-checkout__nav",
      "schematic-checkout__proration",
      "schematic-checkout__proration-line",
      "schematic-checkout__proration-period",
      "schematic-checkout__proration-toggle",
      "schematic-checkout__section",
      "schematic-checkout__section-title",
      "schematic-checkout__step",
      "schematic-checkout__step-link",
      "schematic-checkout__stepper",
      "schematic-checkout__summary",
      "schematic-checkout__summary-title",
      "schematic-checkout__total",
      "schematic-checkout__total--due",
      "schematic-checkout__total--proration",
      "schematic-checkout__total-amount",
      "schematic-checkout__totals",
      "schematic-chevron",
      "schematic-cta",
      "schematic-cta--outline",
      "schematic-cta--small",
      "schematic-dialog__body",
      "schematic-dialog__close",
      "schematic-dialog__header",
      "schematic-dialog__title",
      "schematic-element",
      "schematic-icon",
      "schematic-icon--chevron-up",
      "schematic-icon--close",
      "schematic-icon--visa",
      "schematic-link-button",
      "schematic-link-button__label",
      "schematic-payment-methods__current",
      "schematic-payment-methods__icon",
      "schematic-payment-methods__label",
      "schematic-payment-methods__last4",
      "schematic-payment-methods__method",
    ]);
  });

  test("a change that applied unpaid", async () => {
    const root = await renderCheckout(
      "payment",
      undefined,
      checkoutDraft(),
      {},
      {},
      {
        finalizeCheckout: vi.fn(async () => ({
          paymentFailure: {
            invoiceUrl: "https://invoice.test/in_1",
            message: "Your card was declined.",
          },
        })) as never,
      },
    );
    const pay = screen.getByTestId("schematic-checkout-finalize");
    await waitFor(() => expect(pay).toBeEnabled());
    fireEvent.click(pay);
    await waitFor(() =>
      expect(root.querySelector(".schematic-checkout__unpaid")).not.toBeNull(),
    );
    expect(classNames(root)).toEqual([
      "schematic-checkout__frame",
      "schematic-checkout__pay-invoice",
      "schematic-checkout__unpaid",
      "schematic-checkout__unpaid-actions",
      "schematic-cta",
      "schematic-cta--outline",
      "schematic-dialog__body",
      "schematic-dialog__close",
      "schematic-dialog__header",
      "schematic-dialog__title",
      "schematic-element",
      "schematic-icon",
      "schematic-icon--close",
      "schematic-notice",
      "schematic-notice--warning",
    ]);
  });

  test("the payment step with a one-time purchase beside the plan", async () => {
    const bundle = creditBundle();
    const root = await renderCheckout(
      "payment",
      undefined,
      checkoutDraft(),
      { selection: { creditBundles: { [bundle.id]: 1 } } },
      {
        catalog: catalog({
          creditBundles: [bundle],
          plans: [contractStarter, contractPro],
        }),
      },
    );
    expect(classNames(root)).toEqual([
      "schematic-checkout__action",
      "schematic-checkout__disclaimer",
      "schematic-checkout__field",
      "schematic-checkout__field-label",
      "schematic-checkout__frame",
      "schematic-checkout__heading",
      "schematic-checkout__inline",
      "schematic-checkout__input",
      "schematic-checkout__layout",
      "schematic-checkout__line",
      "schematic-checkout__line--one-time",
      "schematic-checkout__line-amount",
      "schematic-checkout__lines",
      "schematic-checkout__lines--one-time",
      "schematic-checkout__lines-caption",
      "schematic-checkout__main",
      "schematic-checkout__nav",
      "schematic-checkout__section",
      "schematic-checkout__section-title",
      "schematic-checkout__step",
      "schematic-checkout__step-link",
      "schematic-checkout__stepper",
      "schematic-checkout__summary",
      "schematic-checkout__summary-title",
      "schematic-checkout__total",
      "schematic-checkout__total--due",
      "schematic-checkout__total-amount",
      "schematic-checkout__totals",
      "schematic-cta",
      "schematic-cta--outline",
      "schematic-cta--small",
      "schematic-dialog__body",
      "schematic-dialog__close",
      "schematic-dialog__header",
      "schematic-dialog__title",
      "schematic-element",
      "schematic-icon",
      "schematic-icon--close",
      "schematic-icon--visa",
      "schematic-link-button",
      "schematic-payment-methods__current",
      "schematic-payment-methods__icon",
      "schematic-payment-methods__label",
      "schematic-payment-methods__last4",
      "schematic-payment-methods__method",
    ]);
  });
});
