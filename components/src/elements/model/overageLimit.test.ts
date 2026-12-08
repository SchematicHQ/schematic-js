import { SchematicApiError } from "@schematichq/schematic-js";
import type { CreditOverdraft } from "@schematichq/schematic-react";

import { creditBalance, creditOverdraft } from "../fixtures/builders";

import { serverMessage } from "./errors";
import { formatCredits } from "./format";
import {
  deriveOverageLimit,
  overageLimitInputText,
  overageMoney,
  parseCredits,
  validateOverageLimit,
  type DeriveOverageLimitOptions,
} from "./overageLimit";

const L = "en-US";

function derive(
  fields: Partial<CreditOverdraft> = {},
  options: Partial<DeriveOverageLimitOptions> = {},
  balance = creditBalance({ creditId: "bcr_ai", resetsAt: undefined }),
) {
  return deriveOverageLimit(
    { balance, overdraft: creditOverdraft(fields) },
    { locale: L, ...options },
  );
}

describe("deriveOverageLimit", () => {
  test("the plan's default, with nothing used", () => {
    expect(derive()).toMatchObject({
      name: "AI credit",
      rate: "$0.02",
      unit: "AI credit",
      units: "AI credits",
      limit: { amount: "5,000", units: "AI credits", money: "$100.00" },
      limitValue: 5000,
      source: "planDefault",
      editable: true,
      planLocked: false,
      used: { amount: "0", money: "$0.00" },
      hasUsage: false,
      left: "5,000",
      percent: 0,
      tone: "ok",
      planDefault: { amount: "5,000" },
      max: { amount: "20,000", units: "AI credits" },
      maxFromProvider: false,
      canReset: false,
      resetsOn: null,
    });
  });

  test("the company's own limit, partly used", () => {
    expect(
      derive({
        companyLimit: 2000,
        debt: 1240,
        limitSource: "company",
        overdraftLimit: 2000,
      }),
    ).toMatchObject({
      limit: { amount: "2,000", money: "$40.00" },
      source: "company",
      used: { amount: "1,240", units: "AI credits", money: "$24.80" },
      hasUsage: true,
      left: "760",
      percent: 62,
      tone: "ok",
      canReset: true,
    });
  });

  test("turns amber at warnAt and red at the limit", () => {
    expect(derive({ debt: 1720, overdraftLimit: 2000 })).toMatchObject({
      left: "280",
      percent: 86,
      tone: "warning",
    });
    expect(
      derive({ debt: 1400, overdraftLimit: 2000 }, { warnAt: 70 }).tone,
    ).toBe("warning");
    expect(derive({ debt: 1400, overdraftLimit: 2000 }).tone).toBe("ok");
    expect(derive({ debt: 2000, overdraftLimit: 2000 })).toMatchObject({
      left: "0",
      percent: 100,
      tone: "blocked",
    });
    expect(derive({ debt: 2500, overdraftLimit: 2000 })).toMatchObject({
      left: "0",
      percent: 100,
      tone: "blocked",
    });
  });

  test("counts whole percents without float drift", () => {
    expect(derive({ debt: 29, overdraftLimit: 100 }).percent).toBe(29);
    expect(derive({ debt: 57, overdraftLimit: 100 }, { warnAt: 57 }).tone).toBe(
      "warning",
    );
    expect(derive({ debt: 0.57, overdraftLimit: 1 }).percent).toBe(57);
    expect(derive({ debt: 1.15, overdraftLimit: 1.5 }).percent).toBe(76);
  });

  test("matches exact decimal arithmetic across fractional amounts", () => {
    let seed = 7;
    const next = (below: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % below;
    };
    const decimal = (units: bigint, places: number) => {
      const text = units.toString().padStart(places + 1, "0");
      return places === 0
        ? text
        : `${text.slice(0, -places)}.${text.slice(-places)}`;
    };
    const ten = BigInt(10);
    for (let i = 0; i < 4000; i++) {
      const kind = i % 4;
      const limitPlaces = kind === 3 ? 10 : next(5);
      const limitUnits =
        kind === 3
          ? BigInt(1 + next(10 ** 6)) * BigInt(10 ** 9) + BigInt(next(10 ** 9))
          : BigInt(1 + next(10 ** (2 + limitPlaces)));
      const warnTenths = BigInt(10 + next(991));
      const debtPlaces =
        kind === 0 || kind === 3
          ? next(11)
          : limitPlaces + (kind === 1 ? 2 : 3);
      const debtUnits =
        kind === 0 || kind === 3
          ? BigInt(1 + next(10 ** Math.min(9, 2 + debtPlaces)))
          : limitUnits * (kind === 1 ? BigInt(1 + next(120)) : warnTenths);
      const debt = Number(decimal(debtUnits, debtPlaces));
      const overdraftLimit = Number(decimal(limitUnits, limitPlaces));
      const warnAt = Number(decimal(warnTenths, 1));

      const debtScaled = debtUnits * ten ** BigInt(limitPlaces);
      const limitScaled = limitUnits * ten ** BigInt(debtPlaces);
      const percent = (debtScaled * BigInt(100)) / limitScaled;
      const tone =
        debtScaled >= limitScaled
          ? "blocked"
          : debtScaled * BigInt(1000) >= warnTenths * limitScaled
            ? "warning"
            : "ok";
      const left =
        limitScaled > debtScaled
          ? decimal(limitScaled - debtScaled, debtPlaces + limitPlaces)
          : "0";

      const view = derive({ debt, overdraftLimit }, { warnAt });
      const context = { debt, overdraftLimit, warnAt };
      expect({ ...context, percent: view.percent }).toEqual({
        ...context,
        percent: Number(percent > BigInt(100) ? BigInt(100) : percent),
      });
      expect({ ...context, tone: view.tone }).toEqual({ ...context, tone });
      expect({ ...context, left: view.left }).toEqual({
        ...context,
        left: formatCredits(Number(left), L),
      });
    }
  });

  test("fills the meter only at the limit", () => {
    expect(derive({ debt: 1995, overdraftLimit: 2000 })).toMatchObject({
      percent: 99,
      tone: "warning",
    });
  });

  test("a limit of zero with nothing used is not reached", () => {
    expect(derive({ overdraftLimit: 0 })).toMatchObject({
      percent: 0,
      tone: "ok",
    });
  });

  test("no limit has no meter to fill and nothing left to count", () => {
    expect(
      derive({
        debt: 300,
        overdraftLimit: undefined,
        planDefaultLimit: null,
        planMaxLimit: null,
      }),
    ).toMatchObject({
      limit: null,
      limitValue: null,
      left: null,
      percent: 0,
      tone: "ok",
      planDefault: null,
      used: { amount: "300", money: "$6.00" },
    });
  });

  test("the plan's lock and allowEdit each make it read-only", () => {
    expect(derive({ canChangeLimit: false })).toMatchObject({
      source: "plan",
      editable: false,
      planLocked: true,
      canReset: false,
    });
    expect(
      derive(
        { companyLimit: 2000, limitSource: "company" },
        { allowEdit: false },
      ),
    ).toMatchObject({
      source: "company",
      editable: false,
      planLocked: false,
      canReset: false,
    });
  });

  test("a provider's cap is the limit and the company's maximum", () => {
    expect(
      derive({
        adminLimit: 1500,
        limitSource: "admin",
        maxLimit: 1500,
        overdraftLimit: 1500,
      }),
    ).toMatchObject({
      limit: { amount: "1,500" },
      source: "provider",
      editable: true,
      canRaise: true,
      max: { amount: "1,500" },
      maxFromProvider: true,
      canReset: false,
    });
  });

  test("a provider's cap at the plan's maximum leaves the maximum the plan's", () => {
    expect(derive({ adminLimit: 20000, maxLimit: 20000 }).maxFromProvider).toBe(
      false,
    );
    expect(
      derive({ adminLimit: 1500, maxLimit: 1500, planMaxLimit: null })
        .maxFromProvider,
    ).toBe(true);
  });

  test("a company's own limit under a provider's cap can still reset", () => {
    expect(
      derive({
        adminLimit: 3000,
        companyLimit: 2000,
        limitSource: "company",
        maxLimit: 3000,
        overdraftLimit: 2000,
      }),
    ).toMatchObject({
      source: "company",
      maxFromProvider: true,
      canReset: true,
    });
  });

  test("a provider's cap on a plan the company can't change", () => {
    expect(
      derive({
        adminLimit: 1500,
        canChangeLimit: false,
        limitSource: "admin",
        overdraftLimit: 1500,
      }),
    ).toMatchObject({ source: "provider", editable: false, planLocked: true });
  });

  test("a contract holding the limit doesn't offer to raise it", () => {
    expect(
      derive({ debt: 2500, limitSource: "contract", overdraftLimit: 2500 }),
    ).toMatchObject({
      limit: { amount: "2,500" },
      source: "contract",
      editable: true,
      canRaise: false,
      tone: "blocked",
    });
  });

  test("off: the limit shown is the one that comes back, and nothing is editable", () => {
    expect(
      derive({
        canDisablePostpaid: true,
        overdraftLimit: 0,
        overdraftLimitWhenOn: 2000,
        postpaidEnabled: false,
      }),
    ).toMatchObject({
      postpaidEnabled: false,
      canTogglePostpaid: true,
      limitValue: 2000,
      editable: false,
      canReset: false,
    });
  });

  test("off with no limit to come back to, and an API that sends no field", () => {
    expect(
      derive({
        overdraftLimit: 0,
        overdraftLimitWhenOn: null,
        postpaidEnabled: false,
      }).limit,
    ).toBeNull();
    expect(
      derive({
        overdraftLimit: 300,
        overdraftLimitWhenOn: undefined,
        postpaidEnabled: false,
      }).limitValue,
    ).toBe(300);
  });

  test("the switch shows where the plan allows it, or to turn back on", () => {
    expect(derive().canTogglePostpaid).toBe(false);
    expect(derive({ canDisablePostpaid: true }).canTogglePostpaid).toBe(true);
    expect(derive({ postpaidEnabled: false }).canTogglePostpaid).toBe(true);
    expect(
      derive({ canDisablePostpaid: true }, { allowEdit: false })
        .canTogglePostpaid,
    ).toBe(false);
  });

  test("off under a contract: the contract's figure is the one that comes back", () => {
    expect(
      derive({
        canDisablePostpaid: true,
        limitSource: "contract",
        overdraftLimit: 0,
        overdraftLimitWhenOn: 1500,
        postpaidEnabled: false,
      }),
    ).toMatchObject({
      limitValue: 1500,
      source: "contract",
      editable: false,
      canRaise: false,
    });
  });

  test("money comes from the finer rate, and goes without a rate or currency", () => {
    expect(
      derive({
        overdraftLimit: 2000,
        postpaidRatePerUnit: 0,
        postpaidRatePerUnitDecimal: "0.15",
      }),
    ).toMatchObject({ rate: "$0.0015", limit: { money: "$3.00" } });
    expect(
      derive({ postpaidRatePerUnit: 3, postpaidRatePerUnitDecimal: undefined }),
    ).toMatchObject({ rate: "$0.03", limit: { money: "$150.00" } });
    expect(
      derive({ postpaidRatePerUnit: null, postpaidRatePerUnitDecimal: null }),
    ).toMatchObject({ rate: null, limit: { money: null } });
    expect(derive({ currency: undefined })).toMatchObject({
      rate: null,
      limit: { money: null },
    });
  });

  test("names the reset date when the balance has one", () => {
    const balance = creditBalance({
      creditId: "bcr_ai",
      resetsAt: new Date("2026-12-13T12:00:00Z"),
    });
    expect(derive({}, {}, balance).resetsOn).toBe("Dec 13");
  });

  test("uses the credit's own singular and plural names", () => {
    const balance = creditBalance({
      creditName: "Token",
      creditPluralName: "Tokens",
      creditSingularName: "Token",
    });
    expect(derive({ overdraftLimit: 1 }, {}, balance)).toMatchObject({
      unit: "Token",
      units: "Tokens",
      limit: { amount: "1", units: "Token" },
    });
  });
});

