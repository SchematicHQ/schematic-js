import {
  Schematic,
  SchematicBillingClient,
  sessionKey,
} from "@schematichq/schematic-js";
import { act, render, renderHook, screen } from "@testing-library/react";
import React, {
  StrictMode,
  useCallback,
  useMemo,
  useSyncExternalStore,
} from "react";
import { vi } from "vitest";

import { SchematicProvider } from "../context";

import { BillingStore, type SessionEvent, type SessionStatus } from "./client";
import {
  normalizeInvoiceQuery,
  type BillingData,
  type BillingProviderClient,
  type Catalog,
  type Checkout,
  type CheckoutResult,
  type Company,
  type CreditBalanceEntry,
  type CreditLedgerEntry,
  type CreditOverdraft,
  type CreditUsageHistory,
  type CreditUserUsage,
  type FeatureUsage,
  type FeatureUsageHistory,
  type FeatureUserUsage,
  type Invoice,
  type PaymentMethod,
  type PublicCatalog,
  type SetupIntent,
  type SpendPolicy,
  type TaxId,
  type UpcomingInvoice,
} from "./contract";
import {
  BILLING_ACTION_UNAVAILABLE_MESSAGE,
  BillingDataProvider,
  MISSING_BILLING_SOURCE_MESSAGE,
  useBillingDataSource,
} from "./context";
import {
  useCatalog,
  useCheckout,
  useCompany,
  useCreditBalances,
  useCreditLedger,
  useCreditUsageHistory,
  useCreditSpendPolicies,
  useCreditUserUsage,
  useFeatureUsage,
  useFeatureUsageHistory,
  useFeatureUserUsage,
  pickOverageCredit,
  useInvoices,
  useOverageLimit,
  usePaymentMethods,
  useSetupIntent,
  useUnsubscribe,
  useTaxIds,
  useUpcomingInvoice,
} from "./hooks";
import { BillingProvider, SESSION_REPLACED_MESSAGE } from "./provider";

const isDOMEnvironment = typeof document !== "undefined";
const it_ = isDOMEnvironment ? it : it.skip;

const flush = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

const invoice = (id: string) => ({ id }) as unknown as Invoice;
const page = (...ids: string[]): BillingData["invoices"] => ({
  invoices: ids.map(invoice),
  count: ids.length,
  hasMore: false,
});

const rowsOf = (...ids: string[]) => ({
  invoices: ids.map(invoice),
  count: ids.length,
});

/** A fake server over `rows`, paging them the way the API does. */
const serve =
  (rows: Invoice[]) =>
  async ({ limit, offset }: { limit: number; offset: number }) => ({
    invoices: rows.slice(offset, offset + limit),
    count: rows.length,
  });

const bill = (amountDue: number): UpcomingInvoice => ({
  amountDue,
  currency: "usd",
  customerBalanceApplied: 0,
  customerBalanceRemaining: 0,
  discounts: [],
  subtotal: amountDue,
});

/** Only the fields the tests read; the rest of the wire shape is the API's. */
const card = (id: string, isDefault = false): PaymentMethod =>
  ({
    id,
    externalId: `pm_${id}`,
    type: "card",
    isDefault,
    canRemove: !isDefault,
    cardBrand: "visa",
    cardLast4: "4242",
  }) as unknown as PaymentMethod;

const intent = (secret: string): SetupIntent =>
  ({
    schematicPublishableKey: "api_key",
    setupIntentClientSecret: secret,
  }) as unknown as SetupIntent;

/** Only the fields the tests read; the rest of the wire shape is the API's. */
const feature = (featureId: string): FeatureUsage =>
  ({ featureId, featureName: featureId, usage: 1 }) as unknown as FeatureUsage;

const userUsage = (featureId: string): FeatureUserUsage =>
  ({
    count: 1,
    total: 5,
    users: [{ userId: `user_${featureId}`, usage: 5 }],
  }) as unknown as FeatureUserUsage;

const balance = (creditId: string): CreditBalanceEntry =>
  ({
    creditId,
    creditName: creditId,
    grants: [],
  }) as unknown as CreditBalanceEntry;

const overdraft = (
  creditId: string,
  fields: Partial<CreditOverdraft> = {},
): CreditOverdraft => ({
  canChangeLimit: true,
  canDisablePostpaid: false,
  creditId,
  currency: "usd",
  debt: 0,
  limitSource: "plan",
  maxLimit: 20000,
  overdraftLimit: 5000,
  overdraftLimitWhenOn: 5000,
  planDefaultLimit: 5000,
  planMaxLimit: 20000,
  postpaidEnabled: true,
  postpaidRatePerUnit: 2,
  ...fields,
});

const billedBalance = (
  creditId: string,
  fields: Partial<CreditOverdraft> = {},
): CreditBalanceEntry => ({
  ...balance(creditId),
  overdraft: overdraft(creditId, fields),
});

const creditUsage = (creditId: string): CreditUserUsage =>
  ({
    count: 1,
    total: 3,
    users: [{ userId: `user_${creditId}`, used: 3 }],
  }) as unknown as CreditUserUsage;

const creditHistory = (creditId: string): CreditUsageHistory =>
  ({
    creditId,
    days: [],
    events: [],
    openingBalance: 10,
  }) as unknown as CreditUsageHistory;

const featureHistory = (featureId: string): FeatureUsageHistory =>
  ({ days: [], featureId, limit: 100 }) as unknown as FeatureUsageHistory;

const company = (name: string): Company =>
  ({ addOns: [], id: "comp_a", name }) as unknown as Company;

/** Only the fields the tests read; the rest of the wire shape is the API's. */
const publicCatalog = (id: string): PublicCatalog =>
  ({
    id,
    name: id,
    plans: [],
    addOns: [],
    creditBundles: [],
  }) as unknown as PublicCatalog;

const catalog = (id: string): Catalog =>
  ({
    id,
    name: id,
    plans: [],
    addOns: [],
    creditBundles: [],
  }) as unknown as Catalog;

const draftCheckout = (version: number): Checkout =>
  ({
    id: "chk_1",
    version,
    status: "open",
    problems: [],
  }) as unknown as Checkout;

const charged = { id: "bilsub_1" } as unknown as CheckoutResult;

type SessionListener = (event: SessionEvent) => void;

function fakeClient(
  overrides: Partial<BillingProviderClient> = {},
): BillingProviderClient & {
  listeners: SessionListener[];
} {
  const listeners: SessionListener[] = [];
  return {
    listeners,
    sessionStatus: "active",
    sessionKey: undefined,
    fetchCatalog: vi.fn(async (query) =>
      catalog(query?.catalogId ?? "cat_env"),
    ),
    createCheckout: vi.fn(async () => ({ checkout: draftCheckout(1) })),
    getCheckout: vi.fn(async () => draftCheckout(1)),
    updateCheckout: vi.fn(async (_id, version) => ({
      checkout: draftCheckout(version + 1),
      sessionId: `cs_${version + 1}`,
    })),
    finalizeCheckout: vi.fn(async () => charged),
    fetchTaxIds: vi.fn(async () => []),
    updateTaxId: vi.fn(async (taxId) => [
      { country: "DE", id: "txi_1", ...taxId } as TaxId,
    ]),
    fetchInvoices: vi.fn(async () => rowsOf()),
    fetchUpcomingInvoice: vi.fn(async () => null),
    fetchPaymentMethods: vi.fn(async () => []),
    createSetupIntent: vi.fn(async () => intent("seti_secret")),
    updatePaymentMethod: vi.fn(async () => {}),
    deletePaymentMethod: vi.fn(async () => {}),
    fetchFeatureUsage: vi.fn(async () => []),
    fetchFeatureUserUsage: vi.fn(async ({ featureId }) => userUsage(featureId)),
    fetchCreditBalances: vi.fn(async () => []),
    fetchCreditUserUsage: vi.fn(async ({ creditId }) => creditUsage(creditId)),
    fetchCreditLedger: vi.fn(async () => ({ entries: [] })),
    fetchCreditUsageHistory: vi.fn(async ({ creditId }) =>
      creditHistory(creditId),
    ),
    fetchFeatureUsageHistory: vi.fn(async ({ featureId }) =>
      featureHistory(featureId),
    ),
    fetchCompany: vi.fn(async () => company("Acme")),
    cancelSubscription: vi.fn(async () => {}),
    onSessionChange: (listener) => {
      listeners.push(listener);
      return () => {};
    },
    setSession: vi.fn(),
    ...overrides,
  };
}

