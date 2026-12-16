import { SchematicApiError } from "@schematichq/schematic-js";
import {
  BillingDataProvider,
  type BillingActions,
  type BillingData,
} from "@schematichq/schematic-react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { vi } from "vitest";

import { UsageControls, type UsageControlsProps } from "./UsageControls";
import { NOW, creditBalance, creditUserUsage } from "./fixtures/builders";
import { SCENARIOS, usageControlsUsers } from "./fixtures/scenarios";

const L = "en-US";

function renderControls(
  props: UsageControlsProps = {},
  {
    actions,
    data = SCENARIOS.usageControls(),
    status,
  }: {
    actions?: Partial<BillingActions>;
    data?: BillingData;
    status?: React.ComponentProps<typeof BillingDataProvider>["status"];
  } = {},
) {
  return render(
    <BillingDataProvider
      actions={actions}
      creditUserUsage={usageControlsUsers()}
      data={data}
      status={status}
    >
      <UsageControls locale={L} {...props} />
    </BillingDataProvider>,
  );
}

const rows = () => screen.queryAllByTestId("schematic-usage-control");
const row = (text: string) => {
  const found = rows().find((r) => r.textContent?.includes(text));
  if (found === undefined) throw new Error(`no row with ${text}`);
  return found;
};
/** The scenario without its limits, so a status override is all the element sees. */
const unloaded = (): BillingData => {
  const { spendPolicies: _, ...rest } = SCENARIOS.usageControls();
  return rest;
};

/** A UTC instant as the row prints a date, in whatever zone the suite runs. */
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(L, { day: "numeric", month: "short" });

const dialog = () => document.querySelector("dialog") as HTMLDialogElement;
const pick = (name: string) =>
  fireEvent.click(within(dialog()).getByRole("button", { name }));

