import {
  BillingDataProvider,
  type BillingData,
  type CreditUsageHistory,
  type FeatureUsageHistory,
} from "@schematichq/schematic-react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { CreditBurndown, type CreditBurndownProps } from "./CreditBurndown";
import {
  NOW,
  arrearsCreditBalance,
  creditBalance,
  creditGrant,
  creditUsageHistory,
  featureUsage,
  featureUsageHistory,
  recentCreditDays,
  utcDayFromNow,
} from "./fixtures/builders";

const L = "en-US";

function renderBurndown(
  props: CreditBurndownProps,
  {
    credit,
    data = {},
    feature,
  }: {
    credit?: CreditUsageHistory;
    data?: BillingData;
    feature?: FeatureUsageHistory;
  } = {},
) {
  return render(
    <BillingDataProvider
      creditUsageHistory={credit === undefined ? undefined : { bcr_ai: credit }}
      data={data}
      featureUsageHistory={
        feature === undefined ? undefined : { feat_api: feature }
      }
    >
      <CreditBurndown locale={L} {...props} />
    </BillingDataProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("CreditBurndown, a credit", () => {
  test("draws a zero line and says how far past zero a balance went", () => {
    const { container } = renderBurndown(
      { creditId: "bcr_ai", minHistoryDays: 1 },
      {
        credit: creditUsageHistory({
          days: [
            { balance: 0, byFeature: [], consumed: 0, date: utcDayFromNow(-2) },
            {
              balance: -146,
              byFeature: [],
              consumed: 151,
              date: utcDayFromNow(-1),
            },
            {
              balance: -146,
              byFeature: [],
              consumed: 0,
              date: utcDayFromNow(0),
            },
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
        data: {
          creditBalances: [
            creditBalance({
              creditId: "bcr_ai",
              creditName: "AI credit",
              grants: [
                creditGrant({
                  grantReason: "postpaid_overdraft",
                  quantity: 0,
                  quantityRemaining: -146,
                }),
              ],
            }),
          ],
        },
      },
    );
    const zero = container.querySelector(".schematic-credit-burndown__zero");
    expect(zero).not.toBeNull();
    const y = Number(zero?.getAttribute("y1"));
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(100);
    for (const value of (
      container
        .querySelector(".schematic-credit-burndown__line")
        ?.getAttribute("points") ?? ""
    )
      .split(" ")
      .map((point) => Number(point.split(",")[1]))) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(100);
    }
    expect(
      screen.getByText("None left. 146 extra AI credits used."),
    ).toBeInTheDocument();
  });

  test("headed generically until the credit's name loads", () => {
    renderBurndown({ creditId: "bcr_ai" }, { credit: creditUsageHistory() });
    expect(
      screen.getByRole("heading", { name: "Credit burndown" }),
    ).toBeInTheDocument();
  });

  test("is a chart-shaped skeleton while it loads", () => {
    const { container } = renderBurndown({ creditId: "bcr_ai" });
    expect(
      screen.getByText("Loading usage history").closest("[data-state]"),
    ).toHaveAttribute("data-state", "pending");
    expect(
      container.querySelector(".schematic-credit-burndown__skeleton-plot"),
    ).not.toBeNull();
  });

  test("plots the balance, the draws by feature, and a forecast past the reset", () => {
    const { container } = renderBurndown(
      { creditId: "bcr_ai" },
      {
        credit: creditUsageHistory(),
        data: {
          creditBalances: [
            creditBalance({ creditId: "bcr_ai", creditName: "AI credit" }),
          ],
        },
      },
    );
    expect(
      screen.getByRole("heading", { name: "AI credits" }),
    ).toBeInTheDocument();
    expect(
      container.querySelector(".schematic-credit-burndown__range"),
    ).toHaveTextContent("Aug 7 to Aug 21, 2026");
    expect(
      container.querySelectorAll(".schematic-credit-burndown__bar"),
    ).toHaveLength(45);
    expect(
      container.querySelector(".schematic-credit-burndown__forecast"),
    ).not.toBeNull();
    expect(
      container.querySelector(".schematic-credit-burndown__caption"),
    ).toHaveTextContent("At this rate you have enough until the Aug 31 reset.");
    expect(
      screen.getByText("Aug 31", { selector: "strong" }),
    ).toBeInTheDocument();
    expect(
      container.querySelector(".schematic-credit-burndown__marker--dot"),
    ).toHaveTextContent("565");
    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual(["Video generation", "Chat", "Search", "Balance"]);
    expect(
      container.querySelector(".schematic-credit-burndown__axis"),
    ).toHaveTextContent("Aug 7Aug 21Sep 5");
    expect(screen.queryByText("Add credits")).toBeNull();
  });

  test("warns, and offers more, when the forecast runs out before the reset", () => {
    const onAddCredits = vi.fn();
    const { container } = renderBurndown(
      { creditId: "bcr_ai", onAddCredits },
      { credit: creditUsageHistory({ burn: 60 }) },
    );
    expect(
      container.querySelector(".schematic-credit-burndown__caption--warning"),
    ).toHaveTextContent(
      "At this rate you run out around Aug 23, before the Aug 31 reset.",
    );
    expect(
      container.querySelector(
        ".schematic-credit-burndown__axis-label--warning",
      ),
    ).toHaveTextContent("Aug 23");
    fireEvent.click(screen.getByRole("button", { name: "Add credits" }));
    expect(onAddCredits).toHaveBeenCalledOnce();
  });

  test("steps the balance up on a mid-window grant, and names it on hover", () => {
    const history = creditUsageHistory();
    history.events.push({
      amount: 500,
      eventAt: utcDayFromNow(-2),
      grantReason: "purchased",
      kind: "grant",
    });
    const { container } = renderBurndown(
      { creditId: "bcr_ai" },
      { credit: history },
    );
    expect(
      container.querySelector(".schematic-credit-burndown__marker--up"),
    ).toHaveTextContent("+500");
    const chart = screen.getByRole("group");
    fireEvent.focus(chart);
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(screen.getByRole("tooltip")).toHaveTextContent("Added+500");
  });

  test("links to add credits when given a URL", () => {
    renderBurndown(
      { addCreditsUrl: "/credits", creditId: "bcr_ai" },
      { credit: creditUsageHistory({ burn: 60 }) },
    );
    expect(screen.getByRole("link", { name: "Add credits" })).toHaveAttribute(
      "href",
      "/credits",
    );
  });

  test("keys only the balance when not grouped, and hides the forecast on request", () => {
    const { container } = renderBurndown(
      { creditId: "bcr_ai", groupBy: "none", showForecast: false },
      { credit: creditUsageHistory({ burn: 60 }) },
    );
    expect(
      container.querySelectorAll(".schematic-credit-burndown__bar"),
    ).toHaveLength(15);
    expect(
      container.querySelector(".schematic-credit-burndown__legend"),
    ).toHaveTextContent("Balance");
    expect(
      container.querySelector(".schematic-credit-burndown__forecast"),
    ).toBeNull();
    expect(screen.queryByText(/At this rate/)).toBeNull();
  });

  test("says there was no usage", () => {
    renderBurndown(
      { creditId: "bcr_ai" },
      { credit: creditUsageHistory({ burn: 0 }) },
    );
    expect(screen.getByText("No usage this period.")).toBeInTheDocument();
  });

  test("renders nothing for a credit on the provider's ledger", () => {
    const { container } = renderBurndown(
      { creditId: "bcr_ai" },
      { credit: creditUsageHistory({ days: [], external: true }) },
    );
    expect(container).toBeEmptyDOMElement();
  });

  test("shows a day's numbers on hover and keeps them in a table", () => {
    const { container } = renderBurndown(
      { creditId: "bcr_ai" },
      { credit: creditUsageHistory() },
    );
    const chart = screen.getByRole("group", {
      name: "Usage by day, Aug 7 to Aug 21",
    });
    expect(chart).toHaveAttribute("dir", "ltr");
    fireEvent.focus(chart);
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent("Aug 21");
    expect(tip).toHaveTextContent("Balance565");
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(screen.getByRole("tooltip")).toHaveTextContent("Aug 20");
    expect(container.querySelector("[aria-live=polite]")).toHaveTextContent(
      /^Aug 20, Balance /,
    );
    fireEvent.blur(chart);
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(container.querySelectorAll("tbody tr")).toHaveLength(15);
  });

  test("gives the table a column for anything any day carries", () => {
    const history = creditUsageHistory();
    history.events.push({
      amount: -120,
      eventAt: utcDayFromNow(-5),
      kind: "zero_out",
      zeroedOutReason: "expired",
    });
    history.days = history.days.map((day, i) =>
      i === 0 ? { ...day, byFeature: day.byFeature.slice(0, 1) } : day,
    );
    const { container } = renderBurndown(
      { creditId: "bcr_ai" },
      { credit: history },
    );
    const heads = Array.from(container.querySelectorAll("thead th")).map(
      (th) => th.textContent,
    );
    expect(heads).toEqual([
      "Date",
      "Balance",
      "Used per day",
      "Added",
      "Removed",
      "Video generation",
      "Chat",
      "Search",
      "Other",
    ]);
    const removed = heads.indexOf("Removed");
    const row = container.querySelectorAll("tbody tr")[9];
    expect(row.children[removed]).toHaveTextContent("-120");
  });
});

describe("CreditBurndown, a credit the company holds none of", () => {
  const flat = () =>
    creditUsageHistory({
      days: creditUsageHistory().days.map((day) => ({
        ...day,
        balance: 0,
        byFeature: [],
        consumed: 0,
      })),
      events: [],
      openingBalance: 0,
      resetsAt: undefined,
    });

  test.each([
    ["missing from its balances", []],
    [
      "listed with no grants",
      [creditBalance({ creditId: "bcr_ai", grants: [], remaining: 0 })],
    ],
  ])("says so instead of charting zero when %s", (_, creditBalances) => {
    const { container } = renderBurndown(
      { creditId: "bcr_ai" },
      { credit: flat(), data: { creditBalances } },
    );
    expect(
      screen.getByText("This account holds none of these credits."),
    ).toBeInTheDocument();
    expect(
      container.querySelector(".schematic-credit-burndown__chart"),
    ).toBeNull();
    expect(screen.queryByText("None left.")).toBeNull();
  });

  test("charts a credit it does hold, even at zero", () => {
    const { container } = renderBurndown(
      { creditId: "bcr_ai" },
      {
        credit: flat(),
        data: { creditBalances: [creditBalance({ creditId: "bcr_ai" })] },
      },
    );
    expect(
      container.querySelector(".schematic-credit-burndown__chart"),
    ).not.toBeNull();
  });
});

test("labels a one-day window's balance once", () => {
  const history = creditUsageHistory({ burn: 20 });
  const { container } = renderBurndown(
    { creditId: "bcr_ai", minHistoryDays: 1 },
    {
      credit: {
        ...history,
        days: history.days.slice(-1),
        events: [{ ...history.events[0], eventAt: utcDayFromNow(0) }],
        startTime: utcDayFromNow(0),
      },
    },
  );
  expect(
    container.querySelectorAll(".schematic-credit-burndown__marker-label"),
  ).toHaveLength(1);
});

test("warns a credit with no reset that runs out within a week", () => {
  const { container } = renderBurndown(
    { creditId: "bcr_ai", onAddCredits: vi.fn() },
    { credit: creditUsageHistory({ burn: 60, resetsAt: null }) },
  );
  const caption = container.querySelector(
    ".schematic-credit-burndown__caption",
  );
  expect(caption).toHaveClass("schematic-credit-burndown__caption--warning");
  expect(screen.getByRole("button", { name: "Add credits" })).toBeVisible();
});

test("ignores arrow keys on a chart with no days", () => {
  renderBurndown(
    { creditId: "bcr_ai", minHistoryDays: 0 },
    { credit: { ...creditUsageHistory(), days: [], events: [] } },
  );
  const chart = screen.getByRole("group", { name: /^Usage by day/ });
  const errors: unknown[] = [];
  const onError = (event: ErrorEvent) => {
    errors.push(event.error);
    event.preventDefault();
  };
  window.addEventListener("error", onError);
  fireEvent.focus(chart);
  fireEvent.keyDown(chart, { key: "ArrowLeft" });
  window.removeEventListener("error", onError);
  expect(errors).toEqual([]);
});

test("holds the chart and forecast for a credit granted today", () => {
  const { container } = renderBurndown(
    { creditId: "bcr_ai" },
    {
      credit: creditUsageHistory({ burn: 20, firstActiveAt: utcDayFromNow(0) }),
    },
  );
  expect(
    container.querySelector(".schematic-credit-burndown__gathering"),
  ).toHaveTextContent("The chart appears after 3 days of history.");
  expect(
    container.querySelector(".schematic-credit-burndown__plot"),
  ).toBeNull();
});

test("charts a renewed credit from its period's first day", () => {
  const history = creditUsageHistory({ burn: 20 });
  const { container } = renderBurndown(
    { creditId: "bcr_ai" },
    {
      credit: {
        ...history,
        days: history.days.slice(-1),
        events: [{ ...history.events[0], eventAt: utcDayFromNow(0) }],
        startTime: utcDayFromNow(0),
      },
    },
  );
  expect(
    container.querySelector(".schematic-credit-burndown__plot"),
  ).not.toBeNull();
  expect(
    container.querySelector(".schematic-credit-burndown__caption"),
  ).toHaveTextContent("At this rate");
});

test("holds a feature first used today", () => {
  const { container } = renderBurndown(
    { featureId: "feat_api" },
    { feature: featureUsageHistory({ firstActiveAt: utcDayFromNow(0) }) },
  );
  expect(
    container.querySelector(".schematic-credit-burndown__gathering"),
  ).toHaveTextContent("The chart appears after 3 days of history.");
});

describe("CreditBurndown, a credit billed in arrears", () => {
  test("says the credit lasts to its reset when that comes first", () => {
    const { container } = renderBurndown(
      { creditId: "bcr_ai" },
      {
        credit: creditUsageHistory({ burn: 30 }),
        data: {
          creditBalances: [
            arrearsCreditBalance({
              debt: 0,
              overdraft: { overdraftLimit: 200 },
            }),
          ],
        },
      },
    );
    expect(
      container.querySelector(".schematic-credit-burndown__caption"),
    ).toHaveTextContent("At this rate you have enough until the Aug 31 reset.");
  });

  test("reads a zero limit with credits left as running out", () => {
    const { container } = renderBurndown(
      { creditId: "bcr_ai" },
      {
        credit: creditUsageHistory({ burn: 60 }),
        data: {
          creditBalances: [
            arrearsCreditBalance({
              debt: 0,
              overdraft: { overdraftLimit: 0 },
            }),
          ],
        },
      },
    );
    const caption = container.querySelector(
      ".schematic-credit-burndown__caption",
    );
    expect(caption).toHaveTextContent("At this rate you run out");
    expect(caption).not.toHaveTextContent("overage limit");
  });

  test("keeps red for paused usage, not a refilled balance at the limit", () => {
    const { container } = renderBurndown(
      { creditId: "bcr_ai" },
      {
        credit: creditUsageHistory({ burn: 30 }),
        data: {
          creditBalances: [
            arrearsCreditBalance({
              debt: 200,
              overdraft: { overdraftLimit: 200 },
            }),
          ],
        },
      },
    );
    const caption = container.querySelector(
      ".schematic-credit-burndown__caption",
    );
    expect(caption).toHaveClass("schematic-credit-burndown__caption--warning");
    expect(caption).not.toHaveClass(
      "schematic-credit-burndown__caption--danger",
    );
  });

  test("draws no line for an overage limit of zero", () => {
    const { container } = renderBurndown(
      { creditId: "bcr_ai" },
      {
        credit: below(0),
        data: {
          creditBalances: [
            arrearsCreditBalance({
              debt: 0,
              overdraft: { overdraftLimit: 0 },
            }),
          ],
        },
      },
    );
    expect(
      container.querySelector(".schematic-credit-burndown__limit"),
    ).toBeNull();
    expect(
      container.querySelector(".schematic-credit-burndown__legend"),
    ).not.toHaveTextContent("Overage limit");
    expect(
      container.querySelector(".schematic-credit-burndown__caption"),
    ).toHaveTextContent("until you raise the limit or your invoice is paid.");
  });

  const below = (balance: number) =>
    creditUsageHistory({
      burn: 60,
      days: creditUsageHistory({ burn: 60 }).days.map((day) => ({
        ...day,
        balance: day.balance - 130 + balance,
      })),
    });

  test("says what was used past zero and when the overage limit is reached", () => {
    const { container } = renderBurndown(
      { creditId: "bcr_ai" },
      {
        credit: below(-170),
        data: {
          creditBalances: [
            arrearsCreditBalance({
              debt: 170,
              overdraft: { overdraftLimit: 200 },
            }),
          ],
        },
      },
    );
    const caption = container.querySelector(
      ".schematic-credit-burndown__caption",
    );
    expect(caption).toHaveTextContent(
      "170 extra AI credits used · $3.40. At this rate you reach your overage limit on Aug 22.",
    );
    expect(caption).toHaveClass("schematic-credit-burndown__caption--warning");
    expect(
      container.querySelector(".schematic-credit-burndown__legend"),
    ).toHaveTextContent("Overage limit 200");
    expect(
      container.querySelector(".schematic-credit-burndown__limit-label"),
    ).toBeNull();
    expect(
      container.querySelector(".schematic-credit-burndown__limit"),
    ).not.toBeNull();
  });

  test("labels the overage limit on the plot without a legend", () => {
    const { container } = renderBurndown(
      { creditId: "bcr_ai", showLegend: false },
      {
        credit: below(-170),
        data: {
          creditBalances: [
            arrearsCreditBalance({
              debt: 170,
              overdraft: { overdraftLimit: 200 },
            }),
          ],
        },
      },
    );
    expect(
      container.querySelector(".schematic-credit-burndown__legend"),
    ).toBeNull();
    expect(
      container.querySelector(".schematic-credit-burndown__limit-label"),
    ).toHaveTextContent("Overage limit 200");
  });

  test("says usage is paused at the limit, and offers credits", () => {
    const onAddCredits = vi.fn();
    const { container } = renderBurndown(
      { creditId: "bcr_ai", onAddCredits },
      {
        credit: below(-200),
        data: {
          creditBalances: [
            arrearsCreditBalance({
              debt: 200,
              overdraft: { canChangeLimit: false, overdraftLimit: 200 },
            }),
          ],
        },
      },
    );
    const caption = container.querySelector(
      ".schematic-credit-burndown__caption",
    );
    expect(caption).toHaveTextContent(
      "200 extra AI credits used · $4.00. Limit reached. Extra usage is paused until your invoice is paid.",
    );
    expect(caption).toHaveClass("schematic-credit-burndown__caption--danger");
    fireEvent.click(screen.getByRole("button", { name: "Add credits" }));
    expect(onAddCredits).toHaveBeenCalledOnce();
  });

  test("says the overage is still billed once arrears are off", () => {
    renderBurndown(
      { creditId: "bcr_ai" },
      {
        credit: below(-146),
        data: {
          creditBalances: [
            arrearsCreditBalance({
              debt: 146,
              overdraft: { overdraftLimit: 0, postpaidEnabled: false },
            }),
          ],
        },
      },
    );
    expect(
      screen.getByText(
        "None left. 146 extra AI credits used · $2.92, still billed.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Overage limit/)).toBeNull();
  });

  test("names a paid invoice's step in the tooltip, keeping its amount on the line", () => {
    const history = creditUsageHistory();
    history.events.push({
      amount: 146,
      eventAt: utcDayFromNow(0),
      grantReason: "postpaid_settlement",
      kind: "grant",
    });
    const { container } = renderBurndown(
      { creditId: "bcr_ai" },
      { credit: history },
    );
    const labels = Array.from(
      container.querySelectorAll(".schematic-credit-burndown__marker-label"),
    ).map((label) => label.textContent);
    expect(labels).toContain("+146");
    expect(labels).not.toContain("Invoice paid");
    fireEvent.focus(screen.getByRole("group", { name: /^Usage by day/ }));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Invoice paid+146");
  });
});

describe("CreditBurndown, a feature", () => {
  test("plots usage against the limit, forecast to the day it is reached", () => {
    const { container } = renderBurndown(
      { featureId: "feat_api" },
      {
        data: {
          featureUsage: [
            featureUsage({ featureId: "feat_api", featureName: "API calls" }),
          ],
        },
        feature: featureUsageHistory(),
      },
    );
    expect(
      screen.getByRole("heading", { name: "API calls" }),
    ).toBeInTheDocument();
    expect(
      container.querySelector(".schematic-credit-burndown__range"),
    ).toHaveTextContent("Aug 1 to Aug 21, 2026");
    expect(
      container.querySelector(".schematic-credit-burndown__limit-label"),
    ).toHaveTextContent("Limit 1,000");
    expect(
      container.querySelector(".schematic-credit-burndown__caption"),
    ).toHaveTextContent(
      "720 of 1,000 used. At this rate you reach the limit on Aug 29, before the Sep 1 reset.",
    );
    expect(
      container.querySelector(".schematic-credit-burndown__forecast"),
    ).not.toBeNull();
  });

  test("warns at the limit", () => {
    const { container } = renderBurndown(
      { featureId: "feat_api" },
      { feature: featureUsageHistory({ limit: 500 }) },
    );
    expect(
      container.querySelector(".schematic-credit-burndown__caption--warning"),
    ).toHaveTextContent("720 of 500 used. Limit reached.");
    expect(
      container.querySelector(".schematic-credit-burndown__forecast"),
    ).toBeNull();
  });

  test("reads an unlimited feature without a limit line", () => {
    const { container } = renderBurndown(
      { featureId: "feat_api" },
      { feature: featureUsageHistory({ limit: undefined }) },
    );
    expect(
      container.querySelector(".schematic-credit-burndown__caption"),
    ).toHaveTextContent("720 used.");
    expect(
      container.querySelector(".schematic-credit-burndown__limit"),
    ).toBeNull();
  });
});