describe("billing hooks", () => {
  it_("report the missing-source error outside any provider", () => {
    const { result } = renderHook(() => useInvoices());
    expect(result.current.error?.message).toBe(MISSING_BILLING_SOURCE_MESSAGE);
    expect(result.current.isPending).toBe(false);
  });

  it_("load through the client and expose refetch", async () => {
    const client = fakeClient({
      fetchInvoices: vi.fn(async () => rowsOf("inv_1")),
    });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <BillingProvider billingClient={client}>{children}</BillingProvider>
    );
    const { result } = renderHook(() => useInvoices(), { wrapper });
    expect(result.current.isPending).toBe(true);
    await flush();
    expect(result.current.data?.invoices).toHaveLength(1);
    expect(client.fetchInvoices).toHaveBeenCalledTimes(1);
    act(() => result.current.refetch());
    await flush();
    expect(client.fetchInvoices).toHaveBeenCalledTimes(2);
  });

  it_(
    "serve initialData without a request and keep live data on later props",
    async () => {
      const client = fakeClient();
      const initialData: BillingData = { invoices: page("inv_1") };
      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <BillingProvider billingClient={client} initialData={initialData}>
          {children}
        </BillingProvider>
      );
      const { result } = renderHook(() => useInvoices(), { wrapper });
      expect(result.current).toMatchObject({ isPending: false });
      expect(result.current.data?.invoices).toHaveLength(1);
      await flush();
      expect(client.fetchInvoices).not.toHaveBeenCalled();
    },
  );

  it_("serve initialData with no client at all (static page)", () => {
    const { result } = renderHook(() => useInvoices(), {
      wrapper: ({ children }) => (
        <BillingProvider initialData={{ invoices: page("inv_1") }}>
          {children}
        </BillingProvider>
      ),
    });
    expect(result.current.data?.invoices).toHaveLength(1);
  });

  it_("treat an explicitly-default query as the default one", async () => {
    // `{ includePending: false }` states the default rather than omitting it.
    // Keyed literally it would be a second row set: missing the prefetch seed
    // and refetching rows already loaded.
    const client = fakeClient({
      fetchInvoices: vi.fn(async () => rowsOf("inv_1")),
    });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <BillingProvider
        billingClient={client}
        initialData={{ invoices: page("inv_seed") }}
      >
        {children}
      </BillingProvider>
    );
    const { result } = renderHook(
      () => useInvoices({ includePending: false }),
      { wrapper },
    );
    await flush();
    expect(result.current.data?.invoices.map((row) => row.id)).toEqual([
      "inv_seed",
    ]);
    expect(client.fetchInvoices).not.toHaveBeenCalled();
  });

  it_(
    "page invoices against the server count and append on loadMore",
    async () => {
      const rows = Array.from({ length: 30 }, (_, i) => invoice(`inv_${i}`));
      const client = fakeClient({ fetchInvoices: vi.fn(serve(rows)) });
      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      );
      const { result } = renderHook(() => useInvoices(), { wrapper });
      await flush();
      expect(client.fetchInvoices).toHaveBeenCalledWith({
        limit: 12,
        offset: 0,
      });
      expect(client.fetchInvoices).toHaveBeenCalledTimes(1);
      // The count is of the whole history, not of the rows loaded, so a
      // caller can tell how many invoices stand behind the twelve it has.
      expect(result.current.data).toMatchObject({ count: 30, hasMore: true });
      expect(result.current.data?.invoices).toHaveLength(12);
      act(() => void result.current.loadMore());
      await flush();
      expect(client.fetchInvoices).toHaveBeenLastCalledWith({
        limit: 12,
        offset: 12,
      });
      expect(result.current.data?.invoices).toHaveLength(24);
      act(() => void result.current.loadMore());
      await flush();
      expect(result.current.data).toMatchObject({ hasMore: false });
      expect(result.current.data?.invoices).toHaveLength(30);
    },
  );

  it_("report a failed page and keep the rows already fetched", async () => {
    const rows = Array.from({ length: 30 }, (_, i) => invoice(`inv_${i}`));
    let fail = false;
    const client = fakeClient({
      fetchInvoices: vi.fn(
        async (params: { limit: number; offset: number }) => {
          if (fail) throw new Error("network down");
          return serve(rows)(params);
        },
      ),
    });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <BillingProvider billingClient={client}>{children}</BillingProvider>
    );
    const { result } = renderHook(() => useInvoices(), { wrapper });
    await flush();

    fail = true;
    await act(async () => {
      // Never rejects: the failure lands on the handle, not on the caller.
      await expect(result.current.loadMore()).resolves.toBeUndefined();
    });
    expect(result.current.error).toEqual(new Error("network down"));
    expect(result.current.data?.invoices).toHaveLength(12);
    expect(result.current.isPending).toBe(false);

    fail = false;
    act(() => void result.current.loadMore());
    await flush();
    expect(result.current.error).toBeUndefined();
    expect(result.current.data?.invoices).toHaveLength(24);
  });

  it_("read as pending while a page is on the wire", async () => {
    const rows = Array.from({ length: 30 }, (_, i) => invoice(`inv_${i}`));
    let release: (() => void) | undefined;
    const client = fakeClient({
      fetchInvoices: vi.fn(async ({ limit, offset }) => {
        const answer = {
          invoices: rows.slice(offset, offset + limit),
          count: rows.length,
        };
        if (offset === 0) return answer;
        return new Promise<typeof answer>((resolve) => {
          release = () => resolve(answer);
        });
      }),
    });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <BillingProvider billingClient={client}>{children}</BillingProvider>
    );
    const { result } = renderHook(() => useInvoices(), { wrapper });
    await flush();
    expect(result.current.isPending).toBe(false);

    act(() => void result.current.loadMore());
    await flush();
    expect(result.current.isPending).toBe(true);
    expect(result.current.data?.invoices).toHaveLength(12);

    // A second call while the first page is in flight is not a second request.
    act(() => void result.current.loadMore());
    expect(client.fetchInvoices).toHaveBeenCalledTimes(2);

    await act(async () => {
      release?.();
      await flush();
    });
    expect(result.current.isPending).toBe(false);
    expect(result.current.data?.invoices).toHaveLength(24);
  });

  it_(
    "key the invoices list by query and refetch the loaded window",
    async () => {
      const rows = Array.from({ length: 30 }, (_, i) => invoice(`inv_${i}`));
      const client = fakeClient({ fetchInvoices: vi.fn(serve(rows)) });
      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      );
      const { result, rerender } = renderHook(
        ({ includePending }: { includePending?: boolean }) =>
          useInvoices({ includePending }),
        { wrapper, initialProps: {} },
      );
      await flush();
      act(() => void result.current.loadMore());
      await flush();
      expect(result.current.data?.invoices).toHaveLength(24);

      // A different query is a different list, fetched from offset 0.
      rerender({ includePending: true });
      expect(result.current).toMatchObject({
        data: undefined,
        isPending: true,
      });
      await flush();
      expect(client.fetchInvoices).toHaveBeenLastCalledWith({
        includePending: true,
        limit: 12,
        offset: 0,
      });
      expect(result.current.data?.invoices).toHaveLength(12);

      // Back to the first query: its list is still there, and a refetch
      // re-requests the whole loaded window, not just page one.
      rerender({});
      expect(result.current.data?.invoices).toHaveLength(24);
      act(() => result.current.refetch());
      await flush();
      expect(client.fetchInvoices).toHaveBeenLastCalledWith({
        limit: 24,
        offset: 0,
      });
      expect(result.current.data?.invoices).toHaveLength(24);
    },
  );

  it_(
    "stays empty for an element that mounts after the session ended",
    async () => {
      // The resource live at sign-out is not the only one: a subscriber
      // arriving afterwards gets one that has never loaded, and it must not
      // fetch its way into recording the client's refusal as an error.
      const client = fakeClient({
        fetchInvoices: vi.fn(async () => rowsOf("inv_1")),
      });
      Object.defineProperty(client, "sessionStatus", { get: () => "ended" });
      const { result } = renderHook(() => useInvoices(), {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <BillingProvider billingClient={client}>{children}</BillingProvider>
        ),
      });
      await flush();
      expect(result.current).toMatchObject({
        data: undefined,
        error: undefined,
        isPending: false,
      });
      expect(client.fetchInvoices).not.toHaveBeenCalled();
    },
  );

  it_("states the session before a child's first request", async () => {
    // A child's subscription effect runs before this component's, so a
    // session stated from an effect would arrive one failed fetch too late.
    const order: string[] = [];
    const client = fakeClient({
      setSession: vi.fn(() => {
        order.push("session");
      }),
      fetchInvoices: vi.fn(async () => {
        order.push("fetch");
        return rowsOf();
      }),
    });
    renderHook(() => useInvoices(), {
      wrapper: ({ children }) => (
        <BillingProvider
          billingClient={client}
          session={{ company: "company_a", token: "t1" }}
        >
          {children}
        </BillingProvider>
      ),
    });
    await flush();
    expect(order[0]).toBe("session");
  });

  it_("does not reset a listening store from inside a render", async () => {
    // The render-phase statement is only safe on a client nothing is
    // listening to yet. A later one goes through an effect, or the store's
    // reset would update every subscriber mid-render.
    const client = fakeClient({
      fetchInvoices: vi.fn(async () => rowsOf("inv_1")),
    });
    const Reader = () => {
      const { data } = useInvoices();
      return <span>{data?.invoices.length ?? 0}</span>;
    };
    const at = (company: string) => (
      <BillingProvider billingClient={client} session={{ company, token: "t" }}>
        <Reader />
      </BillingProvider>
    );
    const view = render(at("company_a"));
    await flush();

    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    view.rerender(at("company_b"));
    await flush();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    expect(client.setSession).toHaveBeenCalledWith({
      company: "company_b",
      user: undefined,
      token: "t",
    });
  });

  it_("keeps listening for session changes under StrictMode", async () => {
    // React runs an effect, its cleanup, then the effect again. A store that
    // subscribed once at construction would be deaf from the cleanup on.
    const client = fakeClient({
      fetchInvoices: vi.fn(async () => rowsOf("inv_1")),
    });
    const { result } = renderHook(() => useInvoices(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <StrictMode>
          <BillingProvider billingClient={client}>{children}</BillingProvider>
        </StrictMode>
      ),
    });
    await flush();
    expect(result.current.data?.invoices).toHaveLength(1);

    act(() => {
      client.listeners.forEach((listener) => listener({ type: "changed" }));
    });
    await flush();
    expect(client.fetchInvoices).toHaveBeenCalledTimes(2);
  });

  it_(
    "leaves a client's own session alone while the host states nothing",
    async () => {
      // A host that built its own client and told it the session itself: this
      // provider has nothing to say, and saying `undefined` says nothing.
      const client = fakeClient({ setSession: vi.fn() });
      render(
        <BillingProvider billingClient={client}>
          <span />
        </BillingProvider>,
      );
      await flush();
      for (const call of (client.setSession as ReturnType<typeof vi.fn>).mock
        .calls) {
        expect(call[0]).toBeUndefined();
      }
    },
  );

  it_("signs out and back in through a real client", async () => {
    // Against the real client rather than a fake: the store, the session
    // events and the credential all have to agree for this to work.
    let fetches = 0;
    const client = new SchematicBillingClient({
      apiUrl: "https://api.test",
      fetch: (async () => {
        fetches += 1;
        return new Response(
          JSON.stringify({ data: { count: 0, invoices: [] }, params: {} }),
          { status: 200 },
        );
      }) as unknown as typeof fetch,
    });
    const Reader = () => {
      const { data, error, isPending } = useInvoices();
      return (
        <span>
          {error ? "error" : isPending ? "pending" : data ? "ok" : "empty"}
        </span>
      );
    };
    const at = (
      session: React.ComponentProps<typeof BillingProvider>["session"],
    ) => (
      <BillingProvider billingClient={client} session={session}>
        <Reader />
      </BillingProvider>
    );

    const view = render(at(undefined));
    await flush();
    expect(view.container.textContent).toBe("pending");
    expect(fetches).toBe(0);

    view.rerender(at({ company: "company_a", token: "t_a" }));
    await flush();
    expect(view.container.textContent).toBe("ok");
    expect(fetches).toBe(1);

    view.rerender(at(null));
    await flush();
    expect(view.container.textContent).toBe("empty");
    expect(fetches).toBe(1);

    view.rerender(at({ company: "company_b", token: "t_b" }));
    await flush();
    expect(view.container.textContent).toBe("ok");
    expect(fetches).toBe(2);
  });

  it_(
    "states the session on the client, and what each state means",
    async () => {
      // The provider's whole job at the data seam: say which company is being
      // read. The client decides what a statement means; this only forwards.
      const client = fakeClient();
      const stated = () =>
        (client.setSession as ReturnType<typeof vi.fn>).mock.calls.map(
          (call) => call[0],
        );

      const view = render(
        <BillingProvider
          billingClient={client}
          session={{ company: "company_a", token: "t_a" }}
        >
          <span />
        </BillingProvider>,
      );
      await flush();
      expect(stated()).toContainEqual({
        company: "company_a",
        user: undefined,
        token: "t_a",
      });

      view.rerender(
        <BillingProvider billingClient={client} session={null}>
          <span />
        </BillingProvider>,
      );
      await flush();
      expect(stated()[stated().length - 1]).toBeNull();

      view.rerender(
        <BillingProvider billingClient={client} session={undefined}>
          <span />
        </BillingProvider>,
      );
      await flush();
      expect(stated()[stated().length - 1]).toBeUndefined();
    },
  );

  it_("hands the client the session as stated, token and all", async () => {
    // A stamp on a token is the host's to write: one added here could only
    // guess which company the host minted for.
    const client = fakeClient();
    const token = async () => ({ token: "t_b", company: "company_b" });
    render(
      <BillingProvider
        billingClient={client}
        session={{ company: "company_a", user: "u", token }}
      >
        <span />
      </BillingProvider>,
    );
    await flush();
    expect(client.setSession).toHaveBeenCalledWith({
      company: "company_a",
      user: "u",
      token,
    });
  });

  it_("does not refetch when only the token closure changes", async () => {
    // Inline `token: async () => …` is a new function every render. The
    // client keeps the newest and treats the pair, not the closure, as the
    // session — so nothing resets, and a later mint calls the newest one.
    const sent: string[] = [];
    const client = new SchematicBillingClient({
      apiUrl: "https://api.test",
      fetch: (async (_url: unknown, init?: RequestInit) => {
        sent.push(
          String(
            (init?.headers as Record<string, string>)["X-Schematic-Api-Key"],
          ),
        );
        return new Response(
          JSON.stringify({ data: { count: 0, invoices: [] }, params: {} }),
          { status: 200 },
        );
      }) as typeof fetch,
    });
    function Probe() {
      const { isPending } = useInvoices();
      return <span>{isPending ? "pending" : "ok"}</span>;
    }
    const at = (token: string) => (
      <BillingProvider
        billingClient={client}
        session={{ company: "company_a", token: async () => token }}
      >
        <Probe />
      </BillingProvider>
    );
    const view = render(at("t1"));
    await flush();
    view.rerender(at("t2"));
    await flush();
    expect(sent).toEqual(["t1"]);
  });

  it_("never caches a token the host minted for another company", async () => {
    // A's mint is slow and the user switches to B before it lands, so it
    // answers with B's token. Kept as A's, switching back would read B's
    // invoices under A.
    const sent: string[] = [];
    const client = new SchematicBillingClient({
      apiUrl: "https://api.test",
      fetch: (async (_url: unknown, init?: RequestInit) => {
        const auth = String(
          (init?.headers as Record<string, string>)["X-Schematic-Api-Key"],
        );
        sent.push(auth);
        return new Response(
          JSON.stringify({
            data: { count: 1, invoices: [{ id: `rows_for_${auth}` }] },
            params: {},
          }),
          { status: 200 },
        );
      }) as typeof fetch,
    });
    let current = "a";
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let mints = 0;
    const token = async () => {
      mints += 1;
      if (mints === 1) await gate;
      return `tok_${current}`;
    };
    function Probe() {
      const { data, isPending } = useInvoices();
      return <span>{isPending ? "pending" : data?.invoices[0]?.id}</span>;
    }
    const at = (company: string) => (
      <BillingProvider billingClient={client} session={{ company, token }}>
        <Probe />
      </BillingProvider>
    );
    const view = render(at("a"));
    await flush();
    current = "b";
    view.rerender(at("b"));
    await flush();
    release();
    await flush();
    await flush();
    expect(view.container.textContent).toBe("rows_for_tok_b");

    current = "a";
    view.rerender(at("a"));
    await flush();
    await flush();
    expect(view.container.textContent).toBe("rows_for_tok_a");
    expect(sent).toEqual(["tok_b", "tok_a"]);
  });

  it_(
    "empties the resource when the session ends, without an error",
    async () => {
      // A session ending empties the resource; it is not a failure and must
      // not read as one.
      let status: "pending" | "active" | "ended" = "active";
      const client = fakeClient({
        fetchInvoices: vi.fn(async () => rowsOf("inv_1")),
      });
      Object.defineProperty(client, "sessionStatus", { get: () => status });
      const { result } = renderHook(() => useInvoices(), {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <BillingProvider billingClient={client}>{children}</BillingProvider>
        ),
      });
      await flush();
      expect(result.current.data?.invoices).toHaveLength(1);

      status = "ended";
      act(() => {
        client.listeners.forEach((listener) => listener({ type: "ended" }));
      });
      await flush();
      expect(result.current).toMatchObject({
        data: undefined,
        error: undefined,
        isPending: false,
      });
      expect(client.fetchInvoices).toHaveBeenCalledTimes(1);
    },
  );

  it_(
    "refuses a prefetch that names another company at first render",
    async () => {
      // The host knew its session before the store existed — SSR hydration —
      // so nothing is emitted for the store to check later. The seed has to be
      // judged as it goes in.
      const client = fakeClient({
        fetchInvoices: vi.fn(async () => rowsOf("fetched")),
      });
      Object.defineProperty(client, "sessionStatus", { get: () => "active" });
      Object.defineProperty(client, "sessionKey", { get: () => "company_a" });
      const store = new BillingStore(client, {
        invoices: page("seeded"),
        sessionKey: "company_b",
      });
      store.connect();
      store.invoices.get({}).subscribe(() => {});
      await flush();
      expect(store.invoices.get({}).snapshot.data?.invoices[0].id).toBe(
        "fetched",
      );
    },
  );

  it_(
    "serves nothing once the session has ended, prefetch or not",
    async () => {
      const client = fakeClient({
        fetchInvoices: vi.fn(async () => rowsOf("fetched")),
      });
      Object.defineProperty(client, "sessionStatus", { get: () => "ended" });
      const store = new BillingStore(client, {
        invoices: page("seeded"),
        sessionKey: "company_a",
      });
      store.connect();
      store.invoices.get({}).subscribe(() => {});
      await flush();
      expect(store.invoices.get({}).snapshot.data).toBeUndefined();
      expect(client.fetchInvoices).not.toHaveBeenCalled();
    },
  );

  it_("holds a stamped prefetch until the session can be checked", async () => {
    // The stamp names a session; while auth is still pending there is
    // nothing to check it against. Showing the rows on trust would paint one
    // company's invoices for whoever the auth turns out to name, so they
    // wait — and go up without a request once the session says they are its.
    let status: "pending" | "active" | "ended" = "pending";
    let key: string | undefined = undefined;
    const client = fakeClient({
      fetchInvoices: vi.fn(async () => rowsOf("fetched")),
    });
    Object.defineProperty(client, "sessionStatus", { get: () => status });
    Object.defineProperty(client, "sessionKey", { get: () => key });
    const store = new BillingStore(client, {
      invoices: page("seeded"),
      sessionKey: "company_a",
    });
    store.connect();
    store.invoices.get({}).subscribe(() => {});
    await flush();
    expect(store.invoices.get({}).snapshot).toMatchObject({
      data: undefined,
      isPending: true,
    });

    status = "active";
    key = "company_a";
    act(() => {
      client.listeners.forEach((listener) => listener({ type: "started" }));
    });
    await flush();
    expect(store.invoices.get({}).snapshot.data?.invoices[0].id).toBe("seeded");
    expect(client.fetchInvoices).not.toHaveBeenCalled();
  });

  it_(
    "paints a stamped prefetch at render when the provider states the session",
    async () => {
      // SSR hydration under a provider that installs from an effect: the
      // client has not heard the session yet, but the provider knows it, and
      // says so — the rows need not wait for an effect the server never ran.
      const client = fakeClient({
        fetchInvoices: vi.fn(async () => rowsOf("fetched")),
      });
      Object.defineProperty(client, "sessionStatus", { get: () => "pending" });
      Object.defineProperty(client, "sessionKey", { get: () => undefined });
      const store = new BillingStore(
        client,
        {
          invoices: page("seeded"),
          sessionKey: sessionKey({ company: "co_a", token: "t" }),
        },
        { session: { company: "co_a", token: "t" } },
      );
      expect(store.invoices.get({}).snapshot.data?.invoices[0].id).toBe(
        "seeded",
      );

      const other = new BillingStore(
        client,
        {
          invoices: page("seeded"),
          sessionKey: sessionKey({ company: "co_a", token: "t" }),
        },
        { session: { company: "co_b", token: "t" } },
      );
      expect(other.invoices.get({}).snapshot.data).toBeUndefined();
    },
  );

  it_(
    "takes an unstamped prefetch at face value while the session is pending",
    async () => {
      // A host that fetched its own rows and hands them over is vouching for
      // them; nothing names another session, so there is nothing to hold for.
      const client = fakeClient({
        fetchInvoices: vi.fn(async () => rowsOf("fetched")),
      });
      Object.defineProperty(client, "sessionStatus", { get: () => "pending" });
      const store = new BillingStore(client, { invoices: page("seeded") });
      expect(store.invoices.get({}).snapshot.data?.invoices[0].id).toBe(
        "seeded",
      );
    },
  );

  it_("refuses a page while the session is still pending", async () => {
    // A prefetch puts rows on screen before auth has answered, so "load
    // more" is clickable with no session behind it. The page cannot be
    // fetched, and recording the refusal would leave an error sitting on
    // rows that are perfectly good — nothing clears it when the session
    // arrives, because the resource already has data.
    let status: "pending" | "active" | "ended" = "pending";
    const client = fakeClient({
      fetchInvoices: vi.fn(async () => rowsOf("fetched")),
    });
    Object.defineProperty(client, "sessionStatus", { get: () => status });
    const store = new BillingStore(client, {
      invoices: { invoices: [invoice("seeded")], count: 2, hasMore: true },
    });
    store.connect();
    store.invoices.get({}).subscribe(() => {});
    await flush();

    await store.loadMoreInvoices();
    expect(store.invoices.get({}).snapshot).toMatchObject({
      error: undefined,
      isPending: false,
    });
    expect(client.fetchInvoices).not.toHaveBeenCalled();

    // Once the session is real, the same click pages.
    status = "active";
    act(() => {
      client.listeners.forEach((listener) => listener({ type: "started" }));
    });
    await store.loadMoreInvoices();
    await flush();
    expect(
      store.invoices.get({}).snapshot.data?.invoices.map(({ id }) => id),
    ).toEqual(["seeded", "fetched"]);
  });

  it_(
    "retries a resource that failed holding rows, once a session arrives",
    async () => {
      // A failure is not a reason to retry on its own, but a session
      // arriving is: it is what a request that failed for want of one was
      // waiting for, rows on screen or not.
      const client = fakeClient({
        fetchInvoices: vi.fn(async () => rowsOf("inv_1")),
      });
      const { result } = renderHook(() => useInvoices(), {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <BillingProvider billingClient={client}>{children}</BillingProvider>
        ),
      });
      await flush();
      expect(result.current.data?.invoices[0].id).toBe("inv_1");

      client.fetchInvoices = vi.fn(async () => {
        throw new Error("A session is required to read data.");
      });
      await act(() => {
        result.current.refetch();
        return flush();
      });
      expect(result.current.error?.message).toBe(
        "A session is required to read data.",
      );
      expect(result.current.data?.invoices[0].id).toBe("inv_1");

      client.fetchInvoices = vi.fn(async () => rowsOf("recovered"));
      act(() => {
        client.listeners.forEach((listener) => listener({ type: "started" }));
      });
      await flush();
      expect(result.current.error).toBeUndefined();
      expect(result.current.data?.invoices[0].id).toBe("recovered");
    },
  );

  it_("drops a prefetch that belongs to another session", async () => {
    // A cached page, or a tab that switched company while this one sat
    // there: the rows are somebody else's.
    let status: "pending" | "active" | "ended" = "pending";
    let key: string | undefined = undefined;
    const client = fakeClient({
      fetchInvoices: vi.fn(async () => rowsOf("fetched")),
    });
    Object.defineProperty(client, "sessionStatus", { get: () => status });
    Object.defineProperty(client, "sessionKey", { get: () => key });
    const store = new BillingStore(client, {
      invoices: page("seeded"),
      sessionKey: "company_a",
    });
    store.connect();
    store.invoices.get({}).subscribe(() => {});
    await flush();

    status = "active";
    key = "company_b";
    act(() => {
      client.listeners.forEach((listener) => listener({ type: "started" }));
    });
    await flush();
    expect(store.invoices.get({}).snapshot.data?.invoices[0].id).toBe(
      "fetched",
    );
  });

  it_("installs the session before the first request goes out", async () => {
    // Children subscribe before the provider's effects run. Left to
    // themselves they would fetch under whatever the client held — another
    // session's token, or none — so the store holds them until the
    // provider has said whose data this is.
    const order: string[] = [];
    const client = fakeClient({
      fetchInvoices: vi.fn(async () => {
        order.push("fetch");
        return rowsOf("inv_1");
      }),
      setSession: vi.fn(() => {
        order.push("session");
      }),
    });
    const { result } = renderHook(() => useInvoices(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <BillingProvider
          billingClient={client}
          session={{ company: "co_a", token: "t" }}
        >
          {children}
        </BillingProvider>
      ),
    });
    await flush();
    expect(order[0]).toBe("session");
    expect(order).toContain("fetch");
    expect(result.current.data?.invoices[0].id).toBe("inv_1");
  });

  it_("does not fetch before it is connected", async () => {
    const client = fakeClient({
      fetchInvoices: vi.fn(async () => rowsOf("inv_1")),
    });
    const store = new BillingStore(client);
    store.invoices.get({}).subscribe(() => {});
    await flush();
    expect(client.fetchInvoices).not.toHaveBeenCalled();
    expect(store.invoices.get({}).snapshot.isPending).toBe(true);

    store.connect();
    await flush();
    expect(client.fetchInvoices).toHaveBeenCalledTimes(1);
    expect(store.invoices.get({}).snapshot.data?.invoices[0].id).toBe("inv_1");
  });

  it_(
    "reports a client already reading another session, from an effect",
    async () => {
      // Two providers over one client: a client holds one session, so they
      // overwrite each other's. Worth saying once. And said, and installed,
      // from an effect — the first provider's store is listening, and a
      // reset fired from inside the second's render would update its
      // subscribers mid-render.
      const errors: string[] = [];
      const warnings: string[] = [];
      const errorSpy = vi
        .spyOn(console, "error")
        .mockImplementation((...args: unknown[]) => {
          errors.push(args.map(String).join(" "));
        });
      const warnSpy = vi
        .spyOn(console, "warn")
        .mockImplementation((...args: unknown[]) => {
          warnings.push(args.map(String).join(" "));
        });
      const client = new SchematicBillingClient({
        apiUrl: "https://api.test",
        fetch: (async () =>
          new Response(
            JSON.stringify({ data: { count: 0, invoices: [] }, params: {} }),
            { status: 200 },
          )) as typeof fetch,
      });
      function Probe() {
        const { isPending } = useInvoices();
        return <span>{isPending ? "pending" : "ok"}</span>;
      }
      const a = { company: "co_a", token: "t" };
      const b = { company: "co_b", token: "t" };
      const view = render(
        <BillingProvider billingClient={client} session={a}>
          <Probe />
        </BillingProvider>,
      );
      await flush();
      view.rerender(
        <>
          <BillingProvider billingClient={client} session={a}>
            <Probe />
          </BillingProvider>
          <BillingProvider billingClient={client} session={b}>
            <Probe />
          </BillingProvider>
        </>,
      );
      await flush();
      errorSpy.mockRestore();
      warnSpy.mockRestore();
      expect(
        errors.filter((e) => e.includes("Cannot update a component")),
      ).toHaveLength(0);
      expect(
        warnings.filter((w) => w === SESSION_REPLACED_MESSAGE),
      ).toHaveLength(1);
    },
  );

  it_(
    "seeds the first store only, not one rebuilt for another client",
    async () => {
      // Rows prefetched at mount belong to the first store; a store rebuilt
      // for a swapped client would otherwise adopt them over whatever the
      // first one had refetched since — and, unstamped, under whatever
      // session is current by then.
      const first = fakeClient({
        fetchInvoices: vi.fn(async () => rowsOf("first")),
      });
      const second = fakeClient({
        fetchInvoices: vi.fn(async () => rowsOf("second")),
      });
      const tree = (client: BillingProviderClient) => (
        <StrictMode>
          <BillingProvider
            billingClient={client}
            session={{ company: "co_a", token: "t" }}
            initialData={{ invoices: page("seeded") }}
          >
            <Probe />
          </BillingProvider>
        </StrictMode>
      );
      function Probe() {
        const { data } = useInvoices();
        return <span>{data?.invoices[0]?.id ?? "pending"}</span>;
      }
      const view = render(tree(first));
      expect(view.container.textContent).toBe("seeded");
      await flush();
      expect(view.container.textContent).toBe("seeded");
      expect(first.fetchInvoices).not.toHaveBeenCalled();

      view.rerender(tree(second));
      await flush();
      expect(view.container.textContent).toBe("second");
      expect(second.fetchInvoices).toHaveBeenCalledTimes(1);
    },
  );

  it_("serves any number of distinct row sets without looping", async () => {
    // A handle cache that evicts hands `useSyncExternalStore` a new handle
    // on every read once keys outnumber its slots, and it re-renders until
    // React gives up.
    const client = fakeClient({
      fetchInvoices: vi.fn(async () => rowsOf("inv_1")),
    });
    function Raw({ k }: { k: number }) {
      // Stable, the way `useInvoices` builds them: a subscribe function
      // that changes identity makes `useSyncExternalStore` resubscribe.
      const source = useBillingDataSource();
      const params = useMemo(() => ({ k }) as never, [k]);
      const subscribe = useCallback(
        (listener: () => void) =>
          source.subscribe("invoices", params, listener),
        [source, params],
      );
      const getSnapshot = useCallback(
        () => source.handle("invoices", params),
        [source, params],
      );
      const handle = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
      return <i>{handle.isPending ? "p" : "d"}</i>;
    }
    const view = render(
      <BillingProvider billingClient={client}>
        {Array.from({ length: 40 }, (_, i) => (
          <Raw key={i} k={i} />
        ))}
      </BillingProvider>,
    );
    await flush();
    expect(view.container.querySelectorAll("i")).toHaveLength(40);
    expect(view.container.textContent).toBe("d".repeat(40));
    expect(client.fetchInvoices).toHaveBeenCalledTimes(40);
  });

  it("keys a row set only by the fields the request reads", () => {
    expect(
      normalizeInvoiceQuery({
        includePending: false,
        extra: Date.now(),
      } as never),
    ).toEqual({});
    expect(
      normalizeInvoiceQuery({ includePending: true, extra: 1 } as never),
    ).toEqual({ includePending: true });
  });

  it_("stays pending while the session is still pending", async () => {
    // Pending is not empty: something is coming, so the resource waits
    // rather than settling on an empty history.
    const client = fakeClient({
      fetchInvoices: vi.fn(async () => rowsOf("inv_1")),
    });
    Object.defineProperty(client, "sessionStatus", { get: () => "pending" });
    const { result } = renderHook(() => useInvoices(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      ),
    });
    await flush();
    expect(result.current).toMatchObject({
      data: undefined,
      error: undefined,
      isPending: true,
    });
    expect(client.fetchInvoices).not.toHaveBeenCalled();
  });

  it_("loads what a starting session has not got yet", async () => {
    // Sign-in after a sign-out: the store was emptied, and the event says
    // there is a session to fill it for.
    let status: "pending" | "active" | "ended" = "ended";
    const client = fakeClient({
      fetchInvoices: vi.fn(async () => rowsOf("inv_1")),
    });
    Object.defineProperty(client, "sessionStatus", { get: () => status });
    const { result } = renderHook(() => useInvoices(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      ),
    });
    await flush();
    expect(client.fetchInvoices).not.toHaveBeenCalled();

    status = "active";
    act(() => {
      client.listeners.forEach((listener) => listener({ type: "started" }));
    });
    await flush();
    expect(result.current.data?.invoices).toHaveLength(1);
  });

  it_("drops what is loaded when the company changes", async () => {
    const client = fakeClient({
      fetchInvoices: vi.fn(async () => rowsOf("inv_1")),
    });
    const { result } = renderHook(() => useInvoices(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      ),
    });
    await flush();
    expect(client.fetchInvoices).toHaveBeenCalledTimes(1);

    act(() => {
      client.listeners.forEach((listener) => listener({ type: "changed" }));
    });
    await flush();
    expect(client.fetchInvoices).toHaveBeenCalledTimes(2);
    expect(result.current.data?.invoices).toHaveLength(1);
  });

  it_(
    "stop paging when a page comes back empty despite the count",
    async () => {
      // The rows and the count are two queries: invoices voided between them
      // leave a count that outruns the history. Without this `hasMore`
      // stays true and every further page fetches nothing.
      const rows = Array.from({ length: 12 }, (_, i) => invoice(`inv_${i}`));
      const client = fakeClient({
        fetchInvoices: vi.fn(async ({ offset }) => ({
          invoices: rows.slice(offset, offset + 12),
          count: 30,
        })),
      });
      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      );
      const { result } = renderHook(() => useInvoices(), { wrapper });
      await flush();
      expect(result.current.data).toMatchObject({ count: 30, hasMore: true });

      act(() => void result.current.loadMore());
      await flush();
      expect(result.current.data).toMatchObject({ hasMore: false });
      expect(result.current.data?.invoices).toHaveLength(12);

      act(() => void result.current.loadMore());
      expect(client.fetchInvoices).toHaveBeenCalledTimes(2);
    },
  );

  it_("refetch a window larger than the API serves, in pages", async () => {
    // A window paged past the API's cap still comes back whole: one
    // request would be a 400, and only the first page would drop the rest.
    const rows = Array.from({ length: 400 }, (_, i) => invoice(`inv_${i}`));
    const client = fakeClient({ fetchInvoices: vi.fn(serve(rows)) });
    const store = new BillingStore(client, {}, { pageSize: 260 });
    store.connect();
    store.invoices.get({}).subscribe(() => {});
    await flush();

    const asked = (client.fetchInvoices as ReturnType<typeof vi.fn>).mock.calls;
    expect(asked.map((call) => call[0])).toEqual([
      { limit: 250, offset: 0 },
      { limit: 10, offset: 250 },
    ]);
    expect(store.invoices.get({}).snapshot.data).toMatchObject({
      count: 400,
      hasMore: true,
    });
    expect(store.invoices.get({}).snapshot.data?.invoices).toHaveLength(260);

    store.invalidateAll();
    await flush();
    expect(store.invoices.get({}).snapshot.data?.invoices).toHaveLength(260);
  });

  it_("stops walking a window when the history shrank under it", async () => {
    // The count and the rows are two queries: a window that outruns what the
    // server will hand back must not ask for the same offset forever.
    const rows = Array.from({ length: 12 }, (_, i) => invoice(`inv_${i}`));
    const client = fakeClient({
      fetchInvoices: vi.fn(async ({ limit, offset }) => ({
        invoices: rows.slice(offset, offset + limit),
        count: 400,
      })),
    });
    const store = new BillingStore(client, {}, { pageSize: 260 });
    store.connect();
    store.invoices.get({}).subscribe(() => {});
    await flush();
    expect(store.invoices.get({}).snapshot.data?.invoices).toHaveLength(12);
    expect(client.fetchInvoices).toHaveBeenCalledTimes(2);
  });

  it_(
    "SchematicProvider provides the billing hooks alongside flags",
    async () => {
      const client = fakeClient({
        fetchInvoices: vi.fn(async () => rowsOf("inv_1")),
      });
      function Probe() {
        const { data } = useInvoices();
        return (
          <span>{data === undefined ? "pending" : data.invoices[0].id}</span>
        );
      }
      render(
        <SchematicProvider publishableKey="pk" billingClient={client}>
          <Probe />
        </SchematicProvider>,
      );
      expect(screen.getByText("pending")).toBeTruthy();
      await flush();
      expect(screen.getByText("inv_1")).toBeTruthy();
    },
  );

  it_("reads billing from the API a host's own client points at", async () => {
    // The case worth catching: flags from staging, billing from production.
    // The provider builds the billing client, so it has to take the API from
    // the client it was handed — defaulting would send this session's access
    // token to api.schematichq.com.
    const requests: Array<{ url: string; headers: Record<string, string> }> =
      [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      requests.push({
        url: String(url),
        headers: (init.headers ?? {}) as Record<string, string>,
      });
      return new Response(
        JSON.stringify({ data: { count: 0, invoices: [] }, params: {} }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    try {
      function Probe() {
        useInvoices();
        return null;
      }
      render(
        <SchematicProvider
          client={new Schematic("pk", { apiUrl: "https://api.staging.test" })}
          session={{ company: "co_1", token: "tok" }}
        >
          <Probe />
        </SchematicProvider>,
      );
      await flush();

      expect(requests).toHaveLength(1);
      expect(requests[0].url).toMatch(/^https:\/\/api\.staging\.test\//);
      // Stamped as the React SDK, not as the client it was built beside.
      expect(requests[0].headers["X-Schematic-Client-Version"]).toMatch(
        /^schematic-react@/,
      );
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it_(
    "reads the public catalog with the publishable key before anyone signs in",
    async () => {
      const requests: Array<{ url: string; headers: Record<string, string> }> =
        [];
      const realFetch = globalThis.fetch;
      globalThis.fetch = (async (url: string, init: RequestInit) => {
        requests.push({
          url: String(url),
          headers: (init.headers ?? {}) as Record<string, string>,
        });
        return new Response(
          JSON.stringify({
            data: {
              add_ons: [],
              capabilities: { badge_visibility: false, checkout: false },
              credit_bundles: [],
              custom_credit_amounts: [],
              custom_plan_cta: {},
              default_currency: "usd",
              id: "cat_1",
              name: "Default",
              plans: [],
            },
          }),
          { status: 200 },
        );
      }) as unknown as typeof fetch;

      try {
        function Probe() {
          const { data } = useCatalog();
          return <span>{data === undefined ? "pending" : data.source}</span>;
        }
        render(
          <SchematicProvider
            client={new Schematic("pk_live", { apiUrl: "https://api.test" })}
            session={null}
          >
            <Probe />
          </SchematicProvider>,
        );
        await flush();

        expect(screen.getByText("public")).toBeTruthy();
        expect(requests).toHaveLength(1);
        expect(requests[0].url).toBe("https://api.test/public/catalog");
        expect(requests[0].headers["X-Schematic-Api-Key"]).toBe("pk_live");
      } finally {
        globalThis.fetch = realFetch;
      }
    },
  );

  it_("keeps what it loaded when only the client object changes", async () => {
    // `client={new Schematic(...)}` inline is a new object every render, and
    // says nothing new. The billing client owns the store, so rebuilding it
    // on that would drop every loaded row and start the token cache over: a
    // list snapping back to its skeleton and re-paging from one, and a mint
    // against the host's auth endpoint, on every render of an ancestor.
    let fetches = 0;
    const token = vi.fn(async () => "tok");
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      fetches += 1;
      return new Response(
        JSON.stringify({
          data: { count: 1, invoices: [{ id: "inv_1" }] },
          params: {},
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    try {
      function Probe() {
        const { data } = useInvoices();
        return <span>{data?.invoices[0]?.id ?? "pending"}</span>;
      }
      const at = () => (
        <SchematicProvider
          client={new Schematic("pk", { apiUrl: "https://api.staging.test" })}
          session={{ company: "co_1", token }}
        >
          <Probe />
        </SchematicProvider>
      );

      const view = render(at());
      await flush();
      expect(view.container.textContent).toBe("inv_1");
      expect(fetches).toBe(1);

      view.rerender(at());
      await flush();
      view.rerender(at());
      await flush();

      expect(view.container.textContent).toBe("inv_1");
      expect(fetches).toBe(1);
      expect(token).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it_(
    "BillingDataProvider feeds the hooks from plain data with status overrides",
    () => {
      const onRefetch = vi.fn();
      const { result } = renderHook(() => useInvoices(), {
        wrapper: ({ children }) => (
          <BillingDataProvider
            data={{ invoices: page("inv_1") }}
            status={{ invoices: { error: new Error("x") } }}
            onRefetch={onRefetch}
          >
            {children}
          </BillingDataProvider>
        ),
      });
      expect(result.current).toMatchObject({ error: new Error("x") });
      expect(result.current.data?.invoices).toHaveLength(1);
      result.current.refetch();
      expect(onRefetch).toHaveBeenCalledWith("invoices");
    },
  );
});

describe("useUpcomingInvoice", () => {
  const wrap = (client: BillingProviderClient, initialData?: BillingData) => {
    function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <BillingProvider billingClient={client} initialData={initialData}>
          {children}
        </BillingProvider>
      );
    }
    return Wrapper;
  };

  it_("reports the missing-source error outside any provider", () => {
    const { result } = renderHook(() => useUpcomingInvoice());
    expect(result.current.error?.message).toBe(MISSING_BILLING_SOURCE_MESSAGE);
  });

  it_("loads the next bill once for every reader", async () => {
    const client = fakeClient({
      fetchUpcomingInvoice: vi.fn(async () => bill(6800)),
    });
    const { result } = renderHook(
      () => [useUpcomingInvoice(), useUpcomingInvoice()] as const,
      { wrapper: wrap(client) },
    );
    expect(result.current[0].isPending).toBe(true);
    await flush();
    expect(result.current[0].data?.amountDue).toBe(6800);
    expect(result.current[1].data).toBe(result.current[0].data);
    expect(client.fetchUpcomingInvoice).toHaveBeenCalledTimes(1);
    act(() => result.current[0].refetch());
    await flush();
    expect(client.fetchUpcomingInvoice).toHaveBeenCalledTimes(2);
  });

  it_("reads no next bill as loaded, not as pending", async () => {
    // `null` is the server's answer — no subscription — and an element
    // renders an empty state on it. Only `undefined` means not loaded.
    const client = fakeClient();
    const { result } = renderHook(() => useUpcomingInvoice(), {
      wrapper: wrap(client),
    });
    await flush();
    expect(result.current).toMatchObject({
      data: null,
      error: undefined,
      isPending: false,
    });
  });

  it_("serves a prefetched bill without a request", async () => {
    const client = fakeClient({
      fetchUpcomingInvoice: vi.fn(async () => bill(1)),
    });
    const { result } = renderHook(() => useUpcomingInvoice(), {
      wrapper: wrap(client, { upcomingInvoice: bill(6800) }),
    });
    expect(result.current.data?.amountDue).toBe(6800);
    await flush();
    expect(client.fetchUpcomingInvoice).not.toHaveBeenCalled();
  });

  it_("serves a prefetched null without asking again", async () => {
    // The prefetch already made the request whose answer is "nothing";
    // a truthiness check on the seed would make the page ask once more.
    const client = fakeClient({
      fetchUpcomingInvoice: vi.fn(async () => bill(1)),
    });
    const { result } = renderHook(() => useUpcomingInvoice(), {
      wrapper: wrap(client, { upcomingInvoice: null }),
    });
    expect(result.current).toMatchObject({ data: null, isPending: false });
    await flush();
    expect(client.fetchUpcomingInvoice).not.toHaveBeenCalled();
  });

  it_("seeds each resource the prefetch carried, and only those", async () => {
    const client = fakeClient({
      fetchInvoices: vi.fn(async () => rowsOf("fetched")),
      fetchUpcomingInvoice: vi.fn(async () => bill(1)),
    });
    const { result } = renderHook(
      () => [useInvoices(), useUpcomingInvoice()] as const,
      { wrapper: wrap(client, { upcomingInvoice: bill(6800) }) },
    );
    expect(result.current[1].data?.amountDue).toBe(6800);
    expect(result.current[0].isPending).toBe(true);
    await flush();
    expect(result.current[0].data?.invoices[0].id).toBe("fetched");
    expect(client.fetchUpcomingInvoice).not.toHaveBeenCalled();
  });

  it_(
    "holds a stamped bill with the rows until the session is checked",
    async () => {
      let status: "pending" | "active" | "ended" = "pending";
      let key: string | undefined = undefined;
      const client = fakeClient({
        fetchUpcomingInvoice: vi.fn(async () => bill(1)),
      });
      Object.defineProperty(client, "sessionStatus", { get: () => status });
      Object.defineProperty(client, "sessionKey", { get: () => key });
      const store = new BillingStore(client, {
        invoices: page("seeded"),
        upcomingInvoice: bill(6800),
        sessionKey: "company_a",
      });
      store.connect();
      const resource = store.upcomingInvoice.get({});
      resource.subscribe(() => {});
      await flush();
      expect(resource.snapshot).toMatchObject({
        data: undefined,
        isPending: true,
      });

      status = "active";
      key = "company_a";
      act(() => {
        client.listeners.forEach((listener) => listener({ type: "started" }));
      });
      await flush();
      expect(resource.snapshot.data?.amountDue).toBe(6800);
      expect(store.invoices.get({}).snapshot.data?.invoices[0].id).toBe(
        "seeded",
      );
      expect(client.fetchUpcomingInvoice).not.toHaveBeenCalled();
    },
  );

  it_("drops a bill prefetched for another session", async () => {
    const client = fakeClient({
      fetchUpcomingInvoice: vi.fn(async () => bill(1)),
    });
    Object.defineProperty(client, "sessionStatus", { get: () => "active" });
    Object.defineProperty(client, "sessionKey", { get: () => "company_a" });
    const store = new BillingStore(client, {
      upcomingInvoice: bill(6800),
      sessionKey: "company_b",
    });
    store.connect();
    const resource = store.upcomingInvoice.get({});
    resource.subscribe(() => {});
    await flush();
    expect(resource.snapshot.data?.amountDue).toBe(1);
  });

  it_("drops the bill when the session changes, and reloads it", async () => {
    const client = fakeClient({
      fetchUpcomingInvoice: vi.fn(async () => bill(6800)),
    });
    const { result } = renderHook(() => useUpcomingInvoice(), {
      wrapper: wrap(client),
    });
    await flush();
    expect(client.fetchUpcomingInvoice).toHaveBeenCalledTimes(1);
    act(() => {
      client.listeners.forEach((listener) => listener({ type: "changed" }));
    });
    await flush();
    expect(client.fetchUpcomingInvoice).toHaveBeenCalledTimes(2);
    expect(result.current.data?.amountDue).toBe(6800);
  });

  it_("waits rather than failing while the session is pending", async () => {
    const client = fakeClient({
      fetchUpcomingInvoice: vi.fn(async () => bill(6800)),
    });
    Object.defineProperty(client, "sessionStatus", { get: () => "pending" });
    const { result } = renderHook(() => useUpcomingInvoice(), {
      wrapper: wrap(client),
    });
    await flush();
    expect(result.current).toMatchObject({
      data: undefined,
      error: undefined,
      isPending: true,
    });
    expect(client.fetchUpcomingInvoice).not.toHaveBeenCalled();
  });

  it_("serves it from plain data with no client at all", () => {
    const { result } = renderHook(() => useUpcomingInvoice(), {
      wrapper: ({ children }) => (
        <BillingProvider initialData={{ upcomingInvoice: null }}>
          {children}
        </BillingProvider>
      ),
    });
    expect(result.current).toMatchObject({ data: null, isPending: false });
  });
});

describe("usePaymentMethods", () => {
  const wrap = (client: BillingProviderClient, initialData?: BillingData) => {
    function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <BillingProvider billingClient={client} initialData={initialData}>
          {children}
        </BillingProvider>
      );
    }
    return Wrapper;
  };

  /** A write the test lands or fails by hand. */
  const deferred = () => {
    let resolve!: () => void;
    let reject!: (cause: unknown) => void;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };

  it_("reports the missing-source error outside any provider", async () => {
    const { result } = renderHook(() => usePaymentMethods());
    expect(result.current.error?.message).toBe(MISSING_BILLING_SOURCE_MESSAGE);
    expect(result.current.isPending).toBe(false);
    await expect(result.current.setDefault("pm_1")).rejects.toThrow(
      MISSING_BILLING_SOURCE_MESSAGE,
    );
    await expect(result.current.remove("1")).rejects.toThrow(
      MISSING_BILLING_SOURCE_MESSAGE,
    );
  });

  it_("loads the list once for every reader", async () => {
    const client = fakeClient({
      fetchPaymentMethods: vi.fn(async () => [card("1", true), card("2")]),
    });
    const { result } = renderHook(
      () => [usePaymentMethods(), usePaymentMethods()] as const,
      { wrapper: wrap(client) },
    );
    expect(result.current[0].isPending).toBe(true);
    await flush();
    expect(result.current[0].data?.map((m) => m.id)).toEqual(["1", "2"]);
    expect(result.current[1].data).toBe(result.current[0].data);
    expect(result.current[0]).toMatchObject({
      isMutating: false,
      mutationError: undefined,
    });
    expect(client.fetchPaymentMethods).toHaveBeenCalledTimes(1);
    act(() => result.current[0].refetch());
    await flush();
    expect(client.fetchPaymentMethods).toHaveBeenCalledTimes(2);
  });

  it_("reads an empty list as loaded, not as pending", async () => {
    const client = fakeClient();
    const { result } = renderHook(() => usePaymentMethods(), {
      wrapper: wrap(client),
    });
    await flush();
    expect(result.current).toMatchObject({
      data: [],
      error: undefined,
      isPending: false,
    });
  });

  it_("serves a prefetched list without a request", async () => {
    const client = fakeClient({
      fetchPaymentMethods: vi.fn(async () => [card("fetched")]),
    });
    const { result } = renderHook(() => usePaymentMethods(), {
      wrapper: wrap(client, { paymentMethods: [card("seeded")] }),
    });
    expect(result.current.data?.[0].id).toBe("seeded");
    await flush();
    expect(client.fetchPaymentMethods).not.toHaveBeenCalled();
  });

  it_("serves a prefetched empty list without asking again", async () => {
    const client = fakeClient({
      fetchPaymentMethods: vi.fn(async () => [card("fetched")]),
    });
    const { result } = renderHook(() => usePaymentMethods(), {
      wrapper: wrap(client, { paymentMethods: [] }),
    });
    expect(result.current).toMatchObject({ data: [], isPending: false });
    await flush();
    expect(client.fetchPaymentMethods).not.toHaveBeenCalled();
  });

  it_("seeds each resource the prefetch carried, and only those", async () => {
    const client = fakeClient({
      fetchUpcomingInvoice: vi.fn(async () => bill(1)),
      fetchPaymentMethods: vi.fn(async () => [card("fetched")]),
    });
    const { result } = renderHook(
      () => [useUpcomingInvoice(), usePaymentMethods()] as const,
      { wrapper: wrap(client, { paymentMethods: [card("seeded")] }) },
    );
    expect(result.current[1].data?.[0].id).toBe("seeded");
    expect(result.current[0].isPending).toBe(true);
    await flush();
    expect(result.current[0].data?.amountDue).toBe(1);
    expect(client.fetchPaymentMethods).not.toHaveBeenCalled();
  });

  it_(
    "holds a stamped list with the rows until the session is checked",
    async () => {
      let status: "pending" | "active" | "ended" = "pending";
      let key: string | undefined = undefined;
      const client = fakeClient({
        fetchPaymentMethods: vi.fn(async () => [card("fetched")]),
      });
      Object.defineProperty(client, "sessionStatus", { get: () => status });
      Object.defineProperty(client, "sessionKey", { get: () => key });
      const store = new BillingStore(client, {
        invoices: page("seeded"),
        paymentMethods: [card("seeded")],
        sessionKey: "company_a",
      });
      store.connect();
      const resource = store.paymentMethods.get({});
      resource.subscribe(() => {});
      await flush();
      expect(resource.snapshot).toMatchObject({
        data: undefined,
        isPending: true,
      });

      status = "active";
      key = "company_a";
      act(() => {
        client.listeners.forEach((listener) => listener({ type: "started" }));
      });
      await flush();
      expect(resource.snapshot.data?.[0].id).toBe("seeded");
      expect(store.invoices.get({}).snapshot.data?.invoices[0].id).toBe(
        "seeded",
      );
      expect(client.fetchPaymentMethods).not.toHaveBeenCalled();
    },
  );

  it_("drops a list prefetched for another session", async () => {
    const client = fakeClient({
      fetchPaymentMethods: vi.fn(async () => [card("fetched")]),
    });
    Object.defineProperty(client, "sessionStatus", { get: () => "active" });
    Object.defineProperty(client, "sessionKey", { get: () => "company_a" });
    const store = new BillingStore(client, {
      paymentMethods: [card("seeded")],
      sessionKey: "company_b",
    });
    store.connect();
    const resource = store.paymentMethods.get({});
    resource.subscribe(() => {});
    await flush();
    expect(resource.snapshot.data?.[0].id).toBe("fetched");
  });

  it_("drops the list when the session changes, and reloads it", async () => {
    const client = fakeClient({
      fetchPaymentMethods: vi.fn(async () => [card("1")]),
    });
    const { result } = renderHook(() => usePaymentMethods(), {
      wrapper: wrap(client),
    });
    await flush();
    expect(client.fetchPaymentMethods).toHaveBeenCalledTimes(1);
    act(() => {
      client.listeners.forEach((listener) => listener({ type: "changed" }));
    });
    await flush();
    expect(client.fetchPaymentMethods).toHaveBeenCalledTimes(2);
    expect(result.current.data?.[0].id).toBe("1");
  });

  it_("waits rather than failing while the session is pending", async () => {
    const client = fakeClient({
      fetchPaymentMethods: vi.fn(async () => [card("1")]),
    });
    Object.defineProperty(client, "sessionStatus", { get: () => "pending" });
    const { result } = renderHook(() => usePaymentMethods(), {
      wrapper: wrap(client),
    });
    await flush();
    expect(result.current).toMatchObject({
      data: undefined,
      error: undefined,
      isPending: true,
    });
    expect(client.fetchPaymentMethods).not.toHaveBeenCalled();
  });

  it_("setDefault writes through the client and reloads the list", async () => {
    let rows = [card("1", true), card("2")];
    const client = fakeClient({
      fetchPaymentMethods: vi.fn(async () => rows),
      updatePaymentMethod: vi.fn(async (externalId: string) => {
        rows = rows.map((m) => card(m.id, m.externalId === externalId));
      }),
    });
    const { result } = renderHook(() => usePaymentMethods(), {
      wrapper: wrap(client),
    });
    await flush();
    expect(result.current.data?.find((m) => m.isDefault)?.id).toBe("1");

    await act(() => result.current.setDefault("pm_2"));
    expect(client.updatePaymentMethod).toHaveBeenCalledWith("pm_2");
    expect(client.fetchPaymentMethods).toHaveBeenCalledTimes(2);
    expect(result.current.data?.find((m) => m.isDefault)?.id).toBe("2");
    expect(result.current).toMatchObject({
      isMutating: false,
      mutationError: undefined,
    });
  });

  it_(
    "save writes without making the method the default and reloads the list",
    async () => {
      let rows = [card("1", true)];
      const client = fakeClient({
        fetchPaymentMethods: vi.fn(async () => rows),
        updatePaymentMethod: vi.fn(async () => {
          rows = [...rows, card("2")];
        }),
      });
      const { result } = renderHook(() => usePaymentMethods(), {
        wrapper: wrap(client),
      });
      await flush();

      await act(() => result.current.save("pm_2"));
      expect(client.updatePaymentMethod).toHaveBeenCalledWith("pm_2", {
        makeDefault: false,
      });
      expect(client.fetchPaymentMethods).toHaveBeenCalledTimes(2);
      expect(result.current.data?.map((m) => m.id)).toEqual(["1", "2"]);
      expect(result.current.data?.find((m) => m.isDefault)?.id).toBe("1");
    },
  );

  it_("remove writes through the client and reloads the list", async () => {
    let rows = [card("1", true), card("2")];
    const client = fakeClient({
      fetchPaymentMethods: vi.fn(async () => rows),
      deletePaymentMethod: vi.fn(async (id: string) => {
        rows = rows.filter((m) => m.id !== id);
      }),
    });
    const { result } = renderHook(() => usePaymentMethods(), {
      wrapper: wrap(client),
    });
    await flush();
    expect(result.current.data).toHaveLength(2);

    await act(() => result.current.remove("2"));
    expect(client.deletePaymentMethod).toHaveBeenCalledWith("2");
    expect(client.fetchPaymentMethods).toHaveBeenCalledTimes(2);
    expect(result.current.data?.map((m) => m.id)).toEqual(["1"]);
  });

  it_("reads as mutating while a write is on the wire", async () => {
    const write = deferred();
    const client = fakeClient({
      fetchPaymentMethods: vi.fn(async () => [card("1", true)]),
      updatePaymentMethod: vi.fn(() => write.promise),
    });
    const { result } = renderHook(() => usePaymentMethods(), {
      wrapper: wrap(client),
    });
    await flush();
    expect(result.current.isMutating).toBe(false);

    let settled!: Promise<void>;
    act(() => {
      settled = result.current.setDefault("pm_1");
    });
    expect(result.current.isMutating).toBe(true);
    expect(result.current.isPending).toBe(false);

    write.resolve();
    await act(() => settled);
    expect(result.current.isMutating).toBe(false);
  });

  it_(
    "a failed write rejects and surfaces mutationError, and the next success clears it",
    async () => {
      const client = fakeClient({
        fetchPaymentMethods: vi.fn(async () => [card("1", true), card("2")]),
        deletePaymentMethod: vi
          .fn<(id: string) => Promise<void>>()
          .mockRejectedValueOnce(new Error("in use"))
          .mockResolvedValueOnce(undefined),
      });
      const { result } = renderHook(() => usePaymentMethods(), {
        wrapper: wrap(client),
      });
      await flush();

      let rejected: unknown;
      await act(async () => {
        await result.current.remove("1").catch((cause: unknown) => {
          rejected = cause;
        });
      });
      expect(rejected).toEqual(new Error("in use"));
      expect(result.current.mutationError?.message).toBe("in use");
      expect(result.current.isMutating).toBe(false);
      expect(result.current.error).toBeUndefined();
      expect(result.current.data).toHaveLength(2);
      expect(client.fetchPaymentMethods).toHaveBeenCalledTimes(1);

      await act(() => result.current.remove("2"));
      expect(result.current.mutationError).toBeUndefined();
      expect(client.fetchPaymentMethods).toHaveBeenCalledTimes(2);
    },
  );

  it_(
    "stays mutating until the last of two overlapping writes lands",
    async () => {
      const first = deferred();
      const second = deferred();
      const client = fakeClient({
        fetchPaymentMethods: vi.fn(async () => [card("1", true), card("2")]),
        updatePaymentMethod: vi
          .fn<(externalId: string) => Promise<void>>()
          .mockReturnValueOnce(first.promise)
          .mockReturnValueOnce(second.promise),
      });
      const { result } = renderHook(() => usePaymentMethods(), {
        wrapper: wrap(client),
      });
      await flush();

      let one!: Promise<void>;
      let two!: Promise<void>;
      act(() => {
        one = result.current.setDefault("pm_1");
        two = result.current.setDefault("pm_2");
      });
      expect(client.updatePaymentMethod).toHaveBeenCalledTimes(2);
      expect(result.current.isMutating).toBe(true);

      first.resolve();
      await act(() => one);
      expect(result.current.isMutating).toBe(true);

      second.resolve();
      await act(() => two);
      expect(result.current.isMutating).toBe(false);
    },
  );

  it_("does not reload a list nobody has read after a write", async () => {
    const client = fakeClient();
    const store = new BillingStore(client);
    store.connect();
    await store.setDefaultPaymentMethod("pm_1");
    expect(client.updatePaymentMethod).toHaveBeenCalledWith("pm_1");
    expect(client.fetchPaymentMethods).not.toHaveBeenCalled();
  });

  it_("rejects writes from plain data with no client at all", async () => {
    const { result } = renderHook(() => usePaymentMethods(), {
      wrapper: ({ children }) => (
        <BillingProvider initialData={{ paymentMethods: [card("1", true)] }}>
          {children}
        </BillingProvider>
      ),
    });
    expect(result.current.data).toHaveLength(1);
    await expect(result.current.remove("1")).rejects.toThrow(
      BILLING_ACTION_UNAVAILABLE_MESSAGE("removePaymentMethod"),
    );
  });

  it_("BillingDataProvider routes writes to the actions given", async () => {
    const setDefaultPaymentMethod = vi.fn(async () => {});
    const { result } = renderHook(() => usePaymentMethods(), {
      wrapper: ({ children }) => (
        <BillingDataProvider
          data={{ paymentMethods: [card("1", true), card("2")] }}
          actions={{ setDefaultPaymentMethod }}
        >
          {children}
        </BillingDataProvider>
      ),
    });
    expect(result.current.data).toHaveLength(2);
    await act(() => result.current.setDefault("pm_2"));
    expect(setDefaultPaymentMethod).toHaveBeenCalledWith("pm_2");
    expect(result.current.mutationError).toBeUndefined();

    let rejected: unknown;
    await act(async () => {
      await result.current.remove("2").catch((cause: unknown) => {
        rejected = cause;
      });
    });
    expect(rejected).toEqual(
      new Error(BILLING_ACTION_UNAVAILABLE_MESSAGE("removePaymentMethod")),
    );
    expect(result.current.mutationError).toEqual(rejected);
  });
});

describe("useSetupIntent", () => {
  it_("reports the missing-source error outside any provider", async () => {
    const { result } = renderHook(() => useSetupIntent());
    await expect(result.current.create()).rejects.toThrow(
      MISSING_BILLING_SOURCE_MESSAGE,
    );
  });

  it_("mints a new intent from the client on every call", async () => {
    const client = fakeClient({
      createSetupIntent: vi
        .fn<() => Promise<SetupIntent>>()
        .mockResolvedValueOnce(intent("seti_1"))
        .mockResolvedValueOnce(intent("seti_2")),
    });
    const { result } = renderHook(() => useSetupIntent(), {
      wrapper: ({ children }) => (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      ),
    });
    await expect(result.current.create()).resolves.toMatchObject({
      setupIntentClientSecret: "seti_1",
    });
    await expect(result.current.create()).resolves.toMatchObject({
      setupIntentClientSecret: "seti_2",
    });
    expect(client.createSetupIntent).toHaveBeenCalledTimes(2);
    expect(client.fetchPaymentMethods).not.toHaveBeenCalled();
  });

  it_("rejects with the client's failure", async () => {
    const client = fakeClient({
      createSetupIntent: vi.fn(async () => {
        throw new Error("no customer");
      }),
    });
    const { result } = renderHook(() => useSetupIntent(), {
      wrapper: ({ children }) => (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      ),
    });
    await expect(result.current.create()).rejects.toThrow("no customer");
  });

  it_("BillingDataProvider serves the intent given, or rejects", async () => {
    const createSetupIntent = vi.fn(async () => intent("seti_fixture"));
    const withAction = renderHook(() => useSetupIntent(), {
      wrapper: ({ children }) => (
        <BillingDataProvider data={{}} actions={{ createSetupIntent }}>
          {children}
        </BillingDataProvider>
      ),
    });
    await expect(withAction.result.current.create()).resolves.toMatchObject({
      setupIntentClientSecret: "seti_fixture",
    });

    const without = renderHook(() => useSetupIntent(), {
      wrapper: ({ children }) => (
        <BillingDataProvider data={{}}>{children}</BillingDataProvider>
      ),
    });
    await expect(without.result.current.create()).rejects.toThrow(
      BILLING_ACTION_UNAVAILABLE_MESSAGE("createSetupIntent"),
    );
  });
});

describe("useInvoices fetchLink", () => {
  it_("asks the client for the invoice's current URL", async () => {
    const client = fakeClient({
      fetchInvoiceLink: vi.fn(async (id: string) => `https://pay/${id}`),
    });
    const { result } = renderHook(() => useInvoices(), {
      wrapper: ({ children }) => (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      ),
    });
    await expect(result.current.fetchLink("bilin_1")).resolves.toBe(
      "https://pay/bilin_1",
    );
    expect(client.fetchInvoiceLink).toHaveBeenCalledWith("bilin_1");
  });

  it_("rejects when the client cannot read links", async () => {
    // A host's client written before the route: the element falls back to
    // the URL the invoice was listed with.
    const { result } = renderHook(() => useInvoices(), {
      wrapper: ({ children }) => (
        <BillingProvider billingClient={fakeClient()}>
          {children}
        </BillingProvider>
      ),
    });
    await expect(result.current.fetchLink("bilin_1")).rejects.toThrow(
      "cannot read invoice links",
    );
  });

  it_("BillingDataProvider serves the link given, or rejects", async () => {
    const fetchInvoiceLink = vi.fn(async () => "https://pay/fixture");
    const withAction = renderHook(() => useInvoices(), {
      wrapper: ({ children }) => (
        <BillingDataProvider data={{}} actions={{ fetchInvoiceLink }}>
          {children}
        </BillingDataProvider>
      ),
    });
    await expect(withAction.result.current.fetchLink("bilin_1")).resolves.toBe(
      "https://pay/fixture",
    );

    const without = renderHook(() => useInvoices(), {
      wrapper: ({ children }) => (
        <BillingDataProvider data={{}}>{children}</BillingDataProvider>
      ),
    });
    await expect(without.result.current.fetchLink("bilin_1")).rejects.toThrow(
      BILLING_ACTION_UNAVAILABLE_MESSAGE("fetchInvoiceLink"),
    );
  });
});

describe("BillingStore", () => {
  it("invalidateAll refetches a loaded null, not an unloaded resource", async () => {
    // A company with no next bill today may have one after a checkout; the
    // null it holds is loaded data, and reloads with everything else.
    const client = fakeClient();
    const store = new BillingStore(client);
    store.connect();
    store.invalidateAll();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(client.fetchUpcomingInvoice).not.toHaveBeenCalled();
    await store.upcomingInvoice.get({}).load();
    expect(store.upcomingInvoice.get({}).snapshot.data).toBeNull();
    store.invalidateAll();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(client.fetchUpcomingInvoice).toHaveBeenCalledTimes(2);
  });

  it("invalidateAll refetches only loaded resources", async () => {
    const client = fakeClient();
    const store = new BillingStore(client);
    store.connect();
    store.invalidateAll();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(client.fetchInvoices).not.toHaveBeenCalled();
    await store.invoices.get({}).load();
    store.invalidateAll();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(client.fetchInvoices).toHaveBeenCalledTimes(2);
  });
});

describe("useFeatureUsage", () => {
  const wrap = (client: BillingProviderClient, initialData?: BillingData) => {
    function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <BillingProvider billingClient={client} initialData={initialData}>
          {children}
        </BillingProvider>
      );
    }
    return Wrapper;
  };

  it_("reports the missing-source error outside any provider", () => {
    const { result } = renderHook(() => useFeatureUsage());
    expect(result.current.error?.message).toBe(MISSING_BILLING_SOURCE_MESSAGE);
  });

  it_("loads the list once for every reader", async () => {
    const client = fakeClient({
      fetchFeatureUsage: vi.fn(async () => [feature("a"), feature("b")]),
    });
    const { result } = renderHook(
      () => [useFeatureUsage(), useFeatureUsage()] as const,
      { wrapper: wrap(client) },
    );
    expect(result.current[0].isPending).toBe(true);
    await flush();
    expect(result.current[0].data?.map((f) => f.featureId)).toEqual(["a", "b"]);
    expect(result.current[1].data).toBe(result.current[0].data);
    expect(client.fetchFeatureUsage).toHaveBeenCalledTimes(1);
  });

  it_("reads an empty list as loaded, not as pending", async () => {
    const { result } = renderHook(() => useFeatureUsage(), {
      wrapper: wrap(fakeClient()),
    });
    await flush();
    expect(result.current).toMatchObject({ data: [], isPending: false });
  });

  it_("serves a prefetched list without a request", async () => {
    const client = fakeClient({
      fetchFeatureUsage: vi.fn(async () => [feature("fetched")]),
    });
    const { result } = renderHook(() => useFeatureUsage(), {
      wrapper: wrap(client, { featureUsage: [feature("seeded")] }),
    });
    expect(result.current.data?.[0].featureId).toBe("seeded");
    await flush();
    expect(client.fetchFeatureUsage).not.toHaveBeenCalled();
  });

  it_("serves fixture data", () => {
    const { result } = renderHook(() => useFeatureUsage(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <BillingDataProvider data={{ featureUsage: [feature("f")] }}>
          {children}
        </BillingDataProvider>
      ),
    });
    expect(result.current.data?.[0].featureId).toBe("f");
  });
});

describe("useFeatureUserUsage", () => {
  const wrap = (client: BillingProviderClient) => {
    function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      );
    }
    return Wrapper;
  };

  it_("reports the missing-source error outside any provider", () => {
    const { result } = renderHook(() => useFeatureUserUsage("a"));
    expect(result.current.error?.message).toBe(MISSING_BILLING_SOURCE_MESSAGE);
  });

  it_(
    "reads each feature's breakdown once, the heaviest 20 users",
    async () => {
      const client = fakeClient();
      const { result } = renderHook(
        () =>
          [
            useFeatureUserUsage("a"),
            useFeatureUserUsage("a"),
            useFeatureUserUsage("b"),
          ] as const,
        { wrapper: wrap(client) },
      );
      expect(result.current[0].isPending).toBe(true);
      await flush();
      expect(result.current[0].data?.users[0].userId).toBe("user_a");
      expect(result.current[1].data).toBe(result.current[0].data);
      expect(result.current[2].data?.users[0].userId).toBe("user_b");
      expect(client.fetchFeatureUserUsage).toHaveBeenCalledTimes(2);
      expect(client.fetchFeatureUserUsage).toHaveBeenCalledWith({
        featureId: "a",
        limit: 20,
      });
    },
  );

  it_("drops a breakdown when the session changes", async () => {
    const client = fakeClient();
    renderHook(() => useFeatureUserUsage("a"), { wrapper: wrap(client) });
    await flush();
    expect(client.fetchFeatureUserUsage).toHaveBeenCalledTimes(1);

    act(() => {
      client.listeners.forEach((listener) => listener({ type: "changed" }));
    });
    await flush();
    expect(client.fetchFeatureUserUsage).toHaveBeenCalledTimes(2);
  });

  it_("serves fixture breakdowns by feature, pending for the rest", () => {
    const { result } = renderHook(
      () => [useFeatureUserUsage("a"), useFeatureUserUsage("b")] as const,
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <BillingDataProvider
            data={{}}
            featureUserUsage={{ a: userUsage("a") }}
          >
            {children}
          </BillingDataProvider>
        ),
      },
    );
    expect(result.current[0].data?.total).toBe(5);
    expect(result.current[1]).toMatchObject({
      data: undefined,
      isPending: true,
    });
  });

  it_("stays pending over a prefetch with no client", () => {
    const { result } = renderHook(() => useFeatureUserUsage("a"), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <BillingProvider initialData={{ featureUsage: [] }}>
          {children}
        </BillingProvider>
      ),
    });
    expect(result.current).toMatchObject({ data: undefined, isPending: true });
  });
});

