import {
  NOW,
  arrearsCreditBalance,
  creditUsageHistory,
  featureUsageHistory,
  recentCreditDays,
  recentFeatureDays,
  utcDayFromNow,
} from "../fixtures/builders";

import {
  BURNDOWN_SERIES_LIMIT,
  capBurndownReach,
  deriveCreditBurndown,
  deriveFeatureBurndown,
} from "./creditBurndown";

const L = "en-US";

describe("deriveCreditBurndown", () => {
  test("splits each day by feature, heaviest first, and keeps the balance", () => {
    const view = deriveCreditBurndown(creditUsageHistory(), { locale: L });
    expect(view.series.map((one) => one.name)).toEqual([
      "Video generation",
      "Chat",
      "Search",
    ]);
    expect(view.days).toHaveLength(15);
    expect(view.days[0]).toMatchObject({
      balance: 970,
      consumed: 30,
      dateText: "Aug 7",
    });
    expect(view.days[0].segments.map((segment) => segment.amount)).toEqual([
      18, 9, 3,
    ]);
    expect(view.maxBalance).toBe(970);
    expect(view.maxConsumed).toBe(30);
    expect(view.empty).toBe(false);
  });

  test("sets a day's grants and zero-outs apart from its consumption", () => {
    const history = creditUsageHistory();
    history.events.push(
      {
        amount: 500,
        eventAt: new Date(utcDayFromNow(-2).getTime() + 3_600_000),
        grantReason: "purchased",
        kind: "grant",
      },
      {
        amount: -120,
        eventAt: utcDayFromNow(-5),
        kind: "zero_out",
        zeroedOutReason: "expired",
      },
    );
    const view = deriveCreditBurndown(history, { locale: L });
    expect(view.days[0]).toMatchObject({ change: 1000, changeText: "+1,000" });
    expect(view.days[12]).toMatchObject({ change: 500, changeText: "+500" });
    expect(view.days[9]).toMatchObject({ change: -120, changeText: "-120" });
    expect(view.days[10]).toMatchObject({ change: 0, changeText: "" });
  });

  test("draws one series when not grouped", () => {
    const view = deriveCreditBurndown(creditUsageHistory(), {
      groupBy: "none",
      locale: L,
    });
    expect(view.series).toEqual([
      { key: "total", name: null, other: false, slot: 0 },
    ]);
    expect(view.days[3].segments).toEqual([
      { amount: 30, amountText: "30", seriesKey: "total" },
    ]);
  });

  test("folds features past the limit, and unsplit draws, into Other", () => {
    const history = creditUsageHistory();
    history.days = [
      {
        balance: 90,
        byFeature: Array.from({ length: 6 }, (_, i) => ({
          amount: 6 - i,
          featureId: `feat_${i}`,
          featureName: `Feature ${i}`,
        })),
        consumed: 25,
        date: utcDayFromNow(0),
      },
    ];
    const view = deriveCreditBurndown(history, { locale: L });
    expect(view.series).toHaveLength(BURNDOWN_SERIES_LIMIT + 1);
    expect(view.series[BURNDOWN_SERIES_LIMIT]).toMatchObject({
      key: "other",
      other: true,
    });
    const other = view.days[0].segments.find(
      (segment) => segment.seriesKey === "other",
    );
    expect(other?.amount).toBe(7);
  });

  test("forecasts from the last seven days, the axis running on to the zero day", () => {
    const view = deriveCreditBurndown(creditUsageHistory(), { locale: L });
    expect(view.forecast).toMatchObject({
      beforeReset: false,
      kind: "runsOut",
    });
    if (view.forecast?.kind !== "runsOut") throw new Error("forecast");
    expect(view.forecast.ratePerDay).toBeCloseTo(195 / 6.5);
    expect(view.resetText).toBe("Aug 31");
    expect(view.extraDays).toBe(15);
    expect(view.endText).toBe("Sep 5");
    expect(view.endWarn).toBe(false);
  });

  test("warns when the balance runs out before the reset", () => {
    const view = deriveCreditBurndown(creditUsageHistory({ burn: 60 }), {
      locale: L,
    });
    if (view.forecast?.kind !== "runsOut") throw new Error("forecast");
    expect(view.forecast.beforeReset).toBe(true);
    expect(view.forecast.zeroText).toBe("Aug 23");
    expect(view.extraDays).toBe(2);
    expect(view.endText).toBe("Aug 23");
    expect(view.endWarn).toBe(true);
  });

  test("has no forecast with no recent burn, and says when nothing is left", () => {
    const idle = deriveCreditBurndown(creditUsageHistory({ burn: 0 }), {
      locale: L,
    });
    expect(idle.forecast).toBeNull();
    expect(idle.empty).toBe(true);
    expect(idle.extraDays).toBe(0);
    expect(idle.endText).toBe("Aug 21");

    const spent = deriveCreditBurndown(creditUsageHistory({ burn: 100 }), {
      locale: L,
    });
    expect(spent.forecast).toEqual({
      kind: "depleted",
      pastZero: 0,
      pastZeroText: "0",
    });
    expect(spent.arrears).toBeNull();
  });

  test("scales from a balance below zero up to a grant's peak", () => {
    const view = deriveCreditBurndown(
      creditUsageHistory({
        days: [
          { balance: 0, byFeature: [], consumed: 0, date: utcDayFromNow(-2) },
          {
            balance: -146,
            byFeature: [],
            consumed: 151,
            date: utcDayFromNow(-1),
          },
          { balance: -146, byFeature: [], consumed: 0, date: utcDayFromNow(0) },
        ],
        events: [
          {
            amount: 5,
            eventAt: utcDayFromNow(-1),
            grantReason: "free",
            kind: "grant",
          },
        ],
        openingBalance: 0,
      }),
      { locale: L },
    );
    expect(view.minBalance).toBe(-146);
    expect(view.maxBalance).toBe(5);
    expect(view.forecast).toMatchObject({ kind: "depleted", pastZero: 0 });
  });

  describe("billed in arrears", () => {
    const below = (balance: number) =>
      creditUsageHistory({
        burn: 60,
        days: creditUsageHistory({ burn: 60 }).days.map((day) => ({
          ...day,
          balance: day.balance - 130 + balance,
        })),
      });

    test("forecasts to the overage limit and draws it", () => {
      const view = deriveCreditBurndown(below(130), {
        balance: arrearsCreditBalance({
          debt: 0,
          overdraft: { overdraftLimit: 200 },
        }),
        locale: L,
      });
      expect(view.arrears).toMatchObject({
        enabled: true,
        limit: 200,
        limitText: "200",
        tone: "ok",
      });
      expect(view.forecast).toMatchObject({
        kind: "runsOut",
        toLimit: true,
        zeroText: "Aug 27",
      });
      expect(view.minBalance).toBe(-200);
    });

    test("turns amber at the warning share and depletes at the limit", () => {
      const warning = deriveCreditBurndown(below(-170), {
        balance: arrearsCreditBalance({
          debt: 170,
          overdraft: { overdraftLimit: 200 },
        }),
        locale: L,
      });
      expect(warning.arrears).toMatchObject({
        debtMoney: "$3.40",
        debtText: "170",
        tone: "warning",
      });
      expect(warning.forecast).toMatchObject({ kind: "runsOut" });

      const blocked = deriveCreditBurndown(below(-200), {
        balance: arrearsCreditBalance({
          debt: 200,
          overdraft: { overdraftLimit: 200 },
        }),
        locale: L,
      });
      expect(blocked.arrears?.tone).toBe("blocked");
      expect(blocked.forecast).toMatchObject({
        kind: "depleted",
        pastZero: 200,
      });
    });

    test("is not blocked at a zero limit with nothing owed", () => {
      const view = deriveCreditBurndown(creditUsageHistory({ burn: 60 }), {
        balance: arrearsCreditBalance({
          debt: 0,
          overdraft: { overdraftLimit: 0 },
        }),
        locale: L,
      });
      expect(view.arrears?.tone).toBe("ok");
    });

    test("stops at zero with arrears off, its debt still owed", () => {
      const view = deriveCreditBurndown(below(-146), {
        balance: arrearsCreditBalance({
          debt: 146,
          overdraft: { overdraftLimit: 0, postpaidEnabled: false },
        }),
        locale: L,
      });
      expect(view.arrears).toMatchObject({ enabled: false, limit: undefined });
      expect(view.forecast).toMatchObject({
        kind: "depleted",
        pastZero: 146,
      });

      const above = deriveCreditBurndown(below(130), {
        balance: arrearsCreditBalance({
          debt: 0,
          overdraft: { overdraftLimit: 0, postpaidEnabled: false },
        }),
        locale: L,
      });
      expect(above.forecast).toMatchObject({ kind: "runsOut", toLimit: false });
      expect(above.minBalance).toBe(0);
    });

    test("has no run-out with no overage limit", () => {
      const view = deriveCreditBurndown(below(130), {
        balance: arrearsCreditBalance({
          debt: 0,
          overdraft: { overdraftLimit: null },
        }),
        locale: L,
      });
      expect(view.forecast).toBeNull();
    });

    test("names a day's settled or forgiven overage", () => {
      const history = creditUsageHistory();
      history.events.push(
        {
          amount: 146,
          eventAt: utcDayFromNow(-3),
          grantReason: "postpaid_settlement",
          kind: "grant",
        },
        {
          amount: 20,
          eventAt: utcDayFromNow(-2),
          grantReason: "postpaid_forgiven",
          kind: "grant",
        },
        {
          amount: 30,
          eventAt: utcDayFromNow(-1),
          grantReason: "postpaid_settlement",
          kind: "grant",
        },
        {
          amount: 500,
          eventAt: utcDayFromNow(-1),
          grantReason: "purchased",
          kind: "grant",
        },
      );
      const view = deriveCreditBurndown(history, { locale: L });
      expect(view.days[11].changeReason).toBe("settled");
      expect(view.days[12].changeReason).toBe("forgiven");
      expect(view.days[13]).toMatchObject({ change: 530 });
      expect(view.days[13].changeReason).toBeUndefined();
    });
  });

  test("names the start's year when the range crosses one", () => {
    const view = deriveCreditBurndown(
      creditUsageHistory({
        days: [
          {
            balance: 10,
            byFeature: [],
            consumed: 0,
            date: utcDayFromNow(-365),
          },
          { balance: 10, byFeature: [], consumed: 0, date: utcDayFromNow(0) },
        ],
        events: [],
        openingBalance: 10,
      }),
      { locale: L },
    );
    expect(view.rangeStartText).toBe("Aug 21, 2025");
    expect(view.rangeEndText).toBe("Aug 21, 2026");
    expect(
      deriveCreditBurndown(creditUsageHistory(), { locale: L }).rangeStartText,
    ).toBe("Aug 7");
  });

  test("reaches out to the zero day when nothing resets", () => {
    const view = deriveCreditBurndown(
      creditUsageHistory({ burn: 60, resetsAt: undefined }),
      { locale: L },
    );
    expect(view.resetsAt).toBeUndefined();
    expect(view.extraDays).toBe(2);
  });

  test.each([
    { hour: 3, extraDays: 2, endText: "Aug 23" },
    { hour: 23, extraDays: 3, endText: "Aug 24" },
  ])(
    "ends the axis on the run-out day for a request at $hour:00",
    ({ hour, extraDays, endText }) => {
      const view = deriveCreditBurndown(
        creditUsageHistory({
          burn: 60,
          endTime: new Date(utcDayFromNow(0).getTime() + hour * 3_600_000),
          resetsAt: undefined,
        }),
        { locale: L },
      );
      if (view.forecast?.kind !== "runsOut") throw new Error("forecast");
      expect(view.forecast.zeroText).toBe(endText);
      expect(view.extraDays).toBe(extraDays);
      expect(view.endText).toBe(endText);
    },
  );

  test("draws a below-zero opening and its first day's grant", () => {
    const history = creditUsageHistory();
    history.openingBalance = -200;
    history.days = history.days.map((day) => ({
      ...day,
      balance: day.balance - 200,
    }));
    const view = deriveCreditBurndown(history, { locale: L });
    expect(view.minBalance).toBe(-200);
    expect(view.maxBalance).toBe(800);
  });

  test("ignores a reset already past", () => {
    const view = deriveCreditBurndown(
      creditUsageHistory({ resetsAt: new Date(NOW.getTime() - 1) }),
      { locale: L },
    );
    expect(view.resetsAt).toBeUndefined();
    if (view.forecast?.kind !== "runsOut") throw new Error("forecast");
    expect(view.forecast.beforeReset).toBe(false);
  });
});

