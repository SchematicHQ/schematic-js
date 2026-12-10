import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import {
  EmbedContext,
  initialContext,
  type EmbedContextProps,
} from "../../../context";
import { render } from "../../../test/setup";

import { PaymentMethodDetails } from "./PaymentMethodDetails";

vi.mock("@stripe/stripe-js", () => ({
  loadStripe: vi.fn(async () => ({})),
}));

vi.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("../../shared", () => ({
  PaymentForm: ({ onConfirm }: { onConfirm: (id: string) => void }) => (
    <button type="button" onClick={() => onConfirm("pm_ext_new")}>
      fake save
    </button>
  ),
}));

function renderDetails(ui: React.ReactElement) {
  const updatePaymentMethod = vi.fn(async () => ({
    data: { id: "pm_new", externalId: "pm_ext_new" },
  }));
  const context = {
    ...initialContext,
    data: { company: { paymentMethods: [] } },
    createSetupIntent: vi.fn(async () => ({
      data: {
        publishableKey: "pk_test",
        schematicPublishableKey: "pk_test",
        setupIntentClientSecret: "seti_secret",
      },
    })),
    updatePaymentMethod,
  } as unknown as EmbedContextProps;

  render(<EmbedContext.Provider value={context}>{ui}</EmbedContext.Provider>);

  return { updatePaymentMethod };
}

describe("`PaymentMethodDetails` saving a new card", () => {
  test("in a checkout, saves it without making it the default", async () => {
    const setPaymentMethodId = vi.fn();
    const { updatePaymentMethod } = renderDetails(
      <PaymentMethodDetails setPaymentMethodId={setPaymentMethodId} />,
    );

    fireEvent.click(await screen.findByText("fake save"));

    await waitFor(() =>
      expect(updatePaymentMethod).toHaveBeenCalledWith("pm_ext_new", {
        makeDefault: false,
      }),
    );
    await waitFor(() =>
      expect(setPaymentMethodId).toHaveBeenCalledWith("pm_ext_new"),
    );
  });

  test("outside a checkout, makes it the default", async () => {
    const { updatePaymentMethod } = renderDetails(<PaymentMethodDetails />);

    fireEvent.click(await screen.findByText("fake save"));

    await waitFor(() =>
      expect(updatePaymentMethod).toHaveBeenCalledWith("pm_ext_new", undefined),
    );
  });
});
