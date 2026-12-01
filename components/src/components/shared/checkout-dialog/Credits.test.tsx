import { fireEvent, screen } from "@testing-library/react";

import { render } from "../../../test/setup";
import type { CreditBundle, CustomCreditAmount } from "../../../types";

import { Credits } from "./Credits";

function makeBundle(overrides: Partial<CreditBundle> = {}): CreditBundle {
  return {
    id: "bundle-1",
    name: "Dashboard",
    creditId: "credit-1",
    quantity: 1200000,
    count: 0,
    price: { price: 10000, currency: "usd" },
    ...overrides,
  } as CreditBundle;
}

function makeCustomCreditAmount(
  overrides: Partial<CustomCreditAmount> = {},
): CustomCreditAmount {
  return {
    catalogId: "catalog-1",
    creditId: "credit-tokens",
    creditName: "Tokens",
    creditSingularName: "token",
    creditPluralName: "tokens",
    currencyPrices: [],
    minQuantity: 100,
    maxQuantity: 1000,
    unitPrice: { price: 5, currency: "usd" },
    quantity: 0,
    ...overrides,
  } as CustomCreditAmount;
}

function renderCustomCreditAmount(
  amount: CustomCreditAmount,
  updateCustomCreditAmount = vi.fn(),
) {
  render(
    <Credits
      isLoading={false}
      bundles={[]}
      customCreditAmounts={[amount]}
      isIndividualPurchase={false}
      updateCount={() => {}}
      updateCustomCreditAmount={updateCustomCreditAmount}
      toggle={() => {}}
    />,
  );

  return {
    input: screen.getByRole("spinbutton", { name: "tokens" }),
    updateCustomCreditAmount,
  };
}