describe("minimum history", () => {
  test("waits for a credit first granted today", () => {
    const view = deriveCreditBurndown(
      creditUsageHistory({ burn: 20, firstActiveAt: utcDayFromNow(0) }),
      { locale: L },
    );
    expect(view).toMatchObject({ activeDays: 1, enoughHistory: false });
    expect(view.forecast).toBeNull();
  });

  test("counts from the first grant, past a quiet week", () => {
    const history = creditUsageHistory({
      burn: 20,
      firstActiveAt: utcDayFromNow(-30),
      recentDays: Array.from({ length: 7 }, (_, i) => ({
        balance: i < 5 ? 0 : 480,
        consumed: i < 5 ? 0 : 20,
        date: utcDayFromNow(i - 6),
      })),
    });
    const view = deriveCreditBurndown(history, { locale: L });
    expect(view).toMatchObject({ activeDays: 31, enoughHistory: true });
    if (view.forecast?.kind !== "runsOut") throw new Error("forecast");
    expect(view.forecast.ratePerDay).toBeCloseTo(40 / 6.5);
  });

  test("rates a new credit from its first grant", () => {
    const view = deriveCreditBurndown(
      creditUsageHistory({
        burn: 20,
        firstActiveAt: utcDayFromNow(-3),
        recentDays: Array.from({ length: 7 }, (_, i) => ({
          balance: i < 3 ? 0 : 500,
          consumed: i < 3 ? 0 : 20,
          date: utcDayFromNow(i - 6),
        })),
      }),
      { locale: L },
    );
    expect(view).toMatchObject({ activeDays: 4, enoughHistory: true });
    if (view.forecast?.kind !== "runsOut") throw new Error("forecast");
    expect(view.forecast.ratePerDay).toBeCloseTo(80 / 3.5);
  });

  test("still says a credit has run out on its first day", () => {
    const view = deriveCreditBurndown(
      {
        ...creditUsageHistory(),
        days: [
          { balance: -4, byFeature: [], consumed: 14, date: utcDayFromNow(0) },
        ],
        events: [],
        firstActiveAt: utcDayFromNow(0),
        openingBalance: 0,
        recentDays: [{ balance: -4, consumed: 14, date: utcDayFromNow(0) }],
      },
      {
        balance: arrearsCreditBalance({
          debt: 4,
          overdraft: { overdraftLimit: 4 },
        }),
        locale: L,
      },
    );
    expect(view.enoughHistory).toBe(false);
    expect(view.forecast).toMatchObject({ kind: "depleted" });
  });

  test("falls back to the week's first active day without firstActiveAt", () => {
    const view = deriveCreditBurndown(
      creditUsageHistory({
        burn: 20,
        firstActiveAt: undefined,
        recentDays: Array.from({ length: 7 }, (_, i) => ({
          balance: i < 5 ? 0 : 480,
          consumed: i < 5 ? 0 : 20,
          date: utcDayFromNow(i - 6),
        })),
      }),
      { locale: L },
    );
    expect(view).toMatchObject({ activeDays: 2, enoughHistory: false });
  });

  test("keeps waiting past a week for a minimum above it", () => {
    const view = deriveCreditBurndown(
      creditUsageHistory({ burn: 20, firstActiveAt: utcDayFromNow(-8) }),
      { locale: L, minHistoryDays: 10 },
    );
    expect(view).toMatchObject({ activeDays: 9, enoughHistory: false });
  });

  test("waits for a feature first used yesterday", () => {
    const view = deriveFeatureBurndown(
      featureUsageHistory({ firstActiveAt: utcDayFromNow(-1) }),
      { locale: L, now: NOW },
    );
    expect(view).toMatchObject({ activeDays: 2, enoughHistory: false });
    expect(view.forecast).toBeNull();
  });

  test("rates a feature's idle days after its first use as no usage", () => {
    const history = featureUsageHistory({
      limit: 100,
      recentDays: Array.from({ length: 7 }, (_, i) => ({
        date: utcDayFromNow(i - 6),
        usage: i < 5 ? 0 : 40,
      })),
    });
    history.days = history.days.slice(-7).map((day, i) => ({
      ...day,
      periodToDate: i < 5 ? 0 : (i - 4) * 40,
      usage: i < 5 ? 0 : 40,
    }));
    const view = deriveFeatureBurndown(history, { locale: L, now: NOW });
    expect(view.enoughHistory).toBe(true);
    expect(view.forecast?.ratePerDay).toBeCloseTo(80 / 6.5);
  });

  test("opens a never-used feature's chart past a week's minimum", () => {
    const history = featureUsageHistory({ firstActiveAt: undefined });
    history.days = history.days.map((day) => ({
      ...day,
      periodToDate: 0,
      usage: 0,
    }));
    history.recentDays = recentFeatureDays(history.days);
    expect(
      deriveFeatureBurndown(history, {
        locale: L,
        minHistoryDays: 10,
        now: NOW,
      }).enoughHistory,
    ).toBe(true);
  });

  test("derives without days", () => {
    expect(() =>
      deriveCreditBurndown(
        { ...creditUsageHistory(), days: [], events: [], recentDays: [] },
        { locale: L, minHistoryDays: 0 },
      ),
    ).not.toThrow();
    expect(() =>
      deriveFeatureBurndown(
        { ...featureUsageHistory(), days: [], recentDays: [] },
        { locale: L, minHistoryDays: 0 },
      ),
    ).not.toThrow();
  });
});

