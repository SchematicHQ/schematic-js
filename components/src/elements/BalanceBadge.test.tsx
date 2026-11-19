import { SchematicApiError } from "@schematichq/schematic-js";
import {
  BillingDataProvider,
  type BillingData,
} from "@schematichq/schematic-react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { vi } from "vitest";

import { BalanceBadge, type BalanceBadgeProps } from "./BalanceBadge";
import {
  NOW,
  arrearsCreditBalance,
  creditBalance,
  daysFromNow,
  spendPolicy,
} from "./fixtures/builders";

const L = "en-US";

const ai = (overrides: Parameters<typeof creditBalance>[0] = {}) =>
  creditBalance({
    creditId: "bcr_ai",
    remaining: 2450,
    total: 5000,
    ...overrides,
  });

const dailyCap = (overrides: Parameters<typeof spendPolicy>[0] = {}) =>
  spendPolicy({
    consumed: 44,
    resetsAt: daysFromNow(0.25),
    scopeType: "user",
    userId: "user_1",
    windowAmount: 50,
    windowUnit: "day",
    ...overrides,
  });

function renderBadge(
  props: BalanceBadgeProps = {},
  {
    data = { creditBalances: [ai()], spendPolicies: [] },
    status,
  }: {
    data?: BillingData;
    status?: React.ComponentProps<typeof BillingDataProvider>["status"];
  } = {},
) {
  return render(
    <BillingDataProvider data={data} status={status}>
      <BalanceBadge locale={L} {...props} />
    </BillingDataProvider>,
  );
}

const withPolicies = (...spendPolicies: BillingData["spendPolicies"] & {}) => ({
  data: { creditBalances: [ai()], spendPolicies },
});

const pill = (container: HTMLElement) =>
  container.querySelector(".schematic-balance-badge__pill");
const root = (container: HTMLElement) =>
  container.querySelector(".schematic-balance-badge");
const tooltip = () => screen.getByRole("tooltip");
const meter = (container: HTMLElement) =>
  container.querySelector<HTMLElement>(".schematic-balance-badge__meter");
const fill = (container: HTMLElement) =>
  meter(container)?.querySelector<HTMLElement>(".schematic-meter__fill")?.style
    .width;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

test("shows the balance, a meter of the share used, and the reset", () => {
  const { container } = renderBadge();
  expect(pill(container)).toHaveTextContent("2,450 AI credits");
  expect(fill(container)).toBe("51%");
  expect(meter(container)).toHaveAttribute("aria-hidden", "true");
  expect(pill(container)).toHaveTextContent("51% used");
  expect(pill(container)).toHaveTextContent("Resets Aug 31");
  expect(root(container)).toHaveAttribute("data-tone", "ok");
  expect(tooltip()).toHaveTextContent(/^2,450 of 5,000 AI credits left\./);
});

test("describes the pill with the tooltip", () => {
  const { container } = renderBadge();
  expect(pill(container)).toHaveAttribute("aria-describedby", tooltip().id);
  expect(pill(container)).toHaveAttribute("tabindex", "0");
});

test("holds a pill-shaped skeleton while balances load", () => {
  const { container } = renderBadge({}, { data: {} });
  expect(root(container)).toHaveAttribute("data-state", "pending");
  expect(screen.getByText("Loading credit balance")).toBeInTheDocument();
});

test("renders nothing on an error", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { container } = renderBadge(
    {},
    { data: {}, status: { creditBalances: { error: new Error("boom") } } },
  );
  expect(container).toBeEmptyDOMElement();
});

test("renders nothing for several credits without a creditId", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { container } = renderBadge(
    {},
    { data: { creditBalances: [ai(), creditBalance()], spendPolicies: [] } },
  );
  expect(container).toBeEmptyDOMElement();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("creditId"));
});

test("shows the named credit among several", () => {
  const { container } = renderBadge(
    { creditId: "bcr_ai" },
    { data: { creditBalances: [creditBalance(), ai()], spendPolicies: [] } },
  );
  expect(pill(container)).toHaveTextContent("2,450 AI credits");
});

test("renders nothing without a credit", () => {
  const { container } = renderBadge(
    {},
    { data: { creditBalances: [], spendPolicies: [] } },
  );
  expect(container).toBeEmptyDOMElement();
});

test("waits for spend limits before showing a state", () => {
  const { container } = renderBadge({}, { data: { creditBalances: [ai()] } });
  expect(root(container)).toHaveAttribute("data-state", "pending");
});

test("shows the balance with a note when spend limits fail without a status", () => {
  const { container } = renderBadge(
    {},
    {
      data: { creditBalances: [ai()] },
      status: { spendPolicies: { error: new Error("Network down") } },
    },
  );
  expect(pill(container)).toHaveTextContent("2,450 AI credits");
  expect(root(container)).toHaveAttribute("data-tone", "ok");
  expect(tooltip()).toHaveTextContent("Spend limits couldn't be loaded.");
});