describe("overageMoney", () => {
  test("prices credits at the rate, to the currency's precision", () => {
    expect(overageMoney(1234, creditOverdraft(), L)).toBe("$24.68");
    expect(
      overageMoney(
        7,
        creditOverdraft({ postpaidRatePerUnitDecimal: "0.15" }),
        L,
      ),
    ).toBe("$0.01");
    expect(overageMoney(1000, creditOverdraft({ currency: "jpy" }), L)).toBe(
      "¥2,000",
    );
  });
});

describe("validateOverageLimit", () => {
  const overdraft = creditOverdraft({ maxLimit: 20000 });

  test("reads the number as the locale writes it", () => {
    expect(validateOverageLimit("2,000", overdraft, L)).toEqual({
      value: 2000,
    });
    expect(validateOverageLimit(" 1500.5 ", overdraft, L)).toEqual({
      value: 1500.5,
    });
    expect(validateOverageLimit("2.000", overdraft, "de-DE")).toEqual({
      value: 2000,
    });
    expect(validateOverageLimit("12 000,5", overdraft, "fr-FR")).toEqual({
      value: 12000.5,
    });
  });

  test("refuses nothing, zero, negatives and words", () => {
    for (const text of [
      "",
      "0",
      "-5",
      "abc",
      "1e3",
      "2,000 credits",
      "0.00000000001",
    ]) {
      expect(validateOverageLimit(text, overdraft, L)).toEqual({
        error: "invalid",
      });
    }
  });

  test("refuses more than the plan's maximum, or the API's bound without one", () => {
    expect(validateOverageLimit("20000", overdraft, L)).toEqual({
      value: 20000,
    });
    expect(validateOverageLimit("20001", overdraft, L)).toEqual({
      error: "aboveMax",
    });
    expect(
      validateOverageLimit("1000000", creditOverdraft({ maxLimit: null }), L),
    ).toEqual({ value: 1000000 });
    expect(
      validateOverageLimit(
        "9999999999",
        creditOverdraft({ maxLimit: null }),
        L,
      ),
    ).toEqual({ value: 9999999999 });
    expect(
      validateOverageLimit(
        "999,999,999",
        creditOverdraft({ maxLimit: 999999999 }),
        L,
      ),
    ).toEqual({ value: 999999999 });
    expect(
      validateOverageLimit(
        "100.00000000005",
        creditOverdraft({ maxLimit: 100 }),
        L,
      ),
    ).toEqual({ error: "aboveMax" });
    expect(
      validateOverageLimit(
        "10000000000",
        creditOverdraft({ maxLimit: null }),
        L,
      ),
    ).toEqual({ error: "aboveMax" });
    expect(
      validateOverageLimit(
        "100000000000",
        creditOverdraft({ maxLimit: 20000 }),
        L,
      ),
    ).toEqual({ error: "aboveMax" });
    expect(
      validateOverageLimit(
        "999999.0000000001",
        creditOverdraft({ maxLimit: 999999 }),
        L,
      ),
    ).toEqual({ error: "aboveMax" });
    expect(
      validateOverageLimit(
        "123456789.12345679",
        creditOverdraft({ maxLimit: 123456789.12345679 }),
        L,
      ),
    ).toEqual({ value: 123456789.12345679 });
  });
});