describe("useCreditBalances", () => {
  const wrap = (client: BillingProviderClient, initialData?: BillingData) => {
    function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <BillingProvider billingClient={client} initialData={initialData}>
          {children}
        </BillingProvider>
      );
    }
    return Wrapper;
  };

  it_("loads the balances once for every reader", async () => {
    const client = fakeClient({
      fetchCreditBalances: vi.fn(async () => [balance("a")]),
    });
    const { result } = renderHook(
      () => [useCreditBalances(), useCreditBalances()] as const,
      { wrapper: wrap(client) },
    );
    await flush();
    expect(result.current[0].data?.[0].creditId).toBe("a");
    expect(result.current[1].data).toBe(result.current[0].data);
    expect(client.fetchCreditBalances).toHaveBeenCalledTimes(1);
  });

  it_(
    "serves a prefetched list, an empty one included, without a request",
    async () => {
      const client = fakeClient({
        fetchCreditBalances: vi.fn(async () => [balance("fetched")]),
      });
      const { result } = renderHook(() => useCreditBalances(), {
        wrapper: wrap(client, { creditBalances: [] }),
      });
      expect(result.current).toMatchObject({ data: [], isPending: false });
      await flush();
      expect(client.fetchCreditBalances).not.toHaveBeenCalled();
    },
  );
});

