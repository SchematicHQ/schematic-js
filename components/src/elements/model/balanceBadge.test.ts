import {
  arrearsCreditBalance,
  creditBalance,
  daysFromNow,
  spendPolicy,
} from "../fixtures/builders";

import { deriveBalanceBadge, pickBadgeCredit } from "./balanceBadge";

const L = "en-US";

const ai = () =>
  creditBalance({ creditId: "bcr_ai", remaining: 2450, total: 5000 });

const USER = "user_1";

const cap = (overrides: Parameters<typeof spendPolicy>[0] = {}) =>
  spendPolicy({
    consumed: 44,
    resetsAt: daysFromNow(0.25),
    scopeType: "user",
    userId: USER,
    windowAmount: 50,
    windowUnit: "day",
    ...overrides,
  });

const perUse = (maxPerDraw: number) =>
  cap({ consumed: null, maxPerDraw, windowAmount: null, windowUnit: null });

describe("pickBadgeCredit", () => {
  test("takes the only credit the company holds", () => {
    const unheld = creditBalance({ grants: [], remaining: 0, total: 0 });
    expect(pickBadgeCredit([unheld, ai()])?.creditId).toBe("bcr_ai");
  });

  test("takes none of several without a creditId", () => {
    expect(pickBadgeCredit([ai(), creditBalance()])).toBeUndefined();
  });

  test("takes the named credit, or none when it is missing", () => {
    const other = creditBalance({ creditId: "bcr_other" });
    expect(pickBadgeCredit([ai(), other], "bcr_other")).toBe(other);
    expect(pickBadgeCredit([ai()], "bcr_missing")).toBeUndefined();
  });
});

