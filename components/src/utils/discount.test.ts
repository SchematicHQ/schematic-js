import { describe, expect, test } from "vitest";

import type { PreviewSubscriptionDiscountResponseData } from "../api/checkoutexternal";
import { createSchematicI18n, i18n } from "../localization/i18n";
import type {
  SchematicTranslationKey,
  Translate,
  TranslationOptions,
} from "../localization/types";

import { getBillingPreviewText, getSubscriptionDiscount } from "./discount";

function makeDiscount(
  overrides: Partial<PreviewSubscriptionDiscountResponseData>,
): PreviewSubscriptionDiscountResponseData {
  return {
    couponName: "Coupon",
    duration: "repeating",
    isActive: true,
    startedAt: new Date("2026-01-01"),
    ...overrides,
  };
}

// periodStart with a getDate() of 3, in January (for yearly schedule copy).
const JAN_3 = new Date(2026, 0, 3);

describe("getSubscriptionDiscount", () => {
  test("amount-off: subtracts the coupon amount from the plan total", () => {
    const result = getSubscriptionDiscount(
      [
        makeDiscount({
          amountOff: 10000,
          currency: "usd",
          duration: "repeating",
          durationInMonths: 6,
        }),
      ],
      20000,
      "usd",
      "en-US",
    );

    expect(result).toEqual({
      duration: "repeating",
      durationInMonths: 6,
      discountedPrice: "$100.00",
    });
  });

  test("percent-off: scales the plan total", () => {
    const result = getSubscriptionDiscount(
      [makeDiscount({ percentOff: 50, duration: "forever" })],
      20000,
      "usd",
      "en-US",
    );

    expect(result?.discountedPrice).toBe("$100.00");
    expect(result?.duration).toBe("forever");
    expect(result?.durationInMonths).toBeUndefined();
  });

  test("percent-off: rounds fractional minor units to the currency's precision", () => {
    // 40% off $19.99 leaves $11.994; the preview must not render "$11.994".
    const result = getSubscriptionDiscount(
      [makeDiscount({ percentOff: 40, duration: "forever" })],
      1999,
      "usd",
      "en-US",
    );

    expect(result?.discountedPrice).toBe("$11.99");
  });

  test("percent-off: rounds to whole units for zero-decimal currencies", () => {
    const result = getSubscriptionDiscount(
      [makeDiscount({ percentOff: 40, duration: "forever" })],
      1999,
      "jpy",
      "en-US",
    );

    expect(result?.discountedPrice).toBe("¥1,199");
  });

  test("ignores inactive discounts", () => {
    expect(
      getSubscriptionDiscount(
        [makeDiscount({ amountOff: 10000, currency: "usd", isActive: false })],
        20000,
        "usd",
        "en-US",
      ),
    ).toBeUndefined();
  });

  test("ignores zeroed discounts (the '0% off' case)", () => {
    expect(
      getSubscriptionDiscount(
        [makeDiscount({ percentOff: 0, amountOff: 0 })],
        20000,
        "usd",
        "en-US",
      ),
    ).toBeUndefined();
  });

  test("bails when multiple discounts stack (ambiguous copy)", () => {
    expect(
      getSubscriptionDiscount(
        [
          makeDiscount({ couponName: "a", amountOff: 5000, currency: "usd" }),
          makeDiscount({ couponName: "b", percentOff: 10 }),
        ],
        20000,
        "usd",
        "en-US",
      ),
    ).toBeUndefined();
  });

  test("bails on amount-off when the coupon currency differs from the plan", () => {
    expect(
      getSubscriptionDiscount(
        [makeDiscount({ amountOff: 10000, currency: "eur" })],
        20000,
        "usd",
        "en-US",
      ),
    ).toBeUndefined();
  });

  test("applies percent-off regardless of currency", () => {
    const result = getSubscriptionDiscount(
      [makeDiscount({ percentOff: 25, currency: "eur", duration: "forever" })],
      20000,
      "usd",
      "en-US",
    );

    expect(result?.discountedPrice).toBe("$150.00");
  });

  test("bails when there is no visible reduction (e.g. $0 plan)", () => {
    expect(
      getSubscriptionDiscount(
        [makeDiscount({ amountOff: 10000, currency: "usd" })],
        0,
        "usd",
        "en-US",
      ),
    ).toBeUndefined();
  });
});