describe("useOverageLimit", () => {
  const wrap = (client: BillingProviderClient) => {
    function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      );
    }
    return Wrapper;
  };

  const serving = (...balances: CreditBalanceEntry[]) =>
    fakeClient({ fetchCreditBalances: vi.fn(async () => balances) });

  it("pickOverageCredit takes the only billed credit, or the named one", () => {
    const plain = balance("plain");
    const ai = billedBalance("ai");
    const images = billedBalance("images");

    expect(pickOverageCredit([plain, ai])).toMatchObject({
      status: "found",
      balance: { creditId: "ai" },
      overdraft: { creditId: "ai" },
    });
    expect(pickOverageCredit([ai, images])).toEqual({ status: "ambiguous" });
    expect(pickOverageCredit([ai, images], "images")).toMatchObject({
      status: "found",
      balance: { creditId: "images" },
    });
    expect(pickOverageCredit([plain, ai], "plain")).toEqual({ status: "none" });
    expect(pickOverageCredit([plain])).toEqual({ status: "none" });
    expect(pickOverageCredit([ai], "missing")).toEqual({ status: "none" });
    expect(
      pickOverageCredit([{ ...plain, overdraft: null }, ai]),
    ).toMatchObject({ status: "found", balance: { creditId: "ai" } });
  });

  it_("is pending, then the picked credit's overdraft", async () => {
    const { result } = renderHook(() => useOverageLimit(), {
      wrapper: wrap(serving(balance("plain"), billedBalance("ai"))),
    });
    expect(result.current).toMatchObject({ data: undefined, isPending: true });
    await flush();
    expect(result.current).toMatchObject({
      ambiguous: false,
      data: {
        balance: { creditId: "ai" },
        overdraft: { overdraftLimit: 5000 },
      },
      isPending: false,
    });
  });

  it_("is null and ambiguous for several billed credits", async () => {
    const { result } = renderHook(() => useOverageLimit(), {
      wrapper: wrap(serving(billedBalance("ai"), billedBalance("images"))),
    });
    await flush();
    expect(result.current).toMatchObject({ ambiguous: true, data: null });
  });

  it_(
    "saves the picked credit's limit, then reloads the balances",
    async () => {
      const client = fakeClient({
        fetchCreditBalances: vi
          .fn<() => Promise<CreditBalanceEntry[]>>()
          .mockResolvedValueOnce([billedBalance("ai")])
          .mockResolvedValueOnce([
            billedBalance("ai", {
              companyLimit: 2000,
              limitSource: "company",
              overdraftLimit: 2000,
            }),
          ]),
        updateCreditOverdraft: vi.fn(async () => {}),
      });
      const { result } = renderHook(() => useOverageLimit({ creditId: "ai" }), {
        wrapper: wrap(client),
      });
      await flush();
      await act(async () => {
        await result.current.save({ overdraftLimit: 2000 });
      });
      expect(client.updateCreditOverdraft).toHaveBeenCalledWith("ai", {
        overdraftLimit: 2000,
      });
      expect(client.fetchCreditBalances).toHaveBeenCalledTimes(2);
      expect(result.current.data?.overdraft).toMatchObject({
        limitSource: "company",
        overdraftLimit: 2000,
      });
      expect(result.current.isMutating).toBe(false);
    },
  );

  it_("turns billing in arrears off, then reloads the balances", async () => {
    const client = fakeClient({
      fetchCreditBalances: vi
        .fn<() => Promise<CreditBalanceEntry[]>>()
        .mockResolvedValueOnce([
          billedBalance("ai", { canDisablePostpaid: true }),
        ])
        .mockResolvedValueOnce([
          billedBalance("ai", {
            canDisablePostpaid: true,
            overdraftLimit: 0,
            postpaidEnabled: false,
          }),
        ]),
      updateCreditOverdraft: vi.fn(async () => {}),
    });
    const { result } = renderHook(() => useOverageLimit(), {
      wrapper: wrap(client),
    });
    await flush();
    await act(async () => {
      await result.current.save({ postpaidEnabled: false });
    });
    expect(client.updateCreditOverdraft).toHaveBeenCalledWith("ai", {
      postpaidEnabled: false,
    });
    expect(result.current.data?.overdraft).toMatchObject({
      overdraftLimit: 0,
      overdraftLimitWhenOn: 5000,
      postpaidEnabled: false,
    });
  });

  it_("cannot change the limit outside a provider", () => {
    const { result } = renderHook(() => useOverageLimit());
    expect(result.current.canWrite).toBe(false);
  });

  it_("can change the limit when the client has both writes", async () => {
    const client = fakeClient({
      fetchCreditBalances: vi.fn(async () => [billedBalance("ai")]),
      resetCreditOverdraft: vi.fn(async () => {}),
      updateCreditOverdraft: vi.fn(async () => {}),
    });
    const { result } = renderHook(() => useOverageLimit(), {
      wrapper: wrap(client),
    });
    await flush();
    expect(result.current.canWrite).toBe(true);
  });

  it_("resets the picked credit's limit", async () => {
    const client = fakeClient({
      fetchCreditBalances: vi.fn(async () => [billedBalance("ai")]),
      resetCreditOverdraft: vi.fn(async () => {}),
    });
    const { result } = renderHook(() => useOverageLimit(), {
      wrapper: wrap(client),
    });
    await flush();
    await act(async () => {
      await result.current.reset();
    });
    expect(client.resetCreditOverdraft).toHaveBeenCalledWith("ai");
    expect(client.fetchCreditBalances).toHaveBeenCalledTimes(2);
  });

  it_("records a failed write and rejects with it", async () => {
    const client = fakeClient({
      fetchCreditBalances: vi.fn(async () => [billedBalance("ai")]),
      updateCreditOverdraft: vi.fn(async () => {
        throw new Error("limit is above the plan's maximum");
      }),
    });
    const { result } = renderHook(() => useOverageLimit(), {
      wrapper: wrap(client),
    });
    await flush();
    await act(async () => {
      await expect(
        result.current.save({ overdraftLimit: 50000 }),
      ).rejects.toThrow("limit is above the plan's maximum");
    });
    expect(result.current).toMatchObject({
      isMutating: false,
      mutationError: { message: "limit is above the plan's maximum" },
    });
    expect(result.current.error).toBeUndefined();
  });

  it_("rejects a write with no credit picked", async () => {
    const client = fakeClient({
      fetchCreditBalances: vi.fn(async () => [balance("plain")]),
      updateCreditOverdraft: vi.fn(async () => {}),
    });
    const { result } = renderHook(() => useOverageLimit(), {
      wrapper: wrap(client),
    });
    await flush();
    await act(async () => {
      await expect(
        result.current.save({ overdraftLimit: 100 }),
      ).rejects.toThrow("No credit with an overage limit");
    });
    expect(client.updateCreditOverdraft).not.toHaveBeenCalled();
  });

  it_("rejects when the host's client cannot write limits", async () => {
    const { result } = renderHook(() => useOverageLimit(), {
      wrapper: wrap(serving(billedBalance("ai"))),
    });
    await flush();
    expect(result.current.canWrite).toBe(false);
    await act(async () => {
      await expect(result.current.reset()).rejects.toThrow(
        "cannot change overage limits",
      );
    });
  });

  it_("BillingDataProvider runs the action given, or rejects", async () => {
    const updateCreditOverdraft = vi.fn(async () => {});
    const data: BillingData = { creditBalances: [billedBalance("ai")] };
    const withAction = renderHook(() => useOverageLimit(), {
      wrapper: ({ children }) => (
        <BillingDataProvider data={data} actions={{ updateCreditOverdraft }}>
          {children}
        </BillingDataProvider>
      ),
    });
    await act(async () => {
      await withAction.result.current.save({ overdraftLimit: 3000 });
    });
    expect(updateCreditOverdraft).toHaveBeenCalledWith("ai", {
      overdraftLimit: 3000,
    });

    const without = renderHook(() => useOverageLimit(), {
      wrapper: ({ children }) => (
        <BillingDataProvider data={data}>{children}</BillingDataProvider>
      ),
    });
    await act(async () => {
      await expect(without.result.current.reset()).rejects.toThrow(
        BILLING_ACTION_UNAVAILABLE_MESSAGE("resetCreditOverdraft"),
      );
    });
  });
});