test("turns amber on the viewer's tighter cap and says when it resets", () => {
  const cap = dailyCap();
  const { container } = renderBadge({ userId: "user_1" }, withPolicies(cap));
  const time = cap.resetsAt!.toLocaleTimeString(L, {
    hour: "numeric",
    minute: "2-digit",
  });
  expect(root(container)).toHaveAttribute("data-tone", "warning");
  expect(fill(container)).toBe("88%");
  expect(pill(container)).toHaveTextContent("88% of the daily limit used");
  expect(pill(container)).toHaveTextContent("2,450 AI credits");
  expect(pill(container)).toHaveTextContent(`Resets ${time}`);
  expect(tooltip()).toHaveTextContent(
    "Your daily limit: 44 of 50 used. Resets",
  );
});

test("ignores a member's cap without userId, and another member's", () => {
  for (const userId of [undefined, "user_2"]) {
    const { container, unmount } = renderBadge(
      { userId },
      withPolicies(dailyCap()),
    );
    expect(root(container)).toHaveAttribute("data-tone", "ok");
    expect(tooltip()).not.toHaveTextContent("limit");
    unmount();
  }
});

test("counts the company's cap without userId", () => {
  const { container } = renderBadge(
    {},
    withPolicies(dailyCap({ scopeType: "company", userId: null })),
  );
  expect(root(container)).toHaveAttribute("data-tone", "warning");
  expect(tooltip()).toHaveTextContent(
    "Your team's daily limit: 44 of 50 used.",
  );
});

test("ignores caps on other credits", () => {
  const { container } = renderBadge(
    { userId: "user_1" },
    withPolicies(dailyCap({ billingCreditId: "bcr_other" })),
  );
  expect(root(container)).toHaveAttribute("data-tone", "ok");
});

test("says which limit blocks and when it unlocks", () => {
  const policy = dailyCap({ consumed: 50 });
  const { container } = renderBadge({ userId: "user_1" }, withPolicies(policy));
  const time = policy.resetsAt!.toLocaleTimeString(L, {
    hour: "numeric",
    minute: "2-digit",
  });
  expect(root(container)).toHaveAttribute("data-tone", "blocked");
  expect(pill(container)).toHaveTextContent("Daily limit reached");
  expect(pill(container)).toHaveTextContent(`Unlocks ${time}`);
  expect(tooltip()).toHaveTextContent("2,450 of 5,000 AI credits left.");
});

test("says the credit ran out and when it comes back", () => {
  const { container } = renderBadge(
    {},
    { data: { creditBalances: [ai({ remaining: 0 })], spendPolicies: [] } },
  );
  expect(pill(container)).toHaveTextContent("Out of AI credits");
  expect(pill(container)).toHaveTextContent("Unlocks Aug 31");
});

test("leaves the date off a balance that never resets", () => {
  const { container } = renderBadge(
    {},
    {
      data: {
        creditBalances: [ai({ remaining: 0, resetsAt: undefined })],
        spendPolicies: [],
      },
    },
  );
  expect(pill(container)).toHaveTextContent(/^Out of AI credits 100% used$/);
});

test("names the team's limits and the per-use cap in the tooltip", () => {
  renderBadge(
    { userId: "user_1" },
    withPolicies(
      dailyCap({
        consumed: 100,
        resetsAt: daysFromNow(10),
        scopeType: "company",
        userId: null,
        windowAmount: 400,
        windowUnit: "billing_period",
      }),
      dailyCap({
        consumed: null,
        maxPerDraw: 25,
        windowAmount: null,
        windowUnit: null,
      }),
    ),
  );
  expect(tooltip()).toHaveTextContent(
    "Your team's monthly limit: 100 of 400 used.",
  );
  expect(tooltip()).toHaveTextContent("Up to 25 AI credits per use.");
});

test("says spend limits couldn't be loaded on a failure other than 403 or 404", () => {
  const { container } = renderBadge(
    { userId: "user_1" },
    {
      data: { creditBalances: [ai()] },
      status: {
        spendPolicies: {
          error: new SchematicApiError(
            500,
            "/company/credits/spend-policies",
            "boom",
          ),
        },
      },
    },
  );
  expect(pill(container)).toHaveTextContent("2,450 AI credits");
  expect(tooltip()).toHaveTextContent("Spend limits couldn't be loaded.");
});

test.each([403, 404])(
  "shows the balance alone on a %i for spend limits",
  (code) => {
    renderBadge(
      {},
      {
        data: { creditBalances: [ai()] },
        status: {
          spendPolicies: {
            error: new SchematicApiError(
              code,
              "/company/credits/spend-policies",
              "off",
            ),
          },
        },
      },
    );
    expect(tooltip()).not.toHaveTextContent("couldn't be loaded");
  },
);

