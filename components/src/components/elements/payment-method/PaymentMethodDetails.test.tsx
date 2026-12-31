import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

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

describe("`PaymentMethodDetails` confirming a payment on a saved card", () => {
  const savedCard = {
    id: "pm_saved",
    externalId: "pm_ext_saved",
    paymentMethodType: "card",
    cardLast4: "0341",
  };

  const confirmCardPayment = vi.fn();
  const callback = vi.fn();
  const confirmPaymentIntentProps = { clientSecret: "pi_secret", callback };

  beforeEach(() => {
    confirmCardPayment.mockReset();
    callback.mockReset();
    vi.mocked(loadStripe).mockReset();
    vi.mocked(loadStripe).mockResolvedValue({
      confirmCardPayment,
    } as unknown as Stripe);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  function renderSavedCard(
    createSetupIntent = vi.fn(async () => ({
      data: {
        publishableKey: "pk_test",
        schematicPublishableKey: "pk_test",
        setupIntentClientSecret: "seti_secret",
      },
    })),
  ) {
    const context = {
      ...initialContext,
      data: {
        company: {
          defaultPaymentMethod: savedCard,
          paymentMethods: [savedCard],
        },
      },
      createSetupIntent,
    } as unknown as EmbedContextProps;
    const tree = (confirming: boolean) => (
      <EmbedContext.Provider value={context}>
        <PaymentMethodDetails
          confirmPaymentIntentProps={
            confirming ? confirmPaymentIntentProps : undefined
          }
        />
      </EmbedContext.Provider>
    );

    const { rerender } = render(tree(false));
    expect(createSetupIntent).not.toHaveBeenCalled();
    rerender(tree(true));

    return { createSetupIntent };
  }

  test("loads Stripe and confirms, without opening the card form", async () => {
    confirmCardPayment.mockResolvedValue({ paymentIntent: { id: "pi_ok" } });
    const { createSetupIntent } = renderSavedCard();

    await waitFor(() => expect(callback).toHaveBeenCalledWith(true));
    expect(confirmCardPayment).toHaveBeenCalledExactlyOnceWith("pi_secret");
    expect(createSetupIntent).toHaveBeenCalledOnce();
    expect(screen.queryByText("fake save")).toBeNull();
  });

  test("reports a declined card", async () => {
    confirmCardPayment.mockResolvedValue({
      error: { message: "Your card was declined." },
    });
    renderSavedCard();

    await waitFor(() =>
      expect(callback).toHaveBeenCalledExactlyOnceWith(
        false,
        "Your card was declined.",
      ),
    );
  });

  test("reports a failure when Stripe does not load", async () => {
    vi.mocked(loadStripe).mockRejectedValue(new Error("blocked"));
    renderSavedCard();

    await waitFor(() =>
      expect(callback).toHaveBeenCalledExactlyOnceWith(false),
    );
  });

  test("reports a failure when the setup intent cannot be created", async () => {
    renderSavedCard(vi.fn().mockRejectedValue(new Error("offline")));

    await waitFor(() =>
      expect(callback).toHaveBeenCalledExactlyOnceWith(false),
    );
    expect(loadStripe).not.toHaveBeenCalled();
  });
});