describe("useCreditUserUsage", () => {
  it_("reads each credit's breakdown once, the heaviest 20 users", async () => {
    const client = fakeClient();
    const { result } = renderHook(
      () => [useCreditUserUsage("a"), useCreditUserUsage("a")] as const,
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <BillingProvider billingClient={client}>{children}</BillingProvider>
        ),
      },
    );
    await flush();
    expect(result.current[0].data?.users[0].userId).toBe("user_a");
    expect(result.current[1].data).toBe(result.current[0].data);
    expect(client.fetchCreditUserUsage).toHaveBeenCalledTimes(1);
    expect(client.fetchCreditUserUsage).toHaveBeenCalledWith({
      creditId: "a",
      limit: 20,
    });

    act(() => {
      client.listeners.forEach((listener) => listener({ type: "changed" }));
    });
    await flush();
    expect(client.fetchCreditUserUsage).toHaveBeenCalledTimes(2);
  });

  it_("serves fixture breakdowns by credit, pending for the rest", () => {
    const { result } = renderHook(
      () => [useCreditUserUsage("a"), useCreditUserUsage("b")] as const,
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <BillingDataProvider
            creditUserUsage={{ a: creditUsage("a") }}
            data={{}}
          >
            {children}
          </BillingDataProvider>
        ),
      },
    );
    expect(result.current[0].data?.total).toBe(3);
    expect(result.current[1]).toMatchObject({
      data: undefined,
      isPending: true,
    });
  });
});