describe("overageLimitInputText", () => {
  test("starts from the limit in force, or empty without one", () => {
    expect(overageLimitInputText(creditOverdraft(), L)).toBe("5,000");
    expect(
      overageLimitInputText(creditOverdraft({ overdraftLimit: null }), L),
    ).toBe("");
  });

  test.each([
    ["the plan's default", {}, "5,000"],
    ["the company's own limit", { companyLimit: 8000 }, "8,000"],
    [
      "the company's limit held to the plan's maximum",
      { companyLimit: 30000, planMaxLimit: 20000 },
      "20,000",
    ],
    ["a provider's cap below the default", { adminLimit: 3000 }, "3,000"],
    ["no limit of its own", { planDefaultLimit: null }, ""],
  ])("under a contract starts from %s", (_, fields, text) => {
    expect(
      overageLimitInputText(
        creditOverdraft({
          debt: 1240,
          limitSource: "contract",
          overdraftLimit: 2500,
          ...fields,
        }),
        L,
      ),
    ).toBe(text);
  });
});

describe("parseCredits", () => {
  test("is null for anything but a plain number", () => {
    expect(parseCredits("1,234.5", L)).toBe(1234.5);
    expect(parseCredits("1.2.3", L)).toBeNull();
  });

  test("refuses separators where the locale does not put them", () => {
    expect(parseCredits("1.5", "de-DE")).toBeNull();
    expect(parseCredits("1,5", L)).toBeNull();
    expect(parseCredits("12,34", L)).toBeNull();
    expect(parseCredits("1,500", L)).toBe(1500);
    expect(parseCredits("1.500", "de-DE")).toBe(1500);
    expect(parseCredits("1,5", "de-DE")).toBe(1.5);
    expect(parseCredits("1,00,000", "en-IN")).toBe(100000);
    expect(parseCredits("12 000,5", "fr-FR")).toBe(12000.5);
    expect(parseCredits("2'000", "de-CH")).toBe(2000);
    expect(parseCredits("2’000", "de-CH")).toBe(2000);
  });

  test("reads a trailing decimal mark as a whole number", () => {
    expect(parseCredits("5.", L)).toBe(5);
    expect(parseCredits("5,", "de-DE")).toBe(5);
    expect(parseCredits(".", L)).toBeNull();
  });

  test("reads a fraction with no leading zero", () => {
    expect(parseCredits(".5", L)).toBe(0.5);
    expect(parseCredits(",5", "de-DE")).toBe(0.5);
  });

  test("reads the locale's own digits as well as 0-9", () => {
    for (const locale of ["ar-EG", "fa", "bn", "hi-IN-u-nu-deva"]) {
      const text = overageLimitInputText(
        creditOverdraft({ overdraftLimit: 5000.5 }),
        locale,
      );
      expect(parseCredits(text, locale)).toBe(5000.5);
      expect(parseCredits("5000", locale)).toBe(5000);
    }
  });
});