describe("`Credits` component", () => {
  describe("quantity purchasing", () => {
    it("renders a quantity input per bundle", () => {
      render(
        <Credits
          isLoading={false}
          bundles={[
            makeBundle({ count: 3 }),
            makeBundle({ id: "bundle-2", name: "Chart", count: 0 }),
          ]}
          isIndividualPurchase={false}
          updateCount={() => {}}
          toggle={() => {}}
        />,
      );

      const inputs = screen.getAllByRole("spinbutton");
      expect(inputs).toHaveLength(2);
      expect(inputs[0]).toHaveValue(3);
      expect(screen.queryByText("Choose bundle")).not.toBeInTheDocument();
    });

    it("reports the entered count", () => {
      const updateCount = vi.fn();
      render(
        <Credits
          isLoading={false}
          bundles={[makeBundle()]}
          isIndividualPurchase={false}
          updateCount={updateCount}
          toggle={() => {}}
        />,
      );

      fireEvent.change(screen.getByRole("spinbutton"), {
        target: { value: "2" },
      });

      expect(updateCount).toHaveBeenCalledWith("bundle-1", 2);
    });
  });

  describe("individual purchasing", () => {
    it("replaces the quantity input with a choose action", () => {
      render(
        <Credits
          isLoading={false}
          bundles={[makeBundle(), makeBundle({ id: "bundle-2" })]}
          isIndividualPurchase
          updateCount={() => {}}
          toggle={() => {}}
        />,
      );

      expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
      expect(screen.getAllByText("Choose bundle")).toHaveLength(2);
    });

    it("marks only the chosen bundle as selected", () => {
      render(
        <Credits
          isLoading={false}
          bundles={[
            makeBundle({ count: 1 }),
            makeBundle({ id: "bundle-2", name: "Chart", count: 0 }),
          ]}
          isIndividualPurchase
          updateCount={() => {}}
          toggle={() => {}}
        />,
      );

      expect(screen.getByText("Bundle selected")).toBeInTheDocument();
      expect(screen.getAllByText("Choose bundle")).toHaveLength(1);
    });

    it("marks every chosen bundle as selected, since bundles can be combined", () => {
      render(
        <Credits
          isLoading={false}
          bundles={[
            makeBundle({ count: 1 }),
            makeBundle({ id: "bundle-2", name: "Chart", count: 1 }),
            makeBundle({ id: "bundle-3", name: "Report", count: 0 }),
          ]}
          isIndividualPurchase
          updateCount={() => {}}
          toggle={() => {}}
        />,
      );

      expect(screen.getAllByText("Bundle selected")).toHaveLength(2);
      expect(screen.getAllByText("Choose bundle")).toHaveLength(1);
    });

    it("selects an unchosen bundle", () => {
      const toggle = vi.fn();
      render(
        <Credits
          isLoading={false}
          bundles={[makeBundle()]}
          isIndividualPurchase
          updateCount={() => {}}
          toggle={toggle}
        />,
      );

      fireEvent.click(screen.getByText("Choose bundle"));

      expect(toggle).toHaveBeenCalledWith("bundle-1");
    });

    it("lets the chosen bundle be deselected, so buying no credits stays reachable", () => {
      const toggle = vi.fn();
      render(
        <Credits
          isLoading={false}
          bundles={[makeBundle({ count: 1 })]}
          isIndividualPurchase
          updateCount={() => {}}
          toggle={toggle}
        />,
      );

      fireEvent.click(screen.getByText("Bundle selected"));

      expect(toggle).toHaveBeenCalledWith("bundle-1");
    });
  });

  describe("custom credit amounts", () => {
    it("renders the credit, its unit price and the allowed range", () => {
      const { input } = renderCustomCreditAmount(makeCustomCreditAmount());

      expect(screen.getByText("tokens")).toBeInTheDocument();
      expect(screen.getByText("$0.05 per token")).toBeInTheDocument();
      expect(screen.getByText("100–1,000")).toBeInTheDocument();
      expect(input).toHaveValue(0);
    });

    it("shows the line total for a chosen quantity", () => {
      renderCustomCreditAmount(makeCustomCreditAmount({ quantity: 250 }));

      expect(screen.getByText("$12.50")).toBeInTheDocument();
    });

    it("sits beside bundles in the same grid", () => {
      render(
        <Credits
          isLoading={false}
          bundles={[makeBundle()]}
          customCreditAmounts={[makeCustomCreditAmount()]}
          isIndividualPurchase
          updateCount={() => {}}
          toggle={() => {}}
        />,
      );

      expect(screen.getByText("Choose bundle")).toBeInTheDocument();
      expect(
        screen.getByRole("spinbutton", { name: "tokens" }),
      ).toBeInTheDocument();
    });

    it("reports a quantity within the range as it is typed", () => {
      const { input, updateCustomCreditAmount } = renderCustomCreditAmount(
        makeCustomCreditAmount(),
      );

      fireEvent.change(input, { target: { value: "250" } });

      expect(updateCustomCreditAmount).toHaveBeenCalledWith(
        "credit-tokens",
        250,
      );
    });

    it("holds an out-of-range draft and clamps it up to the minimum on blur", () => {
      const { input, updateCustomCreditAmount } = renderCustomCreditAmount(
        makeCustomCreditAmount(),
      );

      fireEvent.change(input, { target: { value: "50" } });
      expect(updateCustomCreditAmount).not.toHaveBeenCalled();

      fireEvent.blur(input);

      expect(updateCustomCreditAmount).toHaveBeenCalledExactlyOnceWith(
        "credit-tokens",
        100,
      );
      expect(input).toHaveValue(100);
    });

    it("clamps a quantity above the maximum on blur", () => {
      const { input, updateCustomCreditAmount } = renderCustomCreditAmount(
        makeCustomCreditAmount(),
      );

      fireEvent.change(input, { target: { value: "5000" } });
      fireEvent.blur(input);

      expect(updateCustomCreditAmount).toHaveBeenCalledExactlyOnceWith(
        "credit-tokens",
        1000,
      );
      expect(input).toHaveValue(1000);
    });

    it("deselects the credit when the quantity is set to zero", () => {
      const { input, updateCustomCreditAmount } = renderCustomCreditAmount(
        makeCustomCreditAmount({ quantity: 250 }),
      );

      fireEvent.change(input, { target: { value: "0" } });

      expect(updateCustomCreditAmount).toHaveBeenCalledWith("credit-tokens", 0);
    });

    it("deselects the credit when the input is cleared and left", () => {
      const { input, updateCustomCreditAmount } = renderCustomCreditAmount(
        makeCustomCreditAmount({ quantity: 250 }),
      );

      fireEvent.change(input, { target: { value: "" } });
      fireEvent.blur(input);

      expect(updateCustomCreditAmount).toHaveBeenCalledExactlyOnceWith(
        "credit-tokens",
        0,
      );
      expect(input).toHaveValue(0);
    });
  });
});