describe("useCreditUsageHistory and useFeatureUsageHistory, cached", () => {
  const wrap = (client: BillingProviderClient) =>
    function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      );
    };

  it_(
    "reads a credit's history once per period, billing by default",
    async () => {
      const client = fakeClient();
      const { result } = renderHook(
        () =>
          [
            useCreditUsageHistory("a"),
            useCreditUsageHistory("a", { period: "billing" }),
            useCreditUsageHistory("a", { period: "7d" }),
          ] as const,
        { wrapper: wrap(client) },
      );
      await flush();
      expect(result.current[0].data?.creditId).toBe("a");
      expect(result.current[1].data).toBe(result.current[0].data);
      expect(result.current[2].data).not.toBe(result.current[0].data);
      expect(client.fetchCreditUsageHistory).toHaveBeenCalledTimes(2);
      expect(client.fetchCreditUsageHistory).toHaveBeenCalledWith({
        creditId: "a",
        period: "billing",
      });
      expect(client.fetchCreditUsageHistory).toHaveBeenCalledWith({
        creditId: "a",
        period: "7d",
      });
      expect(client.fetchFeatureUsageHistory).not.toHaveBeenCalled();
    },
  );

  it_(
    "reads a feature's history apart from a credit of the same id",
    async () => {
      const client = fakeClient();
      const { result } = renderHook(
        () =>
          [
            useFeatureUsageHistory("a", { period: "30d" }),
            useCreditUsageHistory("a"),
          ] as const,
        { wrapper: wrap(client) },
      );
      await flush();
      expect(result.current[0].data?.limit).toBe(100);
      expect(result.current[1].data?.openingBalance).toBe(10);
      expect(client.fetchFeatureUsageHistory).toHaveBeenCalledWith({
        featureId: "a",
        period: "30d",
      });

      act(() => {
        client.listeners.forEach((listener) => listener({ type: "changed" }));
      });
      await flush();
      expect(client.fetchFeatureUsageHistory).toHaveBeenCalledTimes(2);
      expect(client.fetchCreditUsageHistory).toHaveBeenCalledTimes(2);
    },
  );

  it_("serves fixture histories by id, pending for the rest", () => {
    const { result } = renderHook(
      () =>
        [
          useCreditUsageHistory("a", { period: "7d" }),
          useFeatureUsageHistory("f"),
          useCreditUsageHistory("b"),
        ] as const,
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <BillingDataProvider
            creditUsageHistory={{ a: creditHistory("a") }}
            data={{}}
            featureUsageHistory={{ f: featureHistory("f") }}
          >
            {children}
          </BillingDataProvider>
        ),
      },
    );
    expect(result.current[0].data?.creditId).toBe("a");
    expect(result.current[1].data?.featureId).toBe("f");
    expect(result.current[2]).toMatchObject({
      data: undefined,
      isPending: true,
    });
  });

  it_("serves a fixture per period, pending for a period left out", () => {
    const week = creditHistory("a");
    const month = creditHistory("a");
    const { result } = renderHook(
      () =>
        [
          useCreditUsageHistory("a", { period: "7d" }),
          useCreditUsageHistory("a", { period: "30d" }),
          useCreditUsageHistory("a"),
        ] as const,
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <BillingDataProvider
            creditUsageHistory={{ a: { "30d": month, "7d": week } }}
            data={{}}
          >
            {children}
          </BillingDataProvider>
        ),
      },
    );
    expect(result.current[0].data).toBe(week);
    expect(result.current[1].data).toBe(month);
    expect(result.current[2]).toMatchObject({
      data: undefined,
      isPending: true,
    });
  });
});