test("shows the extra used past zero on a credit billed in arrears", () => {
  const { container } = renderBadge(
    {},
    {
      data: {
        creditBalances: [arrearsCreditBalance({ debt: 120 })],
        spendPolicies: [],
      },
    },
  );
  expect(root(container)).toHaveAttribute("data-tone", "warning");
  expect(pill(container)).toHaveTextContent("120 extra AI credits used");
  expect(tooltip()).toHaveTextContent(
    "120 extra AI credits used of 5,000 allowed.",
  );
});

test("says the overage limit is reached, with no date", () => {
  const { container } = renderBadge(
    {},
    {
      data: {
        creditBalances: [arrearsCreditBalance({ debt: 5000 })],
        spendPolicies: [],
      },
    },
  );
  expect(root(container)).toHaveAttribute("data-tone", "blocked");
  expect(pill(container)).toHaveTextContent(
    /^Overage limit reached 100% of the overage limit used$/,
  );
});

test("marks a pill with nowhere to go as static", () => {
  const { container } = renderBadge();
  expect(pill(container)).toHaveClass("schematic-balance-badge__pill--static");
});

test("leaves clock and time zone text out of a server render", () => {
  const html = renderToString(
    <BillingDataProvider data={{ creditBalances: [ai()], spendPolicies: [] }}>
      <BalanceBadge locale={L} />
    </BillingDataProvider>,
  );
  expect(html).toContain("2,450 AI credits");
  expect(html).not.toContain("schematic-balance-badge__reset");
  expect(html).not.toMatch(/Resets [A-Z]/);
});

test("warns about a named credit the company holds no grant of", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { container } = renderBadge(
    { creditId: "bcr_ai" },
    {
      data: {
        creditBalances: [ai({ grants: [], total: 0, remaining: 0 })],
        spendPolicies: [],
      },
    },
  );
  expect(container).toBeEmptyDOMElement();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("no grant"));
});

test("fills in the reset once a server render hydrates", async () => {
  const tree = (
    <BillingDataProvider data={{ creditBalances: [ai()], spendPolicies: [] }}>
      <BalanceBadge locale={L} />
    </BillingDataProvider>
  );
  const container = document.createElement("div");
  container.innerHTML = renderToString(tree);
  document.body.append(container);
  expect(container.textContent).not.toContain("Resets");
  await act(async () => {
    hydrateRoot(container, tree);
  });
  expect(container.textContent).toContain("Resets Aug 31");
  container.remove();
});

test("shows the balance, amber, at zero before any overage is used", () => {
  const { container } = renderBadge(
    {},
    {
      data: {
        creditBalances: [arrearsCreditBalance({ debt: 0 })],
        spendPolicies: [],
      },
    },
  );
  expect(root(container)).toHaveAttribute("data-tone", "warning");
  expect(pill(container)).toHaveTextContent(/^0 AI credits/);
  expect(tooltip()).not.toHaveTextContent("extra");
});

test("keeps the time it mounted with when the data changes later", () => {
  const cap = dailyCap({ resetsAt: daysFromNow(25 / 24) });
  const view = (consumed: number) => (
    <BillingDataProvider
      data={{
        creditBalances: [ai()],
        spendPolicies: [{ ...cap, consumed }],
      }}
    >
      <BalanceBadge locale={L} userId="user_1" />
    </BillingDataProvider>
  );
  const { container, rerender } = render(view(44));
  expect(pill(container)).toHaveTextContent("Resets Aug 22");
  vi.setSystemTime(daysFromNow(2 / 24));
  rerender(view(45));
  expect(pill(container)).toHaveTextContent("Resets Aug 22");
});

test("separates the amount, meter text and reset with spaces", () => {
  const { container, unmount } = renderBadge();
  expect(pill(container)?.textContent).toBe(
    "2,450 AI credits 51% used Resets Aug 31",
  );
  unmount();
  const bare = renderBadge({ showMeter: false });
  expect(pill(bare.container)?.textContent).toBe(
    "2,450 AI credits Resets Aug 31",
  );
});

test("links with href and calls onClick", () => {
  const { container, unmount } = renderBadge({ href: "/billing" });
  expect(pill(container)).toHaveAttribute("href", "/billing");
  unmount();

  const onClick = vi.fn();
  renderBadge({ href: "/billing", onClick });
  fireEvent.click(screen.getByRole("button"));
  expect(onClick).toHaveBeenCalledTimes(1);
});

test("hides the meter and the reset", () => {
  const { container } = renderBadge({ showMeter: false, showReset: false });
  expect(meter(container)).toBeNull();
  expect(pill(container)).toHaveTextContent(/^2,450 AI credits$/);
});

test("declares what it reads", () => {
  expect(BalanceBadge.resources).toEqual(["creditBalances", "spendPolicies"]);
});