describe("UsageControls", () => {
  test("lists each limit with its cap and reset, usage only in its chip", () => {
    renderControls();
    expect(rows()).toHaveLength(4);
    expect(rows()[0]).toHaveTextContent("Everyone at Acme");
    expect(rows()[0]).toHaveTextContent("10,000 AI credits per billing period");
    expect(rows()[0]).toHaveTextContent(
      `Resets ${day("2026-08-31T12:00:00Z")}`,
    );
    expect(row("Ada")).toHaveTextContent("50 AI credits per day");
    expect(row("Cy")).toHaveTextContent("25 AI credits per use");
    expect(screen.queryByRole("meter")).toBeNull();
    expect(rows()[0]).not.toHaveTextContent("3,200");
    expect(
      document.querySelector(".schematic-usage-controls__credit-name"),
    ).toHaveTextContent("AI credits");
  });

  test("flags a limit near or at its cap", () => {
    renderControls();
    expect(row("Ada")).toHaveTextContent("Near limit · 42 of 50");
    expect(row("Bo")).toHaveTextContent("Limit reached · 200 of 200");
    expect(
      row("Ada").querySelector(
        ".schematic-usage-controls__what .schematic-usage-controls__status",
      ),
    ).toHaveTextContent("Near limit · 42 of 50");
    expect(rows()[0]).not.toHaveTextContent("Near limit");
  });

  test("is read-only unless the host allows editing", () => {
    renderControls();
    expect(screen.queryByRole("button", { name: "Add a policy" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Edit limit/ })).toBeNull();
    expect(
      document.querySelector(".schematic-usage-controls__footer"),
    ).toBeNull();
  });

  test("puts Add a policy after the list, not in the header", () => {
    renderControls({ allowEdit: true });
    const add = screen.getByRole("button", { name: "Add a policy" });
    expect(document.querySelector(".schematic-header")).not.toContainElement(
      add,
    );
    const list = document.querySelector(".schematic-usage-controls__list");
    expect(
      list!.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  test("says everyone shares the balance when nothing is capped", () => {
    renderControls(
      { allowEdit: true },
      { data: { ...SCENARIOS.usageControls(), spendPolicies: [] } },
    );
    expect(screen.getByText("No usage controls")).toBeInTheDocument();
    expect(
      screen.getByText("Everyone shares the company balance."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add a policy" }),
    ).toBeInTheDocument();
  });

  test("renders nothing with no credits and no limits", () => {
    const { container } = renderControls(
      {},
      {
        data: {
          ...SCENARIOS.usageControls(),
          creditBalances: [],
          spendPolicies: [],
        },
      },
    );
    expect(container).toBeEmptyDOMElement();
  });

  test.each([403, 404])(
    "renders nothing when spend policies are off (%i)",
    (status) => {
      const { container } = renderControls(
        {},
        {
          data: unloaded(),
          status: {
            spendPolicies: {
              error: new SchematicApiError(
                status,
                "/company/credits/spend-policies",
                "not found",
              ),
            },
          },
        },
      );
      expect(container).toBeEmptyDOMElement();
    },
  );

  test("shows the shared error with a retry on any other failure", () => {
    renderControls(
      {},
      {
        data: unloaded(),
        status: { spendPolicies: { error: new Error("boom") } },
      },
    );
    expect(
      screen.getByText("There was a problem retrieving usage controls."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  test("shows the error when failed balances leave nothing to show", () => {
    const onRefetch = vi.fn();
    const { creditBalances: _, ...rest } = SCENARIOS.usageControls();
    render(
      <BillingDataProvider
        data={{ ...rest, spendPolicies: [] }}
        status={{ creditBalances: { error: new Error("boom") } }}
        onRefetch={onRefetch}
      >
        <UsageControls allowEdit locale={L} />
      </BillingDataProvider>,
    );
    expect(
      screen.getByText("There was a problem retrieving usage controls."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRefetch).toHaveBeenCalledWith("creditBalances");
  });

  test("keeps the limits but drops Add when balances fail", () => {
    const { creditBalances: _, ...rest } = SCENARIOS.usageControls();
    renderControls(
      { allowEdit: true },
      {
        data: rest,
        status: { creditBalances: { error: new Error("boom") } },
      },
    );
    expect(rows()).toHaveLength(4);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add a policy" })).toBeNull();
  });

  test("shows skeleton rows while loading", () => {
    renderControls(
      {},
      { data: unloaded(), status: { spendPolicies: { isPending: true } } },
    );
    expect(rows()).toHaveLength(0);
    expect(document.querySelectorAll(".schematic-skeleton__row")).toHaveLength(
      3,
    );
  });

  test("names the credit on each row when limits span several", () => {
    const data = SCENARIOS.usageControls();
    renderControls(
      {},
      {
        data: {
          ...data,
          creditBalances: [
            ...(data.creditBalances ?? []),
            creditBalance({ creditId: "bcr_x", creditName: "Export credit" }),
          ],
        },
      },
    );
    expect(row("Ada")).toHaveTextContent("Ada · AI credits");
    expect(
      document.querySelector(".schematic-usage-controls__credit-name"),
    ).toBeNull();
  });

  describe("adding", () => {
    beforeEach(() => {
      vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    test("a company cap on the calendar month, beside its billing period cap", async () => {
      const createSpendPolicy = vi.fn(async () => {});
      renderControls({ allowEdit: true }, { actions: { createSpendPolicy } });
      fireEvent.click(screen.getByRole("button", { name: "Add a policy" }));
      expect(dialog()).toHaveTextContent("Add a policy");

      expect(
        within(dialog()).getByRole("button", { name: "Billing period" }),
      ).toBeDisabled();
      pick("Monthly");
      fireEvent.change(within(dialog()).getByLabelText("Amount (AI credits)"), {
        target: { value: "1500" },
      });
      expect(dialog()).toHaveTextContent(
        `Up to 1,500 AI credits a month, resets ${day("2026-09-01T00:00:00Z")}`,
      );
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
      await vi.waitFor(() =>
        expect(createSpendPolicy).toHaveBeenCalledWith({
          creditId: "bcr_ai",
          windowAmount: 1500,
          windowUnit: "month",
        }),
      );
      await vi.waitFor(() =>
        expect(document.querySelector("dialog")).toBeNull(),
      );
    });

    test("a person's cap, offering only periods they lack", async () => {
      const createSpendPolicy = vi.fn(async () => {});
      renderControls({ allowEdit: true }, { actions: { createSpendPolicy } });
      fireEvent.click(screen.getByRole("button", { name: "Add a policy" }));
      pick("One person");
      expect(
        within(dialog()).getByRole("button", { name: "Monthly" }),
      ).toBeEnabled();
      fireEvent.change(within(dialog()).getByLabelText("Person"), {
        target: { value: "user_ada" },
      });
      expect(
        within(dialog()).getByRole("button", { name: "Daily" }),
      ).toBeDisabled();
      pick("Monthly");
      fireEvent.change(within(dialog()).getByLabelText("Amount (AI credits)"), {
        target: { value: "300" },
      });
      expect(dialog()).toHaveTextContent(
        `Up to 300 AI credits a month, resets ${day("2026-09-01T00:00:00Z")}`,
      );
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
      await vi.waitFor(() =>
        expect(createSpendPolicy).toHaveBeenCalledWith({
          creditId: "bcr_ai",
          userId: "user_ada",
          windowAmount: 300,
          windowUnit: "month",
        }),
      );
    });

    test("a billing period cap is the company's alone", async () => {
      const createSpendPolicy = vi.fn(async () => {});
      const data = SCENARIOS.usageControls();
      const periodEnd = data.company?.subscription?.periodEnd as Date;
      renderControls(
        { allowEdit: true },
        {
          actions: { createSpendPolicy },
          data: {
            ...data,
            spendPolicies: data.spendPolicies?.filter(
              (p) => p.id !== "csp_company",
            ),
          },
        },
      );
      fireEvent.click(screen.getByRole("button", { name: "Add a policy" }));
      pick("Billing period");
      fireEvent.change(within(dialog()).getByLabelText("Amount (AI credits)"), {
        target: { value: "900" },
      });
      expect(dialog()).toHaveTextContent(
        `Up to 900 AI credits a billing period, resets ${day(periodEnd.toISOString())}`,
      );

      pick("One person");
      expect(
        within(dialog()).queryByRole("button", { name: "Billing period" }),
      ).toBeNull();
      expect(
        within(dialog()).getByRole("button", { name: "Monthly" }),
      ).toHaveAttribute("aria-pressed", "true");

      pick("Everyone");
      pick("Billing period");
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
      await vi.waitFor(() =>
        expect(createSpendPolicy).toHaveBeenCalledWith({
          creditId: "bcr_ai",
          windowAmount: 900,
          windowUnit: "billing_period",
        }),
      );
    });

    test("a per-use cap", async () => {
      const createSpendPolicy = vi.fn(async () => {});
      renderControls({ allowEdit: true }, { actions: { createSpendPolicy } });
      fireEvent.click(screen.getByRole("button", { name: "Add a policy" }));
      pick("Per use");
      expect(within(dialog()).queryByText("Period")).toBeNull();
      fireEvent.change(within(dialog()).getByLabelText("Amount (AI credits)"), {
        target: { value: "10" },
      });
      expect(dialog()).toHaveTextContent("Up to 10 AI credits on any one use");
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
      await vi.waitFor(() =>
        expect(createSpendPolicy).toHaveBeenCalledWith({
          creditId: "bcr_ai",
          maxPerDraw: 10,
        }),
      );
    });

    test("names one credit in the singular in the preview", () => {
      renderControls({ allowEdit: true });
      fireEvent.click(screen.getByRole("button", { name: "Add a policy" }));
      pick("Per use");
      fireEvent.change(within(dialog()).getByLabelText("Amount (AI credits)"), {
        target: { value: "1" },
      });
      expect(dialog()).toHaveTextContent("Up to 1 AI credit on any one use");
    });

    test("says why Save is off when the person already has the cap", () => {
      renderControls({ allowEdit: true });
      fireEvent.click(screen.getByRole("button", { name: "Add a policy" }));
      fireEvent.change(within(dialog()).getByLabelText("Amount (AI credits)"), {
        target: { value: "5" },
      });
      const periodsNote = "Periods that already have a limit are turned off.";
      const perUseNote = "This already has a per-use limit.";
      pick("Daily");
      expect(within(dialog()).getByText(periodsNote)).toBeVisible();
      expect(within(dialog()).queryByText(perUseNote)).toBeNull();
      pick("One person");
      fireEvent.change(within(dialog()).getByLabelText("Person"), {
        target: { value: "user_ada" },
      });
      const save = within(dialog()).getByRole("button", { name: "Save" });
      expect(save).toBeDisabled();
      expect(
        within(dialog()).getByRole("button", { name: "Daily" }),
      ).toBeDisabled();
      expect(within(dialog()).getByText(periodsNote)).toBeVisible();

      pick("Everyone");
      pick("Per use");
      pick("One person");
      fireEvent.change(within(dialog()).getByLabelText("Person"), {
        target: { value: "user_cy" },
      });
      expect(save).toBeDisabled();
      expect(within(dialog()).getByText(perUseNote)).toBeVisible();
      expect(
        within(dialog()).getByRole("button", { name: "Per use" }),
      ).toHaveAttribute("title", "Already has a limit");
    });

    test("holds Cancel while a save is in flight", async () => {
      let finish!: () => void;
      const createSpendPolicy = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      );
      renderControls({ allowEdit: true }, { actions: { createSpendPolicy } });
      fireEvent.click(screen.getByRole("button", { name: "Add a policy" }));
      fireEvent.change(within(dialog()).getByLabelText("Amount (AI credits)"), {
        target: { value: "5" },
      });
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
      await vi.waitFor(() => expect(createSpendPolicy).toHaveBeenCalled());
      expect(
        within(dialog()).getByRole("button", { name: "Cancel" }),
      ).toBeDisabled();
      await act(async () => finish());
    });

    test("lists people by name and says when it shows only the top spenders", () => {
      render(
        <BillingDataProvider
          actions={{}}
          creditUserUsage={{
            bcr_ai: creditUserUsage({
              count: 25,
              users: [
                { name: "Zed", share: 0.5, used: 50, userId: "user_zed" },
                { name: null, share: 0.3, used: 30, userId: "user_x" },
                { name: "Ada", share: 0.2, used: 20, userId: "user_ada" },
              ],
            }),
          }}
          data={SCENARIOS.usageControls()}
        >
          <UsageControls allowEdit locale={L} />
        </BillingDataProvider>,
      );
      fireEvent.click(screen.getByRole("button", { name: "Add a policy" }));
      pick("One person");
      const options = within(dialog())
        .getAllByRole("option")
        .map((option) => option.textContent);
      expect(options).toEqual(["Choose a person", "Ada", "user_x", "Zed"]);
      expect(dialog()).toHaveTextContent(
        "Showing 3 of 25 people: those who use these credits most.",
      );
    });

    test("says it is loading people rather than offering an empty picker", () => {
      render(
        <BillingDataProvider actions={{}} data={SCENARIOS.usageControls()}>
          <UsageControls allowEdit locale={L} />
        </BillingDataProvider>,
      );
      fireEvent.click(screen.getByRole("button", { name: "Add a policy" }));
      pick("One person");
      expect(dialog()).toHaveTextContent("Loading people…");
      expect(within(dialog()).queryByRole("combobox")).toBeNull();
    });

    test("stays open while a save is in flight", async () => {
      let finish!: () => void;
      const createSpendPolicy = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      );
      renderControls({ allowEdit: true }, { actions: { createSpendPolicy } });
      fireEvent.click(screen.getByRole("button", { name: "Add a policy" }));
      fireEvent.change(within(dialog()).getByLabelText("Amount (AI credits)"), {
        target: { value: "5" },
      });
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
      await vi.waitFor(() => expect(createSpendPolicy).toHaveBeenCalled());
      const cancel = new Event("cancel", { cancelable: true });
      dialog().dispatchEvent(cancel);
      expect(cancel.defaultPrevented).toBe(true);
      fireEvent.click(dialog());
      expect(document.querySelector("dialog")).not.toBeNull();
      expect(
        within(dialog()).getByRole("button", { name: "Close" }),
      ).toBeDisabled();
      await act(async () => finish());
    });

    test("waits for an amount and a person before saving", () => {
      renderControls({ allowEdit: true });
      fireEvent.click(screen.getByRole("button", { name: "Add a policy" }));
      const save = within(dialog()).getByRole("button", { name: "Save" });
      expect(save).toBeDisabled();
      fireEvent.change(within(dialog()).getByLabelText("Amount (AI credits)"), {
        target: { value: "5" },
      });
      expect(save).toBeEnabled();
      pick("One person");
      expect(save).toBeDisabled();
    });

    test("keeps the dialog open and explains a duplicate", async () => {
      const createSpendPolicy = vi.fn(async () => {
        throw new SchematicApiError(
          409,
          "/company/credits/spend-policies",
          "exists",
        );
      });
      renderControls({ allowEdit: true }, { actions: { createSpendPolicy } });
      fireEvent.click(screen.getByRole("button", { name: "Add a policy" }));
      fireEvent.change(within(dialog()).getByLabelText("Amount (AI credits)"), {
        target: { value: "5" },
      });
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
      expect(await within(dialog()).findByRole("alert")).toHaveTextContent(
        "There is already a limit for that period. Edit that one instead.",
      );
    });
  });

  describe("editing", () => {
    test("changes the amount and leaves the period alone", async () => {
      const updateSpendPolicy = vi.fn(async () => {});
      renderControls({ allowEdit: true }, { actions: { updateSpendPolicy } });
      fireEvent.click(
        screen.getByRole("button", {
          name: "Edit limit for Ada: 50 AI credits per day",
        }),
      );
      expect(dialog()).toHaveTextContent("Edit policy");
      expect(within(dialog()).queryByText("Applies to")).toBeNull();
      expect(dialog()).toHaveTextContent("AI credits · Per period");
      fireEvent.change(within(dialog()).getByLabelText("Amount (AI credits)"), {
        target: { value: "60" },
      });
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
      await vi.waitFor(() =>
        expect(updateSpendPolicy).toHaveBeenCalledWith("csp_ada", {
          windowAmount: 60,
        }),
      );
    });

    test("moves the window when the period changes", async () => {
      const updateSpendPolicy = vi.fn(async () => {});
      renderControls({ allowEdit: true }, { actions: { updateSpendPolicy } });
      fireEvent.click(
        screen.getByRole("button", {
          name: "Edit limit for Ada: 50 AI credits per day",
        }),
      );
      pick("Weekly");
      fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
      await vi.waitFor(() =>
        expect(updateSpendPolicy).toHaveBeenCalledWith("csp_ada", {
          windowAmount: 50,
          windowUnit: "week",
        }),
      );
    });

    test("removes after an inline confirm", async () => {
      const removeSpendPolicy = vi.fn(async () => {});
      renderControls({ allowEdit: true }, { actions: { removeSpendPolicy } });
      fireEvent.click(
        screen.getByRole("button", {
          name: "Edit limit for Cy: 25 AI credits per use",
        }),
      );
      fireEvent.click(within(dialog()).getByRole("button", { name: "Remove" }));
      expect(dialog()).toHaveTextContent("Remove this limit?");
      expect(
        within(dialog()).getByRole("group", { name: "Remove this limit?" }),
      ).toBeInTheDocument();
      expect(
        within(dialog()).getByRole("button", { name: "Keep" }),
      ).toHaveFocus();
      expect(
        within(dialog()).queryByRole("button", { name: "Save" }),
      ).toBeNull();
      const end = dialog().querySelector(
        ".schematic-usage-controls__actions-end",
      ) as HTMLElement;
      expect(
        within(end)
          .getAllByRole("button")
          .map((button) => button.textContent),
      ).toEqual(["Keep", "Remove"]);
      pick("Keep");
      expect(removeSpendPolicy).not.toHaveBeenCalled();
      expect(
        within(dialog()).getByRole("button", { name: "Remove" }),
      ).toHaveFocus();
      fireEvent.click(within(dialog()).getByRole("button", { name: "Remove" }));
      pick("Remove");
      await vi.waitFor(() =>
        expect(removeSpendPolicy).toHaveBeenCalledWith("csp_cy"),
      );
    });
  });
});