describe("source", () => {
  test("is the plan when its maximum holds the company's limit down", () => {
    expect(
      deriveOverageLimit(
        {
          balance: creditBalance(),
          overdraft: creditOverdraft({
            companyLimit: 30000,
            limitSource: "plan",
            overdraftLimit: 20000,
          }),
        },
        { locale: L },
      ),
    ).toMatchObject({ canReset: true, source: "plan" });
  });
});

describe("resetTarget", () => {
  const target = (fields: Parameters<typeof creditOverdraft>[0]) =>
    deriveOverageLimit(
      { balance: creditBalance(), overdraft: creditOverdraft(fields) },
      { locale: L },
    ).resetTarget;

  test("is the plan's default, the provider's lower cap, or no limit", () => {
    expect(target({})).toBe("plan");
    expect(target({ adminLimit: 9000 })).toBe("plan");
    expect(target({ adminLimit: 500 })).toBe("provider");
    expect(
      target({
        adminLimit: 500,
        planDefaultLimit: undefined,
        planMaxLimit: undefined,
      }),
    ).toBe("provider");
    expect(
      target({ planDefaultLimit: undefined, planMaxLimit: undefined }),
    ).toBe("none");
  });
});

describe("serverMessage", () => {
  test("is the server's error text, and nothing for the client's fallback", () => {
    expect(
      serverMessage(
        new SchematicApiError(400, "/x", { error: "limit above maximum" }),
      ),
    ).toBe("limit above maximum");
    expect(serverMessage(new SchematicApiError(500, "/x", null))).toBe(
      undefined,
    );
    expect(
      serverMessage(
        new SchematicApiError(503, "/x", { error: "Please try again." }),
      ),
    ).toBeUndefined();
    for (const status of [401, 403, 404, 429]) {
      expect(
        serverMessage(
          new SchematicApiError(status, "/x", { error: "Unauthorized" }),
        ),
      ).toBeUndefined();
    }
    expect(serverMessage(new Error("offline"))).toBeUndefined();
    expect(serverMessage(undefined)).toBeUndefined();
  });
});