describe("deriveBalanceBadge", () => {
  test("shows the balance with the share used", () => {
    const view = deriveBalanceBadge([ai()], { locale: L });
    expect(view).toMatchObject({
      constraint: { kind: "balance" },
      percent: 51,
      remaining: { amount: "2,450", units: "AI credits" },
      tone: "ok",
      total: "5,000",
    });
    expect(view?.resetsAt).toEqual(daysFromNow(10));
  });

  test("renders nothing for a credit the company holds none of", () => {
    const unheld = creditBalance({ grants: [], remaining: 0, total: 0 });
    expect(
      deriveBalanceBadge([unheld], { creditId: unheld.creditId, locale: L }),
    ).toBeNull();
  });

  test("turns amber at warnAt", () => {
    const balance = creditBalance({ remaining: 1000, total: 5000 });
    expect(deriveBalanceBadge([balance], { locale: L })?.tone).toBe("warning");
    expect(deriveBalanceBadge([balance], { locale: L, warnAt: 90 })?.tone).toBe(
      "ok",
    );
  });

  test("blocks on an empty balance", () => {
    const balance = creditBalance({ remaining: 0, total: 5000 });
    expect(deriveBalanceBadge([balance], { locale: L })).toMatchObject({
      constraint: { kind: "balance" },
      percent: 100,
      tone: "blocked",
    });
  });

  test("takes a cap tighter than the balance", () => {
    const policy = cap();
    const view = deriveBalanceBadge([ai()], {
      locale: L,
      policies: [policy],
      userId: USER,
    });
    expect(view).toMatchObject({
      constraint: { kind: "cap", cap: { id: policy.id, period: "daily" } },
      percent: 88,
      tone: "warning",
    });
    expect(view?.resetsAt).toEqual(policy.resetsAt);
  });

  test("keeps the balance while a tighter cap is under warnAt", () => {
    const view = deriveBalanceBadge([ai()], {
      locale: L,
      policies: [cap({ consumed: 30 })],
      userId: USER,
    });
    expect(view).toMatchObject({
      constraint: { kind: "balance" },
      percent: 51,
      tone: "ok",
    });
    expect(view?.resetsAt).toEqual(daysFromNow(10));
  });

  test("keeps the balance when it is tighter than a cap", () => {
    const view = deriveBalanceBadge([ai()], {
      locale: L,
      policies: [cap({ consumed: 5 })],
      userId: USER,
    });
    expect(view?.constraint).toEqual({ kind: "balance" });
    expect(view?.caps).toHaveLength(1);
  });

  test("blocks on a reached cap", () => {
    const view = deriveBalanceBadge([ai()], {
      locale: L,
      policies: [cap({ consumed: 50 })],
      userId: USER,
    });
    expect(view).toMatchObject({ percent: 100, tone: "blocked" });
    expect(view?.constraint.kind).toBe("cap");
  });

  test("lists caps tightest first and reads a billing period as monthly", () => {
    const view = deriveBalanceBadge([ai()], {
      locale: L,
      policies: [
        cap({
          consumed: 100,
          scopeType: "company",
          userId: null,
          windowAmount: 400,
          windowUnit: "billing_period",
        }),
        cap(),
      ],
      userId: USER,
    });
    expect(view?.caps.map((cap) => [cap.scope, cap.period])).toEqual([
      ["user", "daily"],
      ["company", "monthly"],
    ]);
  });

  test("leaves per-use caps out of the state", () => {
    const view = deriveBalanceBadge([ai()], {
      locale: L,
      policies: [perUse(25), perUse(10)],
      userId: USER,
    });
    expect(view).toMatchObject({
      caps: [],
      constraint: { kind: "balance" },
      perUse: { amount: "10", units: "AI credits" },
    });
  });

  test("ignores another credit's policies, unknown windows and empty caps", () => {
    const view = deriveBalanceBadge([ai()], {
      locale: L,
      policies: [
        cap({ billingCreditId: "bcr_other", consumed: 50 }),
        cap({ windowUnit: "fortnight" as never }),
        cap({ windowAmount: 0 }),
        cap({ scopeType: "group", userId: null }),
      ],
      userId: USER,
    });
    expect(view?.caps).toEqual([]);
  });

  test("counts a member's caps only for that member", () => {
    const policies = [cap({ consumed: 50 }), perUse(5)];
    for (const userId of [undefined, "user_2"]) {
      expect(
        deriveBalanceBadge([ai()], { locale: L, policies, userId }),
      ).toMatchObject({ caps: [], perUse: null, tone: "ok" });
    }
  });

  test("counts the company's caps for everyone", () => {
    const view = deriveBalanceBadge([ai()], {
      locale: L,
      policies: [cap({ consumed: 50, scopeType: "company", userId: null })],
    });
    expect(view).toMatchObject({
      tone: "blocked",
      constraint: { kind: "cap" },
    });
  });
});

