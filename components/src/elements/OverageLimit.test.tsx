import { SchematicApiError } from "@schematichq/schematic-js";
import {
  BillingDataProvider,
  type BillingActions,
  type BillingData,
  type CreditOverdraft,
} from "@schematichq/schematic-react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { vi } from "vitest";

import { OverageLimit, type OverageLimitProps } from "./OverageLimit";
import { creditBalance, creditOverdraft } from "./fixtures/builders";
import { SCENARIOS } from "./fixtures/scenarios";

const L = "en-US";

function balances(
  fields: Partial<CreditOverdraft> = {},
  resetsAt: Date | undefined = undefined,
): BillingData {
  return {
    creditBalances: [
      creditBalance({
        creditId: "bcr_ai",
        overdraft: creditOverdraft(fields),
        resetsAt,
      }),
      creditBalance({ creditId: "bcr_export", creditName: "Export credit" }),
    ],
  };
}

function renderCard(
  data: BillingData = SCENARIOS.overageLimit(),
  props: OverageLimitProps = {},
  handlers: {
    actions?: Partial<BillingActions>;
    onRefetch?: React.ComponentProps<typeof BillingDataProvider>["onRefetch"];
    status?: React.ComponentProps<typeof BillingDataProvider>["status"];
  } = {},
) {
  return render(
    <BillingDataProvider
      actions={{
        resetCreditOverdraft: vi.fn(async () => {}),
        updateCreditOverdraft: vi.fn(async () => {}),
        ...handlers.actions,
      }}
      data={data}
      status={handlers.status}
      onRefetch={handlers.onRefetch}
    >
      <OverageLimit locale={L} {...props} />
    </BillingDataProvider>,
  );
}

const card = () =>
  screen
    .getByRole("heading", { name: "Overages" })
    .closest(".schematic-overage-limit") as HTMLElement;