describe("useCreditUsageHistory and useFeatureUsageHistory", () => {
  const wrap = (client: BillingProviderClient) =>
    function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      );
    };

  it_("read a credit's history by id and period", async () => {
    const client = fakeClient();
    const { result } = renderHook(
      () => useCreditUsageHistory("a", { period: "7d" }),
      { wrapper: wrap(client) },
    );
    await flush();
    expect(result.current.data?.creditId).toBe("a");
    expect(client.fetchCreditUsageHistory).toHaveBeenCalledTimes(1);
    expect(client.fetchCreditUsageHistory).toHaveBeenCalledWith({
      creditId: "a",
      period: "7d",
    });
    expect(client.fetchFeatureUsageHistory).not.toHaveBeenCalled();
  });

  it_("read a feature's history by id, billing by default", async () => {
    const client = fakeClient();
    const { result } = renderHook(() => useFeatureUsageHistory("a"), {
      wrapper: wrap(client),
    });
    await flush();
    expect(result.current.data?.limit).toBe(100);
    expect(client.fetchFeatureUsageHistory).toHaveBeenCalledTimes(1);
    expect(client.fetchFeatureUsageHistory).toHaveBeenCalledWith({
      featureId: "a",
      period: "billing",
    });
    expect(client.fetchCreditUsageHistory).not.toHaveBeenCalled();
  });

  it_("keep each period apart", async () => {
    const client = fakeClient();
    const { result } = renderHook(
      () =>
        [
          useCreditUsageHistory("a", { period: "7d" }),
          useCreditUsageHistory("a", { period: "30d" }),
          useFeatureUsageHistory("a", { period: "7d" }),
          useFeatureUsageHistory("a", { period: "30d" }),
        ] as const,
      { wrapper: wrap(client) },
    );
    await flush();
    expect(result.current[1].data).not.toBe(result.current[0].data);
    expect(result.current[3].data).not.toBe(result.current[2].data);
    expect(client.fetchCreditUsageHistory).toHaveBeenCalledTimes(2);
    expect(client.fetchFeatureUsageHistory).toHaveBeenCalledTimes(2);
  });
});

describe("useCompany", () => {
  const wrap = (client: BillingProviderClient, initialData?: BillingData) => {
    function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <BillingProvider billingClient={client} initialData={initialData}>
          {children}
        </BillingProvider>
      );
    }
    return Wrapper;
  };

  it_("loads the company once for every reader", async () => {
    const client = fakeClient();
    const { result } = renderHook(() => [useCompany(), useCompany()] as const, {
      wrapper: wrap(client),
    });
    await flush();
    expect(result.current[0].data?.name).toBe("Acme");
    expect(result.current[1].data).toBe(result.current[0].data);
    expect(client.fetchCompany).toHaveBeenCalledTimes(1);
  });

  it_("serves a prefetched company without a request", async () => {
    const client = fakeClient();
    const { result } = renderHook(() => useCompany(), {
      wrapper: wrap(client, { company: company("Prefetched") }),
    });
    expect(result.current).toMatchObject({
      data: { name: "Prefetched" },
      isPending: false,
    });
    await flush();
    expect(client.fetchCompany).not.toHaveBeenCalled();
  });
});

describe("useUnsubscribe", () => {
  it_("rejects outside any provider", async () => {
    const { result } = renderHook(() => useUnsubscribe());
    await expect(result.current.unsubscribe()).rejects.toThrow(
      MISSING_BILLING_SOURCE_MESSAGE,
    );
  });

  it_("cancels, then reloads the company it changed", async () => {
    const client = fakeClient({
      fetchCompany: vi
        .fn<() => Promise<Company>>()
        .mockResolvedValueOnce(company("Before"))
        .mockResolvedValueOnce(company("After")),
    });
    const { result } = renderHook(
      () => ({ company: useCompany(), handle: useUnsubscribe() }),
      {
        wrapper: ({ children }) => (
          <BillingProvider billingClient={client}>{children}</BillingProvider>
        ),
      },
    );
    await flush();
    expect(result.current.company.data?.name).toBe("Before");
    await act(async () => {
      await result.current.handle.unsubscribe();
    });
    expect(client.cancelSubscription).toHaveBeenCalledOnce();
    expect(result.current.company.data?.name).toBe("After");
    // Nothing read the credits, so nothing reloads them.
    expect(client.fetchCreditBalances).not.toHaveBeenCalled();
  });

  it_(
    "reloads a loaded usage history, whose renewal date it changes",
    async () => {
      const client = fakeClient();
      const { result } = renderHook(
        () => ({
          handle: useUnsubscribe(),
          history: useCreditUsageHistory("a"),
        }),
        {
          wrapper: ({ children }) => (
            <BillingProvider billingClient={client}>{children}</BillingProvider>
          ),
        },
      );
      await flush();
      expect(client.fetchCreditUsageHistory).toHaveBeenCalledTimes(1);
      await act(async () => {
        await result.current.handle.unsubscribe();
      });
      expect(client.fetchCreditUsageHistory).toHaveBeenCalledTimes(2);
    },
  );

  it_("records the failure and rejects with it", async () => {
    const client = fakeClient({
      cancelSubscription: vi.fn(async () => {
        throw new Error("company has no active subscriptions");
      }),
    });
    const { result } = renderHook(() => useUnsubscribe(), {
      wrapper: ({ children }) => (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      ),
    });
    await act(async () => {
      await expect(result.current.unsubscribe()).rejects.toThrow(
        "company has no active subscriptions",
      );
    });
    expect(result.current).toMatchObject({
      isMutating: false,
      mutationError: { message: "company has no active subscriptions" },
    });
  });
});

describe("useCatalog", () => {
  const wrap = (client: BillingProviderClient, initialData?: BillingData) => {
    function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <BillingProvider billingClient={client} initialData={initialData}>
          {children}
        </BillingProvider>
      );
    }
    return Wrapper;
  };

  it_("loads the environment's catalog once for every reader", async () => {
    const client = fakeClient();
    const { result } = renderHook(
      () => [useCatalog(), useCatalog({})] as const,
      {
        wrapper: wrap(client),
      },
    );
    expect(result.current[0].isPending).toBe(true);
    await flush();
    expect(result.current[0].data).toMatchObject({
      source: "company",
      catalog: { id: "cat_env" },
    });
    expect(result.current[1].data?.catalog).toBe(
      result.current[0].data?.catalog,
    );
    expect(client.fetchCatalog).toHaveBeenCalledTimes(1);
    expect(client.fetchCatalog).toHaveBeenCalledWith({});
  });

  it_(
    "keys each catalog by its id, and an explicit undefined as none",
    async () => {
      const client = fakeClient();
      const { result } = renderHook(
        () =>
          [
            useCatalog({ catalogId: "cat_2" }),
            useCatalog({ catalogId: undefined }),
          ] as const,
        { wrapper: wrap(client) },
      );
      await flush();
      expect(result.current[0].data?.catalog.id).toBe("cat_2");
      expect(result.current[1].data?.catalog.id).toBe("cat_env");
      expect(client.fetchCatalog).toHaveBeenCalledTimes(2);
    },
  );

  it_(
    "serves a prefetched catalog under the query it was fetched for",
    async () => {
      const client = fakeClient();
      const { result } = renderHook(() => useCatalog({ catalogId: "cat_2" }), {
        wrapper: wrap(client, {
          catalog: catalog("seeded"),
          params: { catalog: { catalogId: "cat_2" } },
        }),
      });
      expect(result.current.data?.catalog.id).toBe("seeded");
      await flush();
      expect(client.fetchCatalog).not.toHaveBeenCalled();
    },
  );

  it_("serves fixture data", () => {
    const { result } = renderHook(() => useCatalog(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <BillingDataProvider data={{ catalog: catalog("fixture") }}>
          {children}
        </BillingDataProvider>
      ),
    });
    expect(result.current.data?.catalog.id).toBe("fixture");
  });

  /** A client whose session the test moves, as `setSession` would. */
  const movable = (
    status: SessionStatus,
    overrides: Partial<BillingProviderClient> = {},
  ) => {
    const client = fakeClient({
      sessionStatus: status,
      hasPublishableKey: true,
      fetchPublicCatalog: vi.fn(async (query) =>
        publicCatalog(query?.catalogId ?? "pub_env"),
      ),
      ...overrides,
    });
    const move = (next: SessionStatus, type: SessionEvent["type"]) =>
      act(() => {
        (client as { sessionStatus: SessionStatus }).sessionStatus = next;
        for (const listener of client.listeners) {
          listener({ type });
        }
      });
    return { client, move };
  };

  it_(
    "reads the public catalog with the key when nobody is signed in",
    async () => {
      const { client } = movable("ended");
      const { result } = renderHook(() => useCatalog({ catalogId: "cat_2" }), {
        wrapper: wrap(client),
      });
      await flush();
      expect(result.current.data).toMatchObject({
        source: "public",
        catalog: { id: "cat_2" },
      });
      expect(client.fetchPublicCatalog).toHaveBeenCalledWith({
        catalogId: "cat_2",
      });
      expect(client.fetchCatalog).not.toHaveBeenCalled();
    },
  );

  it_(
    "reads the public catalog while the session is still pending",
    async () => {
      const { client } = movable("pending");
      const { result } = renderHook(() => useCatalog(), {
        wrapper: wrap(client),
      });
      await flush();
      expect(result.current.data?.source).toBe("public");
      expect(client.fetchCatalog).not.toHaveBeenCalled();
    },
  );

  it_(
    "moves to the company's view when a session starts, and back when it ends",
    async () => {
      const { client, move } = movable("ended");
      const { result } = renderHook(() => useCatalog(), {
        wrapper: wrap(client),
      });
      await flush();
      expect(result.current.data?.source).toBe("public");

      move("active", "started");
      await flush();
      expect(result.current.data).toMatchObject({
        source: "company",
        catalog: { id: "cat_env" },
      });
      expect(client.fetchCatalog).toHaveBeenCalledTimes(1);

      // The public catalog belongs to nobody, so it is still loaded.
      move("ended", "ended");
      expect(result.current.data).toMatchObject({
        source: "public",
        catalog: { id: "pub_env" },
      });
      await flush();
      expect(client.fetchPublicCatalog).toHaveBeenCalledTimes(1);
    },
  );

  it_("settles empty with neither a session nor a key", async () => {
    const client = fakeClient({ sessionStatus: "ended" });
    const { result } = renderHook(() => useCatalog(), {
      wrapper: wrap(client),
    });
    await flush();
    expect(result.current).toMatchObject({
      data: undefined,
      error: undefined,
      isPending: false,
    });
    expect(client.fetchCatalog).not.toHaveBeenCalled();
  });

  it_(
    "adopts a prefetched public catalog whoever the session turns out to be",
    async () => {
      const { client } = movable("ended");
      const { result } = renderHook(() => useCatalog({ catalogId: "cat_2" }), {
        wrapper: wrap(client, {
          publicCatalog: publicCatalog("seeded"),
          params: { publicCatalog: { catalogId: "cat_2" } },
          sessionKey: "someone else",
        }),
      });
      expect(result.current.data).toMatchObject({
        source: "public",
        catalog: { id: "seeded" },
      });
      await flush();
      expect(client.fetchPublicCatalog).not.toHaveBeenCalled();
    },
  );

  it_("serves a public fixture as the public catalog", () => {
    const { result } = renderHook(() => useCatalog(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <BillingDataProvider data={{ publicCatalog: publicCatalog("fixture") }}>
          {children}
        </BillingDataProvider>
      ),
    });
    expect(result.current.data).toMatchObject({
      source: "public",
      catalog: { id: "fixture" },
    });
  });
});

describe("useCheckout", () => {
  const wrap = (client: BillingProviderClient, strict = false) => {
    function Wrapper({ children }: { children: React.ReactNode }) {
      const tree = (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      );
      return strict ? <StrictMode>{tree}</StrictMode> : tree;
    }
    return Wrapper;
  };

  it_(
    "opens the checkout, re-prices it, and finalizes under the last session",
    async () => {
      const client = fakeClient();
      const { result } = renderHook(() => useCheckout(), {
        wrapper: wrap(client),
      });
      expect(result.current.checkout).toBeUndefined();

      await act(() => result.current.setSelections({ planId: "plan_1" }));
      expect(client.createCheckout).toHaveBeenCalledWith({ planId: "plan_1" });
      expect(result.current.checkout?.version).toBe(1);

      await act(() => result.current.setSelections({ planId: "plan_2" }));
      expect(client.updateCheckout).toHaveBeenCalledWith("chk_1", 1, {
        planId: "plan_2",
      });

      let charge: CheckoutResult | undefined;
      await act(async () => {
        charge = await result.current.finalize();
      });
      expect(client.finalizeCheckout).toHaveBeenCalledWith("chk_1", 2, {
        sessionId: "cs_2",
      });
      expect(charge).toBe(charged);
      expect(result.current.result).toBe(charged);
    },
  );

  it_("reloads what the purchase changed once it lands", async () => {
    const client = fakeClient();
    const { result } = renderHook(
      () => [useCheckout(), useCompany()] as const,
      {
        wrapper: wrap(client),
      },
    );
    await flush();
    expect(client.fetchCompany).toHaveBeenCalledTimes(1);
    await act(() => result.current[0].setSelections({ planId: "plan_1" }));
    await act(() => result.current[0].finalize());
    await flush();
    expect(
      (client.fetchCompany as ReturnType<typeof vi.fn>).mock.calls.length,
    ).toBeGreaterThan(1);
  });

  it_("keeps one checkout under StrictMode", async () => {
    const client = fakeClient();
    const { result } = renderHook(() => useCheckout(), {
      wrapper: wrap(client, true),
    });
    await act(() => result.current.setSelections({ planId: "plan_1" }));
    await act(() => result.current.setSelections({ planId: "plan_2" }));
    expect(client.createCheckout).toHaveBeenCalledTimes(1);
    expect(client.updateCheckout).toHaveBeenCalledTimes(1);
  });

  it_(
    "drops the checkout when the session changes to somebody else",
    async () => {
      const client = fakeClient();
      const { result } = renderHook(() => useCheckout(), {
        wrapper: wrap(client),
      });
      await act(() => result.current.setSelections({ planId: "plan_1" }));
      expect(result.current.checkout).toBeDefined();
      act(() => client.listeners.forEach((l) => l({ type: "changed" })));
      expect(result.current.checkout).toBeUndefined();
    },
  );

  it_("resumes a checkout by id", async () => {
    const client = fakeClient({
      getCheckout: vi.fn(async () => draftCheckout(7)),
    });
    const { result } = renderHook(() => useCheckout({ checkoutId: "chk_1" }), {
      wrapper: wrap(client),
    });
    await flush();
    expect(result.current.checkout?.version).toBe(7);
    await act(() => result.current.setSelections({ planId: "plan_1" }));
    expect(client.updateCheckout).toHaveBeenCalledWith("chk_1", 7, {
      planId: "plan_1",
    });
  });

  it_(
    "writes through a fixture's actions, and refuses on a source that only reads",
    async () => {
      const createCheckout = vi.fn(async () => ({
        checkout: draftCheckout(1),
      }));
      const { result } = renderHook(() => useCheckout(), {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <BillingDataProvider data={{}} actions={{ createCheckout }}>
            {children}
          </BillingDataProvider>
        ),
      });
      await act(() => result.current.setSelections({ planId: "plan_1" }));
      expect(createCheckout).toHaveBeenCalledTimes(1);

      const { result: readOnly } = renderHook(() => useCheckout(), {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <BillingDataProvider data={{}}>{children}</BillingDataProvider>
        ),
      });
      await act(async () => {
        await expect(
          readOnly.current.setSelections({ planId: "plan_1" }),
        ).rejects.toThrow(BILLING_ACTION_UNAVAILABLE_MESSAGE("createCheckout"));
      });
      expect(readOnly.current.error?.message).toBe(
        BILLING_ACTION_UNAVAILABLE_MESSAGE("createCheckout"),
      );
    },
  );
});