describe("getBillingPreviewText", () => {
  const t = i18n.t;

  test("returns null without a subscription price", () => {
    expect(
      getBillingPreviewText(
        {
          subscriptionPrice: undefined,
          planPeriod: "month",
          periodStart: JAN_3,
          hasUsageBasedCosts: false,
          locale: "en-US",
        },
        t,
      ),
    ).toBeNull();
  });

  test("no discount: states the full recurring amount", () => {
    expect(
      getBillingPreviewText(
        {
          subscriptionPrice: "$200.00",
          planPeriod: "month",
          periodStart: JAN_3,
          hasUsageBasedCosts: false,
          locale: "en-US",
        },
        t,
      ),
    ).toBe(
      "You will be billed $200.00 for this subscription every month on the 3rd unless you unsubscribe.",
    );
  });

  test("translates the billing period", () => {
    const italian = createSchematicI18n({
      it: {
        "You will be billed":
          "Ti verrà addebitato {{price}} {{usage}}ogni {{period}} {{schedule}}salvo disdetta.",
        "month": "mese",
        "on the day": "il {{day}}",
        "Ordinal_ordinal_other": "{{count, number}}º",
      },
    });
    const translate: Translate = (
      key: SchematicTranslationKey,
      options: TranslationOptions = {},
    ) => italian.t(key, { ...options, lng: "it" });

    expect(
      getBillingPreviewText(
        {
          subscriptionPrice: "49,00 €",
          planPeriod: "month",
          periodStart: JAN_3,
          hasUsageBasedCosts: false,
          locale: "it-IT",
        },
        translate,
      ),
    ).toBe("Ti verrà addebitato 49,00 € ogni mese il 3º salvo disdetta.");
  });

  test("no discount: includes usage-based costs when present", () => {
    const text = getBillingPreviewText(
      {
        subscriptionPrice: "$200.00",
        planPeriod: "month",
        periodStart: JAN_3,
        hasUsageBasedCosts: true,
        locale: "en-US",
      },
      t,
    );

    expect(text).toContain("plus usage based costs");
  });

  test("no discount: yearly plan includes the month", () => {
    const text = getBillingPreviewText(
      {
        subscriptionPrice: "$2000.00",
        planPeriod: "year",
        periodStart: JAN_3,
        hasUsageBasedCosts: false,
        locale: "en-US",
      },
      t,
    );

    expect(text).toContain("every year on the 3rd of January");
  });

  test("repeating discount: discounted window then full price afterward", () => {
    expect(
      getBillingPreviewText(
        {
          subscriptionPrice: "$200.00",
          planPeriod: "month",
          periodStart: JAN_3,
          hasUsageBasedCosts: false,
          locale: "en-US",
          discount: {
            duration: "repeating",
            durationInMonths: 6,
            discountedPrice: "$100.00",
          },
        },
        t,
      ),
    ).toBe(
      "You will be billed $100.00 for this subscription every month on the 3rd for the next 6 months, then $200.00 every month afterward, unless you unsubscribe.",
    );
  });

  test("repeating discount: singular month copy", () => {
    const text = getBillingPreviewText(
      {
        subscriptionPrice: "$200.00",
        planPeriod: "month",
        periodStart: JAN_3,
        hasUsageBasedCosts: false,
        locale: "en-US",
        discount: {
          duration: "repeating",
          durationInMonths: 1,
          discountedPrice: "$100.00",
        },
      },
      t,
    );

    expect(text).toContain("for the next month,");
    expect(text).not.toContain("1 month");
  });

  test("repeating discount on a yearly plan that covers one bill", () => {
    expect(
      getBillingPreviewText(
        {
          subscriptionPrice: "$1,499.90",
          planPeriod: "year",
          periodStart: JAN_3,
          hasUsageBasedCosts: false,
          locale: "en-US",
          discount: {
            duration: "repeating",
            durationInMonths: 2,
            discountedPrice: "$0.00",
          },
        },
        t,
      ),
    ).toBe(
      "You will be billed $0.00 for this subscription on your next bill, then $1,499.90 every year on the 3rd of January afterward, unless you unsubscribe.",
    );
  });

  test("repeating discount on a yearly plan that covers several bills", () => {
    const text = getBillingPreviewText(
      {
        subscriptionPrice: "$1,499.90",
        planPeriod: "year",
        periodStart: JAN_3,
        hasUsageBasedCosts: false,
        locale: "en-US",
        discount: {
          duration: "repeating",
          durationInMonths: 18,
          discountedPrice: "$0.00",
        },
      },
      t,
    );

    expect(text).toContain("for the next 18 months");
  });

  test("repeating discount on a quarterly plan that covers one bill", () => {
    const text = getBillingPreviewText(
      {
        subscriptionPrice: "$300.00",
        planPeriod: "quarter",
        periodStart: JAN_3,
        hasUsageBasedCosts: false,
        locale: "en-US",
        discount: {
          duration: "repeating",
          durationInMonths: 3,
          discountedPrice: "$150.00",
        },
      },
      t,
    );

    expect(text).toContain("on your next bill");
  });

  test("repeating discount on a monthly plan keeps the window copy", () => {
    expect(
      getBillingPreviewText(
        {
          subscriptionPrice: "$200.00",
          planPeriod: "month",
          periodStart: JAN_3,
          hasUsageBasedCosts: false,
          locale: "en-US",
          discount: {
            duration: "repeating",
            durationInMonths: 2,
            discountedPrice: "$0.00",
          },
        },
        t,
      ),
    ).toBe(
      "You will be billed $0.00 for this subscription every month on the 3rd for the next 2 months, then $200.00 every month afterward, unless you unsubscribe.",
    );
  });

  test("forever discount: no full-price-afterward clause", () => {
    const text = getBillingPreviewText(
      {
        subscriptionPrice: "$200.00",
        planPeriod: "month",
        periodStart: JAN_3,
        hasUsageBasedCosts: false,
        locale: "en-US",
        discount: {
          duration: "forever",
          discountedPrice: "$100.00",
        },
      },
      t,
    );

    expect(text).toBe(
      "You will be billed $100.00 for this subscription every month on the 3rd unless you unsubscribe.",
    );
    expect(text).not.toContain("then");
  });

  test("once discount: applies to the next bill only", () => {
    expect(
      getBillingPreviewText(
        {
          subscriptionPrice: "$200.00",
          planPeriod: "month",
          periodStart: JAN_3,
          hasUsageBasedCosts: false,
          locale: "en-US",
          discount: {
            duration: "once",
            discountedPrice: "$100.00",
          },
        },
        t,
      ),
    ).toBe(
      "You will be billed $100.00 for this subscription on your next bill, then $200.00 every month on the 3rd afterward, unless you unsubscribe.",
    );
  });
});