describe("deriveBalanceBadge when constraints tie or overlap", () => {
  const monthly = (overrides: Parameters<typeof cap>[0] = {}) =>
    cap({
      consumed: 400,
      resetsAt: daysFromNow(20),
      windowAmount: 400,
      windowUnit: "month",
      ...overrides,
    });

  test("shows the blocked cap that unlocks last, in either order", () => {
    const daily = cap({ consumed: 50 });
    const month = monthly();
    for (const policies of [
      [daily, month],
      [month, daily],
    ]) {
      const view = deriveBalanceBadge([ai()], {
        locale: L,
        policies,
        userId: USER,
      });
      expect(view?.constraint).toMatchObject({
        kind: "cap",
        cap: { id: month.id },
      });
      expect(view?.resetsAt).toEqual(month.resetsAt);
    }
  });

  test("shows a blocked cap over an empty balance that renews sooner", () => {
    const balance = creditBalance({
      creditId: "bcr_ai",
      remaining: 0,
      resetsAt: daysFromNow(3),
      total: 5000,
    });
    const view = deriveBalanceBadge([balance], {
      locale: L,
      policies: [monthly()],
      userId: USER,
    });
    expect(view).toMatchObject({
      constraint: { kind: "cap" },
      tone: "blocked",
    });
  });

  test("shows the empty balance when it renews after the cap", () => {
    const balance = creditBalance({
      creditId: "bcr_ai",
      remaining: 0,
      resetsAt: daysFromNow(30),
      total: 5000,
    });
    const view = deriveBalanceBadge([balance], {
      locale: L,
      policies: [monthly()],
      userId: USER,
    });
    expect(view?.constraint).toEqual({ kind: "balance" });
  });

  test("prefers a blocked cap that never resets over an empty balance", () => {
    const balance = creditBalance({
      creditId: "bcr_ai",
      remaining: 0,
      resetsAt: daysFromNow(3),
      total: 5000,
    });
    const view = deriveBalanceBadge([balance], {
      locale: L,
      policies: [monthly({ resetsAt: null })],
      userId: USER,
    });
    expect(view).toMatchObject({
      constraint: { kind: "cap" },
      resetsAt: null,
      tone: "blocked",
    });
  });

  test("prefers a reached overage limit, with no date, over a blocked cap", () => {
    const view = deriveBalanceBadge([arrearsCreditBalance({ debt: 5000 })], {
      locale: L,
      policies: [monthly()],
      userId: USER,
    });
    expect(view).toMatchObject({
      constraint: { kind: "overage" },
      resetsAt: null,
      tone: "blocked",
    });
  });

  test("clamps warnAt, so a reached cap blocks above 100", () => {
    const view = deriveBalanceBadge([ai()], {
      locale: L,
      policies: [cap({ consumed: 50 })],
      userId: USER,
      warnAt: 120,
    });
    expect(view).toMatchObject({
      constraint: { kind: "cap" },
      tone: "blocked",
    });
  });
});

describe("deriveBalanceBadge past zero on a credit billed in arrears", () => {
  test("warns with the extra used, the meter full without a limit", () => {
    const balance = arrearsCreditBalance({
      debt: 120,
      overdraft: { overdraftLimit: null },
    });
    expect(deriveBalanceBadge([balance], { locale: L })).toMatchObject({
      constraint: { kind: "overage" },
      overage: { extra: { amount: "120" }, limit: null, reached: false },
      percent: 100,
      tone: "warning",
    });
  });

  test("fills the meter with the share of the overage limit", () => {
    const balance = arrearsCreditBalance({ debt: 1000 });
    expect(deriveBalanceBadge([balance], { locale: L })).toMatchObject({
      constraint: { kind: "overage" },
      overage: { limit: "5,000", reached: false },
      percent: 20,
      tone: "warning",
    });
  });

  test("blocks at the overage limit, with no date to unlock on", () => {
    const balance = arrearsCreditBalance({ debt: 5000 });
    expect(deriveBalanceBadge([balance], { locale: L })).toMatchObject({
      constraint: { kind: "overage" },
      overage: { reached: true },
      resetsAt: null,
      tone: "blocked",
    });
  });

  test("warns at zero with no extra used yet", () => {
    const balance = arrearsCreditBalance({ debt: 0 });
    expect(deriveBalanceBadge([balance], { locale: L })).toMatchObject({
      constraint: { kind: "overage" },
      overage: { extra: null, reached: false },
      remaining: { amount: "0" },
      tone: "warning",
    });
  });

  test("stays out of overage while postpaid billing is off", () => {
    const balance = arrearsCreditBalance({
      debt: 0,
      overdraft: { postpaidEnabled: false },
    });
    expect(deriveBalanceBadge([balance], { locale: L })).toMatchObject({
      constraint: { kind: "balance" },
      overage: null,
      tone: "blocked",
    });
  });

  test("lets a blocked cap win over overage", () => {
    const balance = arrearsCreditBalance({ debt: 120 });
    const view = deriveBalanceBadge([balance], {
      locale: L,
      policies: [cap({ consumed: 50 })],
      userId: USER,
    });
    expect(view).toMatchObject({
      constraint: { kind: "cap" },
      tone: "blocked",
    });
    expect(view?.overage).not.toBeNull();
  });
});