describe("useTaxIds", () => {
  const wrap = (client: BillingProviderClient) => {
    function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <BillingProvider billingClient={client}>{children}</BillingProvider>
      );
    }
    return Wrapper;
  };

  it_(
    "loads the tax IDs, and takes what a write answers without a second read",
    async () => {
      const client = fakeClient();
      const { result } = renderHook(() => useTaxIds(), {
        wrapper: wrap(client),
      });
      await flush();
      expect(result.current).toMatchObject({ data: [], isPending: false });

      await act(() =>
        result.current.update({ type: "eu_vat", value: "DE123456789" }),
      );
      expect(client.updateTaxId).toHaveBeenCalledWith({
        type: "eu_vat",
        value: "DE123456789",
      });
      expect(result.current.data?.[0]).toMatchObject({ value: "DE123456789" });
      expect(client.fetchTaxIds).toHaveBeenCalledTimes(1);
      expect(result.current.isMutating).toBe(false);
    },
  );

  it_("records a refused write on mutationError, not on the list", async () => {
    const client = fakeClient({
      updateTaxId: vi.fn(async () => {
        throw new Error("That tax ID is not valid.");
      }),
    });
    const { result } = renderHook(() => useTaxIds(), { wrapper: wrap(client) });
    await flush();
    await act(async () => {
      await expect(
        result.current.update({ type: "eu_vat", value: "x" }),
      ).rejects.toThrow("That tax ID is not valid.");
    });
    expect(result.current.mutationError?.message).toBe(
      "That tax ID is not valid.",
    );
    expect(result.current.error).toBeUndefined();
  });
});

const ledgerEntry = (id: string): CreditLedgerEntry =>
  ({ id, amount: -1, kind: "drawdown" }) as unknown as CreditLedgerEntry;

/** A fake ledger over `ids` whose cursor is the next index, as a string. */
const serveLedger =
  (ids: string[]) =>
  async ({ cursor, limit }: { cursor?: string; limit: number }) => {
    const start = cursor === undefined ? 0 : Number(cursor);
    const entries = ids.slice(start, start + limit).map(ledgerEntry);
    return start + limit < ids.length
      ? { entries, nextCursor: String(start + limit) }
      : { entries };
  };

describe("useCreditLedger", () => {
  const wrap = (client: BillingProviderClient, initialData?: BillingData) => {
    function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <BillingProvider billingClient={client} initialData={initialData}>
          {children}
        </BillingProvider>
      );
    }
    return Wrapper;
  };
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `e${i}`);

  it_("loads the first page and appends the next on loadMore", async () => {
    const fetchCreditLedger = vi.fn(serveLedger(ids(25)));
    const client = fakeClient({ fetchCreditLedger });
    const { result } = renderHook(() => useCreditLedger(), {
      wrapper: wrap(client),
    });
    await flush();
    expect(result.current.data?.entries).toHaveLength(20);
    expect(result.current.data?.nextCursor).toBe("20");
    expect(fetchCreditLedger).toHaveBeenLastCalledWith({ limit: 20 });

    act(() => void result.current.loadMore());
    await flush();
    expect(result.current.data?.entries).toHaveLength(25);
    expect(result.current.data?.nextCursor).toBeUndefined();
    expect(fetchCreditLedger).toHaveBeenLastCalledWith({
      cursor: "20",
      limit: 20,
    });

    await act(() => result.current.loadMore());
    expect(fetchCreditLedger).toHaveBeenCalledTimes(2);
  });

  it_("ends the list on an empty page whatever cursor it carries", async () => {
    const fetchCreditLedger = vi.fn(
      async ({ cursor }: { cursor?: string; limit: number }) =>
        cursor === undefined
          ? { entries: ids(20).map(ledgerEntry), nextCursor: "a" }
          : { entries: [], nextCursor: "b" },
    );
    const { result } = renderHook(() => useCreditLedger(), {
      wrapper: wrap(fakeClient({ fetchCreditLedger })),
    });
    await flush();
    act(() => void result.current.loadMore());
    await flush();
    expect(result.current.data?.nextCursor).toBeUndefined();
    expect(result.current.data?.entries).toHaveLength(20);
  });

  it_("adds no row twice when new activity lands between pages", async () => {
    let rows = ids(30);
    const fetchCreditLedger = vi.fn(
      async ({ cursor, limit }: { cursor?: string; limit: number }) => {
        const start = cursor === undefined ? 0 : rows.indexOf(cursor) + 1;
        const entries = rows.slice(start, start + limit).map(ledgerEntry);
        const last = entries[entries.length - 1]?.id;
        return start + limit < rows.length && last !== undefined
          ? { entries, nextCursor: last }
          : { entries };
      },
    );
    const { result } = renderHook(() => useCreditLedger(), {
      wrapper: wrap(fakeClient({ fetchCreditLedger })),
    });
    await flush();
    rows = ["new2", "new1", ...rows];
    act(() => void result.current.loadMore());
    await flush();
    const loaded = result.current.data?.entries.map((entry) => entry.id) ?? [];
    expect(loaded).toHaveLength(30);
    expect(new Set(loaded).size).toBe(30);
  });

  it_("keys a list by its credits and grants, in any spelling", async () => {
    const fetchCreditLedger = vi.fn(serveLedger(ids(2)));
    const client = fakeClient({ fetchCreditLedger });
    const { result } = renderHook(
      () =>
        [
          useCreditLedger({ credits: ["b", "a"], includeGrants: true }),
          useCreditLedger({ credits: ["a", "b", "a"] }),
          useCreditLedger({ includeGrants: false }),
        ] as const,
      { wrapper: wrap(client) },
    );
    await flush();
    expect(result.current[1].data).toBe(result.current[0].data);
    expect(fetchCreditLedger).toHaveBeenCalledTimes(2);
    expect(fetchCreditLedger).toHaveBeenCalledWith({
      credits: ["a", "b"],
      limit: 20,
    });
    expect(fetchCreditLedger).toHaveBeenCalledWith({
      includeGrants: false,
      limit: 20,
    });
  });

  it_(
    "serves a prefetched page under its query without a request",
    async () => {
      const fetchCreditLedger = vi.fn(serveLedger(ids(5)));
      const { result } = renderHook(
        () => useCreditLedger({ credits: ["bcr_ai"] }),
        {
          wrapper: wrap(fakeClient({ fetchCreditLedger }), {
            creditLedger: { entries: [ledgerEntry("seeded")] },
            params: { creditLedger: { credits: ["bcr_ai"] } },
          }),
        },
      );
      expect(result.current.data?.entries[0].id).toBe("seeded");
      await flush();
      expect(fetchCreditLedger).not.toHaveBeenCalled();
    },
  );

  it_("refetches the whole window it has loaded", async () => {
    const fetchCreditLedger = vi.fn(serveLedger(ids(45)));
    const { result } = renderHook(() => useCreditLedger(), {
      wrapper: wrap(fakeClient({ fetchCreditLedger })),
    });
    await flush();
    act(() => void result.current.loadMore());
    await flush();
    expect(result.current.data?.entries).toHaveLength(40);

    fetchCreditLedger.mockClear();
    act(() => void result.current.refetch());
    await flush();
    expect(fetchCreditLedger).toHaveBeenCalledWith({ limit: 40 });
    expect(result.current.data?.entries).toHaveLength(40);
    expect(result.current.data?.nextCursor).toBe("40");
  });

  it_("serves fixtures and reports loadMore to the host", async () => {
    const onLoadMoreCreditLedger = vi.fn();
    function Wrapper({ children }: { children: React.ReactNode }) {
      return (
        <BillingDataProvider
          data={{
            creditLedger: { entries: [ledgerEntry("f")], nextCursor: "next" },
          }}
          onLoadMoreCreditLedger={onLoadMoreCreditLedger}
        >
          {children}
        </BillingDataProvider>
      );
    }
    const { result } = renderHook(
      () => useCreditLedger({ includeGrants: false }),
      { wrapper: Wrapper },
    );
    expect(result.current.data?.entries[0].id).toBe("f");
    await act(() => result.current.loadMore());
    expect(onLoadMoreCreditLedger).toHaveBeenCalledWith({
      includeGrants: false,
    });
  });
});

describe("useCreditSpendPolicies", () => {
  const wrap = (client: BillingProviderClient, initialData?: BillingData) => {
    const Wrapper = ({ children }: { children: React.ReactNode }) => (
      <BillingProvider billingClient={client} initialData={initialData}>
        {children}
      </BillingProvider>
    );
    return Wrapper;
  };

  const policy = (id: string, creditId: string): SpendPolicy =>
    ({
      id,
      billingCreditId: creditId,
      scopeType: "company",
      windowAmount: 100,
      windowUnit: "day",
      consumed: 40,
    }) as unknown as SpendPolicy;

  it_(
    "keeps the filtered list across renders with a new filter array",
    async () => {
      const client = fakeClient({
        fetchSpendPolicies: vi.fn(async () => [
          policy("csp_1", "bcr_ai"),
          policy("csp_2", "bcr_export"),
        ]),
      });
      const { result, rerender } = renderHook(
        () => useCreditSpendPolicies({ credits: ["bcr_export", "bcr_ai"] }),
        { wrapper: wrap(client) },
      );
      await flush();
      const first = result.current.data;
      expect(first).toHaveLength(2);
      rerender();
      expect(result.current.data).toBe(first);
    },
  );

  it_("filters the one list by credit without another request", async () => {
    const client = fakeClient({
      fetchSpendPolicies: vi.fn(async () => [
        policy("csp_1", "bcr_ai"),
        policy("csp_2", "bcr_export"),
      ]),
    });
    const { result } = renderHook(
      () => ({
        all: useCreditSpendPolicies(),
        ai: useCreditSpendPolicies({ credits: ["bcr_ai"] }),
        none: useCreditSpendPolicies({ credits: [] }),
      }),
      { wrapper: wrap(client) },
    );
    await flush();
    expect(result.current.all.data?.map((p) => p.id)).toEqual([
      "csp_1",
      "csp_2",
    ]);
    expect(result.current.ai.data?.map((p) => p.id)).toEqual(["csp_1"]);
    expect(result.current.none.data).toHaveLength(2);
    expect(client.fetchSpendPolicies).toHaveBeenCalledTimes(1);
  });

  it_(
    "each write goes through the client, then reloads the list alone",
    async () => {
      let rows = [policy("csp_1", "bcr_ai")];
      const client = fakeClient({
        fetchSpendPolicies: vi.fn(async () => rows),
        createSpendPolicy: vi.fn(async () => {
          rows = [...rows, policy("csp_2", "bcr_ai")];
        }),
        updateSpendPolicy: vi.fn(async () => {
          rows = rows.map((p) =>
            p.id === "csp_2" ? ({ ...p, maxPerDraw: 8 } as SpendPolicy) : p,
          );
        }),
        deleteSpendPolicy: vi.fn(async (id: string) => {
          rows = rows.filter((p) => p.id !== id);
        }),
      });
      const { result } = renderHook(
        () => ({
          policies: useCreditSpendPolicies(),
          usage: useCreditUserUsage("bcr_ai"),
        }),
        { wrapper: wrap(client) },
      );
      await flush();
      expect(client.fetchCreditUserUsage).toHaveBeenCalledTimes(1);

      const usageFetches = () =>
        vi.mocked(client.fetchCreditUserUsage).mock.calls.length;
      const input = { creditId: "bcr_ai", userId: "user_1", maxPerDraw: 5 };
      await act(() => result.current.policies.create(input));
      expect(client.createSpendPolicy).toHaveBeenCalledWith(input);
      expect(result.current.policies.data).toHaveLength(2);

      await act(() =>
        result.current.policies.update("csp_2", { maxPerDraw: 8 }),
      );
      expect(client.updateSpendPolicy).toHaveBeenCalledWith("csp_2", {
        maxPerDraw: 8,
      });
      expect(
        result.current.policies.data?.find((p) => p.id === "csp_2")?.maxPerDraw,
      ).toBe(8);

      await act(() => result.current.policies.remove("csp_1"));
      expect(client.deleteSpendPolicy).toHaveBeenCalledWith("csp_1");
      expect(result.current.policies.data?.map((p) => p.id)).toEqual(["csp_2"]);

      await flush();
      expect(client.fetchSpendPolicies).toHaveBeenCalledTimes(4);
      expect(usageFetches()).toBe(1);
    },
  );

  it_(
    "a refused write lands on mutationError and leaves the list alone",
    async () => {
      const client = fakeClient({
        fetchSpendPolicies: vi.fn(async () => [policy("csp_1", "bcr_ai")]),
        createSpendPolicy: vi.fn(async () => {
          throw new Error("A cap over this window already exists.");
        }),
      });
      const { result } = renderHook(() => useCreditSpendPolicies(), {
        wrapper: wrap(client),
      });
      await flush();

      let rejected: unknown;
      await act(async () => {
        await result.current
          .create({ creditId: "bcr_ai", maxPerDraw: 5 })
          .catch((cause: unknown) => {
            rejected = cause;
          });
      });
      expect(rejected).toEqual(
        new Error("A cap over this window already exists."),
      );
      expect(result.current.mutationError?.message).toBe(
        "A cap over this window already exists.",
      );
      expect(result.current.error).toBeUndefined();
      expect(client.fetchSpendPolicies).toHaveBeenCalledTimes(1);
    },
  );

  it_(
    "a client without spend policies reports it on load and on write",
    async () => {
      const client = fakeClient();
      const { result } = renderHook(() => useCreditSpendPolicies(), {
        wrapper: wrap(client),
      });
      await flush();
      expect(result.current.error?.message).toBe(
        "The billing client cannot read spend policies.",
      );

      let rejected: unknown;
      await act(async () => {
        await result.current.remove("csp_1").catch((cause: unknown) => {
          rejected = cause;
        });
      });
      expect(rejected).toEqual(
        new Error("The billing client cannot remove spend policies."),
      );
    },
  );

  it_("serves a prefetched list without a request", async () => {
    const client = fakeClient({ fetchSpendPolicies: vi.fn(async () => []) });
    const { result } = renderHook(() => useCreditSpendPolicies(), {
      wrapper: wrap(client, { spendPolicies: [policy("csp_1", "bcr_ai")] }),
    });
    expect(result.current.data).toHaveLength(1);
    await flush();
    expect(client.fetchSpendPolicies).not.toHaveBeenCalled();
  });
});