describe("capBurndownReach", () => {
  test("cuts a long reach to the axis it is given, dropping the warning", () => {
    const view = deriveCreditBurndown(creditUsageHistory({ burn: 60 }), {
      locale: L,
    });
    expect(capBurndownReach(view, 5, L)).toEqual({
      endText: "Aug 23",
      endWarn: true,
      extraDays: 2,
    });
    expect(capBurndownReach(view, 1, L)).toEqual({
      endText: "Aug 22",
      endWarn: false,
      extraDays: 1,
    });
  });
});

describe("deriveFeatureBurndown", () => {
  test("reads usage against the limit and forecasts the day it is reached", () => {
    const view = deriveFeatureBurndown(featureUsageHistory(), { locale: L });
    expect(view.days).toHaveLength(21);
    expect(view.limitText).toBe("1,000");
    expect(view.usedText).toBe("720");
    expect(view.overLimit).toBe(false);
    expect(view.resetText).toBe("Sep 1");
    expect(view.forecast).toMatchObject({
      beforeReset: true,
      reachText: "Aug 30",
    });
    expect(view.extraDays).toBe(9);
    expect(view.endText).toBe("Aug 30");
    expect(view.endWarn).toBe(true);
    expect(view.maxTotal).toBe(1000);
    expect(view.maxUsage).toBe(40);
  });

  test("flags the limit reached, and stops at today for a trailing window", () => {
    const view = deriveFeatureBurndown(
      featureUsageHistory({ endTime: NOW, limit: 500 }),
      { locale: L },
    );
    expect(view.overLimit).toBe(true);
    expect(view.forecast).toBeNull();
    expect(view.resetsAt).toBeUndefined();
    expect(view.extraDays).toBe(0);
  });

  test("takes a trailing window's reset from the feature's usage", () => {
    const history = featureUsageHistory({ endTime: NOW });
    const after = deriveFeatureBurndown(history, {
      locale: L,
      resetsAt: utcDayFromNow(5),
    });
    expect(after.resetText).toBe("Aug 26");
    expect(after.forecast).toBeNull();
    expect(after.extraDays).toBe(0);

    const before = deriveFeatureBurndown(history, {
      locale: L,
      resetsAt: utcDayFromNow(11),
    });
    expect(before.forecast).toMatchObject({
      beforeReset: true,
      reachText: "Aug 30",
    });
  });

  test("ends the axis on the day a whole-day forecast names", () => {
    const history = featureUsageHistory({ limit: 900 });
    history.days = history.days.slice(-7).map((day, i) => ({
      ...day,
      periodToDate: (i + 1) * 100,
      usage: 100,
    }));
    history.recentDays = recentFeatureDays(history.days);
    const view = deriveFeatureBurndown(history, {
      locale: L,
      now: utcDayFromNow(1),
    });
    expect(view.forecast?.daysLeft).toBe(2);
    expect(view.forecast?.reachText).toBe("Aug 24");
    expect(view.extraDays).toBe(3);
    expect(view.endText).toBe("Aug 24");
  });

  test("forecasts a feature's limit from now, not the end of today", () => {
    const history = featureUsageHistory({ limit: 900 });
    history.days = history.days.slice(-7).map((day, i) => ({
      ...day,
      periodToDate: (i + 1) * 100,
      usage: 100,
    }));
    history.recentDays = recentFeatureDays(history.days);
    const now = new Date(utcDayFromNow(0).getTime() + 60 * 60 * 1000);
    const view = deriveFeatureBurndown(history, { locale: L, now });
    if (view.forecast === null) throw new Error("forecast");
    expect(view.forecast.reachAt.getTime()).toBeCloseTo(
      now.getTime() + view.forecast.daysLeft * 24 * 60 * 60 * 1000,
      -1,
    );
    expect(view.forecast.reachText).toBe("Aug 22");
  });

  test("counts a feature's idle days in its rate", () => {
    const history = featureUsageHistory({ limit: 100 });
    history.days = history.days.slice(-7).map((day, i) => ({
      ...day,
      periodToDate: i < 5 ? 0 : (i - 4) * 40,
      usage: i < 5 ? 0 : 40,
    }));
    history.recentDays = recentFeatureDays(history.days);
    const view = deriveFeatureBurndown(history, { locale: L, now: NOW });
    expect(view.forecast?.ratePerDay).toBeCloseTo(80 / 6.5);
  });

  test("reads an unlimited feature with no usage", () => {
    const history = featureUsageHistory({ limit: undefined });
    history.days = history.days.map((day) => ({
      ...day,
      periodToDate: 0,
      usage: 0,
    }));
    const view = deriveFeatureBurndown(history, { locale: L });
    expect(view.limit).toBeUndefined();
    expect(view.forecast).toBeNull();
    expect(view.empty).toBe(true);
    expect(view.maxTotal).toBe(0);
  });
});