describe("OverageLimit", () => {
  test("says it is loading, in a skeleton", () => {
    const { container } = renderCard({});
    expect(
      screen.getByText("Loading your overage limit").closest("[data-state]"),
    ).toHaveAttribute("data-state", "pending");
    expect(
      container.querySelectorAll(".schematic-skeleton__row").length,
    ).toBeGreaterThan(0);
  });

  test("the plan's default, with no extra usage", () => {
    renderCard(balances());
    expect(
      screen.getByRole("heading", { level: 2, name: "Overages" }),
    ).toBeInTheDocument();
    const root = card();
    expect(root).toHaveTextContent("AI credit$0.02 per extra AI credit");
    expect(root).toHaveTextContent("5,000 AI credits");
    expect(root).toHaveTextContent("About $100.00 · your plan's default");
    expect(root).toHaveTextContent(
      "When your plan's credits run out, extra usage is billed at the end of the period, up to this limit.",
    );
    expect(root).toHaveTextContent("No extra usage yet");
    expect(screen.queryByRole("meter")).toBeNull();
    expect(screen.getByRole("button", { name: "Change limit" })).toHaveClass(
      "schematic-cta--ghost",
    );
    expect(
      screen.queryByRole("button", { name: "Reset to plan default" }),
    ).toBeNull();
  });

  test("the company's own limit, with usage past zero", () => {
    renderCard();
    const root = card();
    expect(root).toHaveTextContent("2,000 AI credits");
    expect(root).toHaveTextContent("About $40.00 · set by you");
    const meter = screen.getByRole("meter");
    expect(meter).toHaveAttribute("aria-valuenow", "62");
    expect(meter).not.toHaveClass("schematic-meter--warning");
    expect(root).toHaveTextContent("1,240 extra AI credits used · $24.80");
    expect(root).toHaveTextContent("760 left");
    expect(root).not.toHaveTextContent("When your plan's credits run out");
    expect(
      screen.getByRole("button", { name: "Reset to plan default" }),
    ).toBeInTheDocument();
  });

  test("warns near the limit", () => {
    renderCard(balances({ debt: 1720, overdraftLimit: 2000 }));
    expect(screen.getByRole("meter")).toHaveClass("schematic-meter--warning");
    expect(card()).toHaveTextContent(
      "You are close to your limit. Usage pauses at 2,000 extra AI credits.",
    );
    expect(screen.getByText("280 left")).toHaveClass(
      "schematic-overage-limit__warning",
    );
    expect(screen.getByRole("button", { name: "Change limit" })).toHaveClass(
      "schematic-cta--ghost",
    );
  });

  test("warnAt moves where the warning starts", () => {
    renderCard(balances({ debt: 1000, overdraftLimit: 2000 }), { warnAt: 50 });
    expect(screen.getByRole("meter")).toHaveClass("schematic-meter--warning");
  });

  test("at the limit, says extra usage is paused and when credits renew", () => {
    const { unmount } = renderCard(
      balances(
        { debt: 2000, overdraftLimit: 2000 },
        new Date("2026-12-13T12:00:00Z"),
      ),
    );
    expect(screen.getByRole("meter")).toHaveClass("schematic-meter--over");
    expect(card()).toHaveTextContent("0 left");
    expect(card()).toHaveTextContent(
      "Limit reached. Extra usage is paused until you raise the limit or your invoice for it is paid.",
    );
    expect(card()).toHaveTextContent("Your plan's credits renew on Dec 13.");
    expect(
      screen.getByRole("button", { name: "Change limit" }),
    ).not.toHaveClass("schematic-cta--ghost");
    unmount();

    renderCard(balances({ debt: 2000, overdraftLimit: 2000 }));
    expect(card()).toHaveTextContent(
      "Limit reached. Extra usage is paused until you raise the limit or your invoice for it is paid.",
    );
    expect(card()).not.toHaveTextContent("renew on");
  });

  test("the plan sets the limit and the company cannot change it", () => {
    renderCard(
      balances({ canChangeLimit: false, debt: 1240 }, new Date("2026-12-13")),
    );
    const root = card();
    expect(root).toHaveTextContent("About $100.00 · set by your plan");
    expect(root).toHaveTextContent("3,760 left");
    expect(root).toHaveTextContent("Your plan sets this limit.");
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("a company's own limit it can no longer change", () => {
    renderCard(
      balances({
        canChangeLimit: false,
        companyLimit: 3000,
        limitSource: "company",
        overdraftLimit: 3000,
      }),
    );
    const root = card();
    expect(root).toHaveTextContent("About $60.00 · set by you");
    expect(root).toHaveTextContent("You can't change this limit right now.");
    expect(root).not.toHaveTextContent("Your plan sets this limit.");
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("a provider's cap names the provider and bounds the form", () => {
    renderCard(
      balances({
        adminLimit: 1500,
        debt: 1240,
        limitSource: "admin",
        maxLimit: 1500,
        overdraftLimit: 1500,
      }),
    );
    expect(card()).toHaveTextContent("About $30.00 · set by your provider");
    expect(
      screen.queryByRole("button", { name: "Reset to plan default" }),
    ).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    expect(card()).toHaveTextContent(
      "Your provider allows up to 1,500 AI credits.",
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Limit" }), {
      target: { value: "2,000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(card()).toHaveTextContent("Enter 1,500 AI credits or fewer.");
  });

  test("a provider's cap that is reached does not offer to raise it", () => {
    renderCard(
      balances({
        adminLimit: 1500,
        debt: 1500,
        limitSource: "admin",
        maxLimit: 1500,
        overdraftLimit: 1500,
      }),
    );
    expect(card()).toHaveTextContent(
      "Limit reached. Extra usage is paused until your invoice for it is paid.",
    );
    expect(screen.getByRole("button", { name: "Change limit" })).toHaveClass(
      "schematic-cta--ghost",
    );
  });

  test("a contract's limit names the contract and the form starts from the company's own", () => {
    renderCard(
      balances({ debt: 2500, limitSource: "contract", overdraftLimit: 2500 }),
    );
    expect(card()).toHaveTextContent("About $50.00 · set by your contract");
    expect(card()).toHaveTextContent(
      "Limit reached. Extra usage is paused until your invoice for it is paid.",
    );
    expect(screen.getByRole("button", { name: "Change limit" })).toHaveClass(
      "schematic-cta--ghost",
    );

    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    expect(screen.getByRole("textbox", { name: "Limit" })).toHaveValue("5,000");
  });

  test("a contract's limit on a plan the company can't change", () => {
    renderCard(
      balances({
        canChangeLimit: false,
        limitSource: "contract",
        overdraftLimit: 2500,
      }),
    );
    expect(card()).toHaveTextContent("set by your contract");
    expect(card()).toHaveTextContent("Your contract sets this limit.");
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("a provider's cap on a plan the company can't change", () => {
    renderCard(
      balances({
        adminLimit: 1500,
        canChangeLimit: false,
        limitSource: "admin",
        overdraftLimit: 1500,
      }),
    );
    expect(card()).toHaveTextContent("set by your provider");
    expect(card()).toHaveTextContent("Your provider sets this limit.");
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("a locked limit that is reached does not offer to raise it", () => {
    renderCard(
      balances(
        { canChangeLimit: false, debt: 5000 },
        new Date("2026-12-13T12:00:00Z"),
      ),
    );
    expect(card()).toHaveTextContent(
      "Limit reached. Extra usage is paused until your invoice for it is paid.",
    );
    expect(card()).toHaveTextContent("Your plan's credits renew on Dec 13.");
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("allowEdit false is read-only even where the plan allows changes", () => {
    renderCard(undefined, { allowEdit: false });
    expect(screen.queryByRole("button")).toBeNull();
    expect(card()).not.toHaveTextContent("Your plan sets this limit.");
  });

  test("showUsage false leaves out the meter and what was used", () => {
    renderCard(undefined, { showUsage: false });
    expect(screen.queryByRole("meter")).toBeNull();
    expect(card()).not.toHaveTextContent("extra AI credits used");
    expect(card()).toHaveTextContent("When your plan's credits run out");
  });

  test("no limit, with usage, counts what was used without a meter", () => {
    renderCard(
      balances({
        debt: 300,
        overdraftLimit: null,
        planDefaultLimit: null,
        planMaxLimit: null,
      }),
    );
    expect(card()).toHaveTextContent("No limit");
    expect(card()).toHaveTextContent("your plan's default");
    expect(card()).toHaveTextContent("300 extra AI credits used · $6.00");
    expect(screen.queryByRole("meter")).toBeNull();
    expect(card()).not.toHaveTextContent("left");
  });

  test("leaves the money out without a rate", () => {
    renderCard(
      balances({ postpaidRatePerUnit: null, postpaidRatePerUnitDecimal: null }),
    );
    expect(card()).not.toHaveTextContent("$");
    expect(card()).not.toHaveTextContent("About");
    expect(card()).toHaveTextContent("your plan's default");
  });

  test("renders nothing for a company with no such credit", () => {
    const { container, unmount } = renderCard({
      creditBalances: [creditBalance()],
    });
    expect(container).toBeEmptyDOMElement();
    unmount();

    const named = renderCard(undefined, { creditId: "bcr_export" });
    expect(named.container).toBeEmptyDOMElement();
  });

  test("renders nothing, and warns, for several and no creditId", () => {
    const warn = vi.mocked(console.warn).mockImplementationOnce(() => {});
    const data: BillingData = {
      creditBalances: [
        creditBalance({ creditId: "bcr_ai", overdraft: creditOverdraft() }),
        creditBalance({
          creditId: "bcr_img",
          creditName: "Image credit",
          overdraft: creditOverdraft({ creditId: "bcr_img" }),
        }),
      ],
    };
    const { container, unmount } = renderCard(data);
    expect(container).toBeEmptyDOMElement();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("several credits have an overage limit"),
    );
    unmount();

    renderCard(data, { creditId: "bcr_img" });
    expect(card()).toHaveTextContent("Image credit");
  });

  test("changes the limit in place, then reports it saved", async () => {
    const updateCreditOverdraft = vi.fn(async () => {});
    const onSaved = vi.fn();
    renderCard(undefined, { onSaved }, { actions: { updateCreditOverdraft } });

    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    const input = screen.getByRole("textbox", { name: "Limit" });
    expect(input).toHaveValue("2,000");
    expect(input).toHaveFocus();
    expect(card()).toHaveTextContent(
      "About $40.00. Your plan allows up to 20,000 AI credits.",
    );
    fireEvent.change(input, { target: { value: "3,000" } });
    expect(card()).toHaveTextContent("About $60.00.");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(updateCreditOverdraft).toHaveBeenCalledWith("bcr_ai", {
      overdraftLimit: 3000,
    });
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  test("checks the limit before saving it", () => {
    const updateCreditOverdraft = vi.fn(async () => {});
    renderCard(undefined, undefined, { actions: { updateCreditOverdraft } });
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    const input = screen.getByRole("textbox", { name: "Limit" });

    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a number of AI credits above zero.",
    );
    expect(input).toHaveAttribute("aria-invalid", "true");

    fireEvent.change(input, { target: { value: "25000" } });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter 20,000 AI credits or fewer.",
    );
    expect(updateCreditOverdraft).not.toHaveBeenCalled();
  });

  test("offers no changes when the source cannot write the limit", () => {
    render(
      <BillingDataProvider data={SCENARIOS.overageLimit()}>
        <OverageLimit locale={L} />
      </BillingDataProvider>,
    );
    expect(screen.queryByRole("button", { name: "Change limit" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Reset to plan default" }),
    ).toBeNull();
  });

  test("names the credit in the plural when refusing zero under a max of one", () => {
    renderCard(balances({ adminLimit: 1, maxLimit: 1, overdraftLimit: 1 }));
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Limit" }), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a number of AI credits above zero.",
    );
  });

  test("names the provider's limit when a reset lands on it", () => {
    renderCard(
      balances({
        adminLimit: 500,
        companyLimit: 300,
        limitSource: "company",
        maxLimit: 500,
        overdraftLimit: 300,
        planDefaultLimit: undefined,
        planMaxLimit: undefined,
      }),
    );
    expect(
      screen.getByRole("button", { name: "Reset to your provider's limit" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    expect(
      screen.getByRole("button", { name: "Use your provider's limit" }),
    ).toBeVisible();
  });

  test("refuses more than the API allows when the plan has no maximum", () => {
    renderCard(balances({ maxLimit: undefined, planMaxLimit: undefined }));
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Limit" }), {
      target: { value: "10000000000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter 9,999,999,999 AI credits or fewer.",
    );
  });

  test("shows the server's reason for a refused save in the form", async () => {
    const updateCreditOverdraft = vi.fn(async () => {
      throw new SchematicApiError(400, "/company/credits/bcr_ai/overdraft", {
        error: "The limit is above your plan's maximum.",
      });
    });
    const onSaved = vi.fn();
    const onRefetch = vi.fn();
    renderCard(
      undefined,
      { onSaved },
      { actions: { updateCreditOverdraft }, onRefetch },
    );
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const form = card().querySelector(
      ".schematic-overage-limit__form",
    ) as HTMLElement;
    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "The limit is above your plan's maximum.",
    );
    expect(screen.getByRole("textbox", { name: "Limit" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(onRefetch).toHaveBeenCalledWith("creditBalances");
    expect(onSaved).not.toHaveBeenCalled();
  });

  test("says a save failed when the server gives no reason", async () => {
    const updateCreditOverdraft = vi.fn(async () => {
      throw new Error("offline");
    });
    const onRefetch = vi.fn();
    renderCard(undefined, undefined, {
      actions: { updateCreditOverdraft },
      onRefetch,
    });
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your limit could not be saved.",
    );
    expect(onRefetch).not.toHaveBeenCalled();
  });

  test("returns to the plan's default from the form or the card", async () => {
    const resetCreditOverdraft = vi.fn(async () => {});
    const onSaved = vi.fn();
    const { unmount } = renderCard(
      undefined,
      { onSaved },
      { actions: { resetCreditOverdraft } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    fireEvent.click(screen.getByRole("button", { name: "Use plan default" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(resetCreditOverdraft).toHaveBeenCalledWith("bcr_ai");
    expect(screen.queryByRole("textbox")).toBeNull();
    unmount();

    renderCard(undefined, { onSaved }, { actions: { resetCreditOverdraft } });
    fireEvent.click(
      screen.getByRole("button", { name: "Reset to plan default" }),
    );
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(2));
  });

  test("drops the server's reason once the value changes", async () => {
    const updateCreditOverdraft = vi.fn(async () => {
      throw new SchematicApiError(400, "/company/credits/bcr_ai/overdraft", {
        error: "The limit is above your plan's maximum.",
      });
    });
    renderCard(undefined, undefined, { actions: { updateCreditOverdraft } });
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const input = screen.getByRole("textbox", { name: "Limit" });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The limit is above your plan's maximum.",
    );

    fireEvent.change(input, { target: { value: "3,000" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(input).toHaveAttribute("aria-invalid", "false");
  });

  test("says a reset from the form failed", async () => {
    const resetCreditOverdraft = vi.fn(async () => {
      throw new Error("offline");
    });
    renderCard(undefined, undefined, { actions: { resetCreditOverdraft } });
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    fireEvent.click(screen.getByRole("button", { name: "Use plan default" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your limit could not be reset.",
    );
  });

  test("says a reset from the card failed", async () => {
    const resetCreditOverdraft = vi.fn(async () => {
      throw new Error("offline");
    });
    renderCard(undefined, undefined, { actions: { resetCreditOverdraft } });
    fireEvent.click(
      screen.getByRole("button", { name: "Reset to plan default" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your limit could not be reset.",
    );
  });

  test("cancel leaves the limit as it was", () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Limit" }), {
      target: { value: "9" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(card()).toHaveTextContent("2,000 AI credits");
  });

  test("closes the form when the plan stops allowing changes", () => {
    const actions = {
      resetCreditOverdraft: vi.fn(async () => {}),
      updateCreditOverdraft: vi.fn(async () => {}),
    };
    const view = (canChangeLimit: boolean) => (
      <BillingDataProvider
        actions={actions}
        data={balances({ canChangeLimit })}
      >
        <OverageLimit locale={L} />
      </BillingDataProvider>
    );
    const { rerender } = render(view(true));
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    rerender(view(false));
    expect(screen.queryByRole("textbox")).toBeNull();
    rerender(view(true));
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  test("closes the form when creditId changes", () => {
    const data: BillingData = {
      creditBalances: [
        creditBalance({
          creditId: "bcr_ai",
          overdraft: creditOverdraft({ overdraftLimit: 2000 }),
        }),
        creditBalance({
          creditId: "bcr_img",
          creditName: "Image credit",
          overdraft: creditOverdraft({
            creditId: "bcr_img",
            overdraftLimit: 300,
          }),
        }),
      ],
    };
    const updateCreditOverdraft = vi.fn(async () => {});
    const view = (creditId: string) => (
      <BillingDataProvider
        actions={{ resetCreditOverdraft: vi.fn(), updateCreditOverdraft }}
        data={data}
      >
        <OverageLimit creditId={creditId} locale={L} />
      </BillingDataProvider>
    );
    const { rerender } = render(view("bcr_ai"));
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Limit" }), {
      target: { value: "1,500" },
    });
    rerender(view("bcr_img"));
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(card()).toHaveTextContent("300 Image credits");
  });

  test("returns focus to Change limit when the form closes", () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Change limit" })).toHaveFocus();
  });

  test("returns focus to Change limit after a reset from the card", async () => {
    const onSaved = vi.fn();
    renderCard(undefined, { onSaved });
    fireEvent.click(
      screen.getByRole("button", { name: "Reset to plan default" }),
    );
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Change limit" })).toHaveFocus();
  });

  test("still reports a save that fails after creditId changes", async () => {
    const data: BillingData = {
      creditBalances: [
        creditBalance({
          creditId: "bcr_ai",
          overdraft: creditOverdraft({ overdraftLimit: 2000 }),
        }),
        creditBalance({
          creditId: "bcr_img",
          creditName: "Image credit",
          overdraft: creditOverdraft({
            creditId: "bcr_img",
            overdraftLimit: 300,
          }),
        }),
      ],
    };
    let fail: (error: Error) => void = () => {};
    const updateCreditOverdraft = vi.fn(
      () =>
        new Promise<void>((_, reject) => {
          fail = reject;
        }),
    );
    const view = (creditId: string) => (
      <BillingDataProvider
        actions={{ resetCreditOverdraft: vi.fn(), updateCreditOverdraft }}
        data={data}
      >
        <OverageLimit creditId={creditId} locale={L} />
      </BillingDataProvider>
    );
    const { rerender } = render(view("bcr_ai"));
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    rerender(view("bcr_img"));
    fail(new Error("Network down"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your limit could not be saved.",
    );
  });

  test("closes the form when the locale changes", () => {
    const view = (locale: string) => (
      <BillingDataProvider
        actions={{
          resetCreditOverdraft: vi.fn(async () => {}),
          updateCreditOverdraft: vi.fn(async () => {}),
        }}
        data={SCENARIOS.overageLimit()}
      >
        <OverageLimit locale={locale} />
      </BillingDataProvider>
    );
    const { rerender } = render(view("de-DE"));
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    rerender(view(L));
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  test("keeps focus in the input when a form button is pressed", () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    expect(
      fireEvent.mouseDown(screen.getByRole("button", { name: "Cancel" })),
    ).toBe(false);
  });

  test("offers no plan default from the form when it is already in force", () => {
    renderCard(balances());
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    expect(
      screen.queryByRole("button", { name: /Use plan default/ }),
    ).toBeNull();
  });

  test("offers to remove the limit when the plan sets none", () => {
    renderCard(
      balances({
        companyLimit: 150,
        limitSource: "company",
        maxLimit: undefined,
        overdraftLimit: 150,
        planDefaultLimit: undefined,
        planMaxLimit: undefined,
      }),
    );
    expect(screen.getByRole("button", { name: "Remove limit" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Change limit" }));
    expect(card()).not.toHaveTextContent("allows up to");
    expect(screen.getByRole("button", { name: "Remove limit" })).toBeVisible();
  });

  test("says the limit is unavailable on a 404, and retries otherwise", () => {
    const { unmount } = renderCard({}, undefined, {
      status: {
        creditBalances: {
          error: new SchematicApiError(404, "/company/credits", null),
        },
      },
    });
    expect(
      screen.getByText("Your overage limit is not available for this account."),
    ).toBeInTheDocument();
    unmount();

    renderCard({}, undefined, {
      status: { creditBalances: { error: new Error("boom") } },
    });
    expect(
      screen.getByText("There was a problem retrieving your overage limit."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  test("takes the host's copy and heading level", () => {
    renderCard(undefined, {
      headingLevel: 3,
      strings: { overageLimitHeader: "Spending cap" },
    });
    expect(
      screen.getByRole("heading", { level: 3, name: "Spending cap" }),
    ).toBeInTheDocument();
  });

  describe("turning overages off", () => {
    const allowed = (fields: Partial<CreditOverdraft> = {}) =>
      balances({ canDisablePostpaid: true, ...fields });
    const off = (fields: Partial<CreditOverdraft> = {}) =>
      allowed({
        overdraftLimit: 0,
        overdraftLimitWhenOn: 2000,
        postpaidEnabled: false,
        ...fields,
      });
    const toggle = () => screen.getByRole("switch", { name: "Allow overages" });

    test("has no switch when the plan doesn't allow it", () => {
      renderCard(balances());
      expect(screen.queryByRole("switch")).toBeNull();
    });

    test("has no switch when allowEdit is false", () => {
      renderCard(allowed(), { allowEdit: false });
      expect(screen.queryByRole("switch")).toBeNull();
    });

    test("turns off at once with no extra usage", async () => {
      const updateCreditOverdraft = vi.fn(async () => {});
      const onSaved = vi.fn();
      renderCard(
        allowed(),
        { onSaved },
        { actions: { updateCreditOverdraft } },
      );

      expect(toggle()).toHaveAttribute("aria-checked", "true");
      fireEvent.click(toggle());

      await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
      expect(updateCreditOverdraft).toHaveBeenCalledWith("bcr_ai", {
        postpaidEnabled: false,
      });
    });

    test("asks first when past zero, and keeps on if told to", () => {
      const updateCreditOverdraft = vi.fn(async () => {});
      renderCard(
        allowed({ debt: 1240, overdraftLimit: 2000 }),
        {},
        { actions: { updateCreditOverdraft } },
      );

      fireEvent.click(toggle());
      const confirm = screen.getByRole("group", { name: "Turn off overages?" });
      expect(confirm).toHaveTextContent(
        "You have used 1,240 extra AI credits. That $24.80 is still billed. Extra usage stops now.",
      );
      expect(toggle()).toHaveAttribute("aria-checked", "true");

      fireEvent.click(within(confirm).getByRole("button", { name: "Keep on" }));
      expect(screen.queryByRole("group")).toBeNull();
      fireEvent.click(toggle());
      fireEvent.click(toggle());
      expect(screen.queryByRole("group")).toBeNull();
      expect(updateCreditOverdraft).not.toHaveBeenCalled();
      expect(card()).toHaveTextContent("2,000 AI credits");
    });

    test("turns off once confirmed", async () => {
      const updateCreditOverdraft = vi.fn(async () => {});
      renderCard(
        allowed({ debt: 1240, overdraftLimit: 2000 }),
        {},
        { actions: { updateCreditOverdraft } },
      );

      fireEvent.click(toggle());
      fireEvent.click(screen.getByRole("button", { name: "Turn off" }));

      await waitFor(() =>
        expect(updateCreditOverdraft).toHaveBeenCalledWith("bcr_ai", {
          postpaidEnabled: false,
        }),
      );
      await waitFor(() => expect(screen.queryByRole("group")).toBeNull());
    });

    test("words the confirmation without money when there is no rate", () => {
      renderCard(
        allowed({
          debt: 1240,
          postpaidRatePerUnit: null,
          postpaidRatePerUnitDecimal: null,
        }),
      );
      fireEvent.click(toggle());
      expect(screen.getByRole("group")).toHaveTextContent(
        "You have used 1,240 extra AI credits, which is still billed. Extra usage stops now.",
      );
    });

    test("off: says usage stops at zero, what is still billed and the saved limit", () => {
      renderCard(off({ debt: 1240 }));
      expect(toggle()).toHaveAttribute("aria-checked", "false");
      const root = card();
      expect(root).toHaveTextContent("Overages are off.");
      expect(root).toHaveTextContent(
        "Usage stops when your plan's credits run out. Turn overages on to keep working past that, billed per extra AI credit.",
      );
      expect(root).toHaveTextContent(
        "1,240 extra AI credits used · $24.80, still billed",
      );
      expect(root).toHaveTextContent(
        "Your limit of 2,000 AI credits is saved for when you turn them back on.",
      );
      expect(screen.queryByRole("button", { name: "Change limit" })).toBeNull();
      expect(screen.queryByRole("meter")).toBeNull();
    });

    test("off with no limit to come back to leaves out the saved line", () => {
      renderCard(off({ overdraftLimitWhenOn: null }));
      expect(card()).not.toHaveTextContent("is saved for");
    });

    test("turns back on at once", async () => {
      const updateCreditOverdraft = vi.fn(async () => {});
      renderCard(off(), {}, { actions: { updateCreditOverdraft } });
      fireEvent.click(toggle());
      await waitFor(() =>
        expect(updateCreditOverdraft).toHaveBeenCalledWith("bcr_ai", {
          postpaidEnabled: true,
        }),
      );
    });

    test("offers to turn back on after the plan stops allowing it", () => {
      renderCard(off({ canDisablePostpaid: false }));
      expect(toggle()).toHaveAttribute("aria-checked", "false");
    });

    test("off, read-only, still says overages are off", () => {
      renderCard(off(), { allowEdit: false });
      expect(screen.queryByRole("switch")).toBeNull();
      expect(card()).toHaveTextContent("Overages are off.");
    });

    test("shows the server's reason when turning off is refused", async () => {
      const updateCreditOverdraft = vi.fn(async () => {
        throw new SchematicApiError(400, "/company/credits/bcr_ai/overdraft", {
          error: "Your plan doesn't let you turn off overages for this credit.",
        });
      });
      renderCard(allowed(), {}, { actions: { updateCreditOverdraft } });
      fireEvent.click(toggle());
      expect(
        await screen.findByText(
          "Your plan doesn't let you turn off overages for this credit.",
        ),
      ).toBeInTheDocument();
    });

    test("says turning off failed when the server gives no reason", async () => {
      const updateCreditOverdraft = vi.fn(async () => {
        throw new Error("network");
      });
      renderCard(allowed(), {}, { actions: { updateCreditOverdraft } });
      fireEvent.click(toggle());
      expect(
        await screen.findByText("Your overages could not be changed."),
      ).toBeInTheDocument();
    });
  });
});
