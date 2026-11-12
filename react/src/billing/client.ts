import {
  CREDIT_LEDGER_PAGE_SIZE,
  INVOICE_MAX_PAGE_SIZE,
  INVOICE_PAGE_SIZE,
  SINGLETON,
  sessionKey,
  type InvoicesResult,
  type SessionEvent,
  type SessionInput,
  type SessionStatus,
} from "@schematichq/schematic-js";

import type {
  BillingData,
  BillingProviderClient,
  BillingResourceName,
  BillingResourceParams,
  BillingResources,
  Catalog,
  CatalogQuery,
  Checkout,
  CheckoutResult,
  CheckoutSelections,
  CheckoutWrite,
  Company,
  CreditBalanceEntry,
  CreditLedgerEntry,
  CreditLedgerPage,
  CreditLedgerQuery,
  CreditOverdraftUpdate,
  CreditUsageHistory,
  CreditUserUsage,
  FeatureUsage,
  FeatureUsageHistory,
  FeatureUserUsage,
  Invoice,
  InvoicePage,
  InvoiceQuery,
  PaymentMethod,
  PublicCatalog,
  SetupIntent,
  SpendPolicy,
  SpendPolicyChanges,
  SpendPolicyInput,
  TaxId,
  TaxIdInput,
  UpcomingInvoice,
  UsageHistoryPeriod,
} from "./contract";
import {
  DEFAULT_CATALOG_QUERY,
  DEFAULT_CREDIT_LEDGER_QUERY,
  DEFAULT_INVOICE_QUERY,
  normalizeCatalogQuery,
  normalizeCreditLedgerQuery,
  normalizeInvoiceQuery,
} from "./contract";
import type { CatalogSource } from "./context";
import { KeyedResource, type Readiness } from "./store";

/**
 * What a session says about itself, from whichever side knows: the client
 * once a session is installed on it, or the provider's own statement before
 * that. Only the pair is compared, never the token.
 */
interface SessionClaim {
  status: SessionStatus;
  key: string | undefined;
}

function claimOf(client: BillingProviderClient): SessionClaim {
  return { status: client.sessionStatus, key: client.sessionKey };
}

function claimFrom(session: SessionInput): SessionClaim | undefined {
  if (session === undefined) {
    return undefined;
  }
  return session === null
    ? { status: "ended", key: undefined }
    : { status: "active", key: sessionKey(session) };
}

/**
 * Whether a prefetch belongs to the session in hand.
 *
 * A stamp that names another session is the case worth catching: rows
 * outlive the render that fetched them — a cached page, a tab that switched
 * company — and `fetchBillingData` stamps them so this can tell. An
 * unstamped prefetch is taken at face value, because a host handing one over
 * beside a session is saying it belongs to that session, and refusing it
 * would make `initialData` useless to anyone who fetched their own rows.
 *
 * A stamp that cannot be checked yet is neither: while the session is
 * pending, the rows are held rather than shown, and judged again when it
 * starts. Adopting them on trust would paint one company's invoices for
 * whoever the auth turns out to name.
 */
function judgeSeed(
  seedKey: string | undefined,
  claim: SessionClaim,
): "adopt" | "hold" | "drop" {
  if (claim.status === "ended") {
    return "drop";
  }
  if (seedKey === undefined) {
    return "adopt";
  }
  if (claim.status === "pending") {
    return "hold";
  }

  return seedKey === claim.key ? "adopt" : "drop";
}

const READINESS: Record<SessionStatus, Readiness> = {
  pending: "waiting",
  active: "ready",
  ended: "never",
};

const OVERDRAFT_WRITE_UNAVAILABLE =
  "The billing client cannot change overage limits.";

export type {
  AccessToken,
  AccessTokenProvider,
  Session,
  SessionEvent,
  SessionInput,
  SessionStatus,
} from "@schematichq/schematic-js";
/**
 * Rows requested per invoices page, re-exported from schematic-js: this
 * package already depends on that one at runtime, and a page size the two
 * could disagree on is a page size that eventually does.
 */
export { INVOICE_PAGE_SIZE };

/** Entries requested per credit ledger page, re-exported as `INVOICE_PAGE_SIZE` is. */
export { CREDIT_LEDGER_PAGE_SIZE };

/**
 * Users fetched for one feature's breakdown. The breakdown is read once, not
 * paged: it lists the heaviest users and says how many more there are.
 */
export const FEATURE_USER_USAGE_LIMIT = 20;

/** Which feature's usage by user. */
export interface FeatureUserUsageParams {
  featureId: string;
}

/** Which credit's consumption by user. */
export interface CreditUserUsageParams {
  creditId: string;
}

/** Which credit's history, over which window. */
export interface CreditUsageHistoryParams {
  creditId: string;
  period: UsageHistoryPeriod;
}

/** Which feature's history, over which window. */
export interface FeatureUsageHistoryParams {
  featureId: string;
  period: UsageHistoryPeriod;
}

export interface BillingStoreOptions {
  pageSize?: number;
  /**
   * What the provider is about to install on the client, where it already
   * knows: the constructor reads the client's session, and a provider that
   * installs from an effect has not written it yet. Stated, it judges the
   * prefetch so a page whose session was known at render paints its rows at
   * render. `undefined` states nothing, and the client's own session stands.
   */
  session?: SessionInput;
}

/** A prefetch not yet judged; a resource it did not carry is absent. */
interface HeldSeed {
  key: string | undefined;
  catalog?: { params: CatalogQuery; data: Catalog };
  invoices?: { params: InvoiceQuery; data: InvoicePage };
  /** `null` is a company with no next bill, and worth seeding. */
  upcomingInvoice?: UpcomingInvoice | null;
  paymentMethods?: PaymentMethod[];
  featureUsage?: FeatureUsage[];
  creditBalances?: CreditBalanceEntry[];
  creditLedger?: { params: CreditLedgerQuery; data: CreditLedgerPage };
  spendPolicies?: SpendPolicy[];
  company?: Company;
  taxIds?: TaxId[];
}

/**
 * The store for one session: a `KeyedResource` per billing resource, built
 * over a `BillingProviderClient`. The session is the client's credential — the store
 * never sees a company or user id — and a credential change drops every
 * resource. The catalog, invoices, the upcoming invoice, the payment methods,
 * feature usage, credits, the credit ledger, the company and tax IDs so far;
 * the rest join with
 * their elements.
 *
 * `publicCatalog` belongs to no session: it is read with the publishable
 * key, so a session starting, changing or ending leaves it as it is, and its
 * prefetch is adopted whoever turns out to be signed in.
 *
 * `featureUserUsage`, `creditUserUsage`, `creditUsageHistory` and
 * `featureUsageHistory` are keyed by feature or credit, so they are not
 * resource names: a prefetch or fixture holds one value per name. They
 * reset, clear, resume and invalidate with the rest.
 *
 * Nothing loads before `connect()`: a store that is not listening for the
 * session would fetch under whatever the client held when a subscriber
 * arrived, and serve it across a switch it never heard about. The provider
 * connects after it has installed the session, so the first request goes
 * out under the right one.
 */
export class BillingStore {
  readonly catalog: KeyedResource<Catalog, CatalogQuery>;
  readonly publicCatalog: KeyedResource<PublicCatalog, CatalogQuery>;
  readonly invoices: KeyedResource<InvoicePage, InvoiceQuery>;
  readonly upcomingInvoice: KeyedResource<
    UpcomingInvoice | null,
    Record<string, never>
  >;
  readonly paymentMethods: KeyedResource<
    PaymentMethod[],
    Record<string, never>
  >;
  readonly featureUsage: KeyedResource<FeatureUsage[], Record<string, never>>;
  readonly creditBalances: KeyedResource<
    CreditBalanceEntry[],
    Record<string, never>
  >;
  readonly creditLedger: KeyedResource<CreditLedgerPage, CreditLedgerQuery>;
  readonly spendPolicies: KeyedResource<SpendPolicy[], Record<string, never>>;
  readonly company: KeyedResource<Company, Record<string, never>>;
  readonly creditUserUsage: KeyedResource<
    CreditUserUsage,
    CreditUserUsageParams
  >;
  readonly taxIds: KeyedResource<TaxId[], Record<string, never>>;
  readonly featureUserUsage: KeyedResource<
    FeatureUserUsage,
    FeatureUserUsageParams
  >;
  readonly creditUsageHistory: KeyedResource<
    CreditUsageHistory,
    CreditUsageHistoryParams
  >;
  readonly featureUsageHistory: KeyedResource<
    FeatureUsageHistory,
    FeatureUsageHistoryParams
  >;
  private readonly _pageSize: number;
  private _unsubscribe: (() => void) | undefined;
  private _connected = false;
  private _seeded = false;
  /** The session that prefetch was for, where it said. */
  private _seedKey: string | undefined;
  /** A stamped prefetch waiting for a session to check it against. */
  private _held: HeldSeed | undefined;

  constructor(
    private readonly _client: BillingProviderClient,
    initialData: BillingData = {},
    options: BillingStoreOptions = {},
  ) {
    this._pageSize = options.pageSize ?? INVOICE_PAGE_SIZE;
    // Waiting until connected; then a session still pending stays pending,
    // and one that has ended settles empty rather than recording the
    // client's refusal as an error.
    const readiness = (): Readiness =>
      this._connected ? READINESS[this._client.sessionStatus] : "waiting";
    this.catalog = new KeyedResource(
      (query) => this._client.fetchCatalog(query),
      { readiness },
    );
    this.publicCatalog = new KeyedResource(
      (query) =>
        this._client.fetchPublicCatalog?.(query) ??
        Promise.reject(
          new Error("The billing client cannot read public data."),
        ),
      {
        readiness: () => {
          if (!this._connected) {
            return "waiting";
          }
          return this._client.hasPublishableKey === true &&
            this._client.fetchPublicCatalog !== undefined
            ? "ready"
            : "never";
        },
      },
    );
    if (initialData.publicCatalog !== undefined) {
      this.publicCatalog.seed(
        normalizeCatalogQuery(
          initialData.params?.publicCatalog ?? DEFAULT_CATALOG_QUERY,
        ),
        initialData.publicCatalog,
      );
    }
    // A refetch re-requests the loaded window, so a user who has paged
    // three deep does not collapse back to one page on invalidation.
    this.invoices = new KeyedResource(
      (query, current) =>
        this._reloadWindow(
          query,
          Math.max(this._pageSize, current?.invoices.length ?? 0),
        ),
      { readiness },
    );
    this.upcomingInvoice = new KeyedResource(
      () => this._client.fetchUpcomingInvoice(),
      { readiness },
    );
    this.paymentMethods = new KeyedResource(
      () => this._client.fetchPaymentMethods(),
      { readiness },
    );
    this.featureUsage = new KeyedResource(
      () => this._client.fetchFeatureUsage(),
      { readiness },
    );
    this.taxIds = new KeyedResource(() => this._client.fetchTaxIds(), {
      readiness,
    });
    this.featureUserUsage = new KeyedResource(
      ({ featureId }) =>
        this._client.fetchFeatureUserUsage({
          featureId,
          limit: FEATURE_USER_USAGE_LIMIT,
        }),
      { readiness },
    );
    this.creditBalances = new KeyedResource(
      () => this._client.fetchCreditBalances(),
      { readiness },
    );
    // Re-reads the loaded window on refetch, as the invoices do.
    this.creditLedger = new KeyedResource(
      (query, current) =>
        this._reloadCreditLedgerWindow(
          query,
          Math.max(CREDIT_LEDGER_PAGE_SIZE, current?.entries.length ?? 0),
        ),
      { readiness },
    );
    this.spendPolicies = new KeyedResource(
      () =>
        this._client.fetchSpendPolicies?.() ??
        Promise.reject(
          new Error("The billing client cannot read spend policies."),
        ),
      { readiness },
    );
    this.company = new KeyedResource(() => this._client.fetchCompany(), {
      readiness,
    });
    this.creditUserUsage = new KeyedResource(
      ({ creditId }) =>
        this._client.fetchCreditUserUsage({
          creditId,
          limit: FEATURE_USER_USAGE_LIMIT,
        }),
      { readiness },
    );
    this.creditUsageHistory = new KeyedResource(
      ({ creditId, period }) =>
        this._client.fetchCreditUsageHistory({ creditId, period }),
      { readiness },
    );
    this.featureUsageHistory = new KeyedResource(
      ({ featureId, period }) =>
        this._client.fetchFeatureUsageHistory({ featureId, period }),
      { readiness },
    );

    const held: HeldSeed = { key: initialData.sessionKey };
    if (initialData.catalog !== undefined) {
      held.catalog = {
        params: normalizeCatalogQuery(
          initialData.params?.catalog ?? DEFAULT_CATALOG_QUERY,
        ),
        data: initialData.catalog,
      };
    }
    if (initialData.invoices !== undefined) {
      held.invoices = {
        // Normalized the way the hook normalizes, or the caller asking for
        // it fetches the same page again.
        params: normalizeInvoiceQuery(
          initialData.params?.invoices ?? DEFAULT_INVOICE_QUERY,
        ),
        data: initialData.invoices,
      };
    }
    // `!== undefined`, not a truthiness check: `null` is the server's
    // answer, and seeding it is what spares the page a request whose
    // answer the prefetch already has.
    if (initialData.upcomingInvoice !== undefined) {
      held.upcomingInvoice = initialData.upcomingInvoice;
    }
    if (initialData.paymentMethods !== undefined) {
      held.paymentMethods = initialData.paymentMethods;
    }
    if (initialData.featureUsage !== undefined) {
      held.featureUsage = initialData.featureUsage;
    }
    if (initialData.creditBalances !== undefined) {
      held.creditBalances = initialData.creditBalances;
    }
    if (initialData.creditLedger !== undefined) {
      held.creditLedger = {
        params: normalizeCreditLedgerQuery(
          initialData.params?.creditLedger ?? DEFAULT_CREDIT_LEDGER_QUERY,
        ),
        data: initialData.creditLedger,
      };
    }
    if (initialData.spendPolicies !== undefined) {
      held.spendPolicies = initialData.spendPolicies;
    }
    if (initialData.company !== undefined) {
      held.company = initialData.company;
    }
    if (initialData.taxIds !== undefined) {
      held.taxIds = initialData.taxIds;
    }
    if (
      held.catalog !== undefined ||
      held.invoices !== undefined ||
      held.upcomingInvoice !== undefined ||
      held.paymentMethods !== undefined ||
      held.featureUsage !== undefined ||
      held.creditBalances !== undefined ||
      held.creditLedger !== undefined ||
      held.spendPolicies !== undefined ||
      held.company !== undefined ||
      held.taxIds !== undefined
    ) {
      this._held = held;
      this._settleSeed(claimFrom(options.session) ?? claimOf(this._client));
    }
  }

  /**
   * Not done in the constructor: the provider arms it from an effect, and
   * React runs an effect, its cleanup, then the effect again under
   * StrictMode. A subscription made once at construction is torn down by
   * that cleanup and never comes back, leaving the store deaf to every
   * session change for the rest of the page.
   *
   * Also what opens the store: subscribers who arrived first have been
   * waiting, and this is the moment the session is known to be installed.
   */
  connect(): () => void {
    this._unsubscribe?.();
    const unsubscribe = this._client.onSessionChange?.((event) => {
      if (event.type === "ended") {
        this._held = undefined;
        this._seeded = false;
        this.clearAll();
      } else if (event.type === "changed") {
        this._held = undefined;
        this._seeded = false;
        this.resetAll();
      } else {
        this._onStarted();
      }
    });
    this._unsubscribe = unsubscribe;
    if (!this._connected) {
      this._connected = true;
      this._settleSeed(claimOf(this._client));
      this.resumeAll();
      this.publicCatalog.resumeAll();
    }
    return () => {
      unsubscribe?.();
      if (this._unsubscribe === unsubscribe) {
        this._unsubscribe = undefined;
      }
    };
  }

  private _onStarted(): void {
    const claim = claimOf(this._client);
    // A prefetch held for want of a session to check it against.
    this._settleSeed(claim);
    if (this._seeded && judgeSeed(this._seedKey, claim) !== "adopt") {
      // The rows already loaded name another session — a cached page, or
      // a second tab that switched. They are not this one's to serve.
      this._seeded = false;
      this.resetAll();
      return;
    }
    this._seeded = false;
    this.resumeAll();
  }

  /** Adopts, keeps holding, or drops the prefetch, by what `claim` says. */
  private _settleSeed(claim: SessionClaim): void {
    const held = this._held;
    if (held === undefined) {
      return;
    }
    const verdict = judgeSeed(held.key, claim);
    if (verdict === "hold") {
      return;
    }
    this._held = undefined;
    if (verdict === "adopt") {
      if (held.catalog !== undefined) {
        this.catalog.seed(held.catalog.params, held.catalog.data);
      }
      if (held.invoices !== undefined) {
        this.invoices.seed(held.invoices.params, held.invoices.data);
      }
      if (held.upcomingInvoice !== undefined) {
        this.upcomingInvoice.seed(SINGLETON, held.upcomingInvoice);
      }
      if (held.paymentMethods !== undefined) {
        this.paymentMethods.seed(SINGLETON, held.paymentMethods);
      }
      if (held.featureUsage !== undefined) {
        this.featureUsage.seed(SINGLETON, held.featureUsage);
      }
      if (held.creditBalances !== undefined) {
        this.creditBalances.seed(SINGLETON, held.creditBalances);
      }
      if (held.creditLedger !== undefined) {
        this.creditLedger.seed(
          held.creditLedger.params,
          held.creditLedger.data,
        );
      }
      if (held.spendPolicies !== undefined) {
        this.spendPolicies.seed(SINGLETON, held.spendPolicies);
      }
      if (held.company !== undefined) {
        this.company.seed(SINGLETON, held.company);
      }
      if (held.taxIds !== undefined) {
        this.taxIds.seed(SINGLETON, held.taxIds);
      }
      this._seedKey = held.key;
      this._seeded = true;
    }
  }

  /**
   * The company's view once someone is signed in; the public catalog until
   * then, where the client has a key to read it with. A session still
   * pending reads the public one too: a page that never states a session
   * would otherwise wait on one for good.
   */
  catalogSource(): CatalogSource {
    return this._client.sessionStatus !== "active" &&
      this._client.hasPublishableKey === true
      ? "public"
      : "company";
  }

  resource<K extends BillingResourceName>(
    name: K,
  ): KeyedResource<BillingResources[K], BillingResourceParams[K]> {
    return this[name] as unknown as KeyedResource<
      BillingResources[K],
      BillingResourceParams[K]
    >;
  }

  /** Forgets every resource; subscribed ones reload, idle ones are dropped. */
  resetAll(): void {
    for (const name of RESOURCE_NAMES) {
      this[name].resetAll();
    }
    this.featureUserUsage.resetAll();
    this.creditUserUsage.resetAll();
    this.creditUsageHistory.resetAll();
    this.featureUsageHistory.resetAll();
  }

  /** Forgets every resource and leaves them empty; nothing reloads. */
  clearAll(): void {
    for (const name of RESOURCE_NAMES) {
      this[name].clearAll();
    }
    this.featureUserUsage.clearAll();
    this.creditUserUsage.clearAll();
    this.creditUsageHistory.clearAll();
    this.featureUsageHistory.clearAll();
  }

  /** Loads every resource that is subscribed and has nothing yet. */
  resumeAll(): void {
    for (const name of RESOURCE_NAMES) {
      this[name].resumeAll();
    }
    this.featureUserUsage.resumeAll();
    this.creditUserUsage.resumeAll();
    this.creditUsageHistory.resumeAll();
    this.featureUsageHistory.resumeAll();
  }

  /** Reloads every resource that has been loaded, keeping its current data. */
  invalidateAll(): void {
    for (const name of RESOURCE_NAMES) {
      this[name].invalidateAll();
    }
    this.featureUserUsage.invalidateAll();
    this.creditUserUsage.invalidateAll();
    this.creditUsageHistory.invalidateAll();
    this.featureUsageHistory.invalidateAll();
  }

  /**
   * Appends the next page to the invoices list for `query`, when there is
   * one. A failure records the error on the resource and keeps the rows
   * already fetched; the returned promise never rejects.
   */
  loadMoreInvoices(query: InvoiceQuery = DEFAULT_INVOICE_QUERY): Promise<void> {
    // Normalized the way `useInvoices` normalizes: this is public API, and a
    // caller spelling out a default would otherwise address a second, never
    // loaded resource and page nothing.
    const resource = this.invoices.get(normalizeInvoiceQuery(query));
    if (resource.snapshot.data?.hasMore !== true) {
      return Promise.resolve();
    }
    return resource.extend(async (current) => {
      const page = await this._fetchInvoices(
        normalizeInvoiceQuery(query),
        current.invoices.length,
        this._pageSize,
      );
      const invoices = [...current.invoices, ...page.invoices];
      return {
        invoices,
        count: page.count,
        // From the count the page came back with, not the one the list was
        // built on: an invoice finalized between the two requests changes
        // what is left to load. An empty page ends the list whatever the
        // count says — the rows and the count are two queries, and a count
        // that outruns the rows would otherwise leave `hasMore` true for
        // good, with every further page fetching nothing.
        hasMore: page.invoices.length > 0 && invoices.length < page.count,
      };
    });
  }

  /**
   * Appends the next page to the credit ledger for `query`, as
   * `loadMoreInvoices` does for invoices.
   */
  loadMoreCreditLedger(
    query: CreditLedgerQuery = DEFAULT_CREDIT_LEDGER_QUERY,
  ): Promise<void> {
    const params = normalizeCreditLedgerQuery(query);
    const resource = this.creditLedger.get(params);
    if (resource.snapshot.data?.nextCursor === undefined) {
      return Promise.resolve();
    }
    return resource.extend(async (current) => {
      if (current.nextCursor === undefined) {
        return current;
      }
      const page = await this._client.fetchCreditLedger({
        ...params,
        cursor: current.nextCursor,
        limit: CREDIT_LEDGER_PAGE_SIZE,
      });
      // An empty page ends the list whatever cursor it carries, so a cursor
      // that pages nothing cannot be followed forever.
      return creditLedgerPage(
        [...current.entries, ...page.entries],
        page.entries.length > 0 ? page.nextCursor : undefined,
      );
    });
  }

  /**
   * Makes the payment method `externalId` the company's default, then
   * reloads the list so it says so. Rejects with the client's error when
   * the write fails; a reload that fails afterwards lands on the list's
   * `error`, since the write itself went through.
   */
  async setDefaultPaymentMethod(externalId: string): Promise<void> {
    await this._client.updatePaymentMethod(externalId);
    await this._reloadPaymentMethods();
  }

  /** Saves payment method `externalId` without making it the default, then reloads the list. Rejects as `setDefaultPaymentMethod` does. */
  async savePaymentMethod(externalId: string): Promise<void> {
    await this._client.updatePaymentMethod(externalId, { makeDefault: false });
    await this._reloadPaymentMethods();
  }

  /** Removes the payment method `id`, then reloads the list. Rejects as `setDefaultPaymentMethod` does. */
  async removePaymentMethod(id: string): Promise<void> {
    await this._client.deletePaymentMethod(id);
    await this._reloadPaymentMethods();
  }

  /**
   * Adds a spend policy, then reloads the list. Rejects as `setDefaultPaymentMethod` does; a refusal (a 409
   * for a cap the scope already has) is the client's error.
   */
  async createSpendPolicy(input: SpendPolicyInput): Promise<void> {
    await this._spendPolicyWrite(
      (client) => client.createSpendPolicy?.(input),
      "create",
    );
  }

  /** Changes spend policy `id`'s cap. Rejects and reloads as `createSpendPolicy` does. */
  async updateSpendPolicy(
    id: string,
    changes: SpendPolicyChanges,
  ): Promise<void> {
    await this._spendPolicyWrite(
      (client) => client.updateSpendPolicy?.(id, changes),
      "update",
    );
  }

  /** Removes spend policy `id`. Rejects and reloads as `createSpendPolicy` does. */
  async removeSpendPolicy(id: string): Promise<void> {
    await this._spendPolicyWrite(
      (client) => client.deleteSpendPolicy?.(id),
      "remove",
    );
  }

  /**
   * Cancels the subscription at period end, then reloads what that changes:
   * the company, its next bill and its credits' renewals, which the usage
   * histories carry too. Rejects as `setDefaultPaymentMethod` does.
   */
  async unsubscribe(): Promise<void> {
    await this._client.cancelSubscription();
    await Promise.all([
      this._reload(this.company),
      this._reload(this.creditBalances),
      this._reload(this.upcomingInvoice),
      this.creditUsageHistory.reloadAll(),
      this.featureUsageHistory.reloadAll(),
    ]);
  }

  async updateCreditOverdraft(
    creditId: string,
    update: CreditOverdraftUpdate,
  ): Promise<void> {
    if (this._client.updateCreditOverdraft === undefined) {
      throw new Error(OVERDRAFT_WRITE_UNAVAILABLE);
    }
    await this._client.updateCreditOverdraft(creditId, update);
    await this._reload(this.creditBalances);
  }

  canWriteOverdraft(): boolean {
    return (
      this._client.updateCreditOverdraft !== undefined &&
      this._client.resetCreditOverdraft !== undefined
    );
  }

  async resetCreditOverdraft(creditId: string): Promise<void> {
    if (this._client.resetCreditOverdraft === undefined) {
      throw new Error(OVERDRAFT_WRITE_UNAVAILABLE);
    }
    await this._client.resetCreditOverdraft(creditId);
    await this._reload(this.creditBalances);
  }

  /**
   * Mints a setup intent for adding a payment method. Nothing in the store
   * changes until the provider confirms it and the host reloads the list,
   * so this is a pass-through to the client.
   */
  createSetupIntent(): Promise<SetupIntent> {
    return this._client.createSetupIntent();
  }

  /**
   * Sets the company's tax ID. The write answers with every ID now on file,
   * so the list takes that rather than a second request.
   */
  async updateTaxId(taxId: TaxIdInput): Promise<void> {
    const taxIds = await this._client.updateTaxId(taxId);
    this.taxIds.seed(SINGLETON, taxIds);
  }

  /**
   * The current hosted URL for invoice `id`, which the listed `url` can
   * outlive. A pass-through: the answer is for one click, not to keep.
   */
  fetchInvoiceLink(id: string): Promise<string> {
    return (
      this._client.fetchInvoiceLink?.(id) ??
      Promise.reject(new Error("The billing client cannot read invoice links."))
    );
  }

  /**
   * The checkout calls pass straight through: a checkout in progress is one
   * reader's cart, not a resource to share, and `useCheckout` holds it.
   */
  createCheckout(selections: CheckoutSelections): Promise<CheckoutWrite> {
    return this._client.createCheckout(selections);
  }

  getCheckout(id: string): Promise<Checkout> {
    return this._client.getCheckout(id);
  }

  updateCheckout(
    id: string,
    version: number,
    selections: CheckoutSelections,
  ): Promise<CheckoutWrite> {
    return this._client.updateCheckout(id, version, selections);
  }

  finalizeCheckout(
    id: string,
    version: number,
    options?: { sessionId?: string },
  ): Promise<CheckoutResult> {
    return this._client.finalizeCheckout(id, version, options);
  }

  /** The client's session changes, for state kept beside the store. */
  onSessionChange(listener: (event: SessionEvent) => void): () => void {
    return this._client.onSessionChange?.(listener) ?? (() => {});
  }

  dispose(): void {
    this._unsubscribe?.();
  }

  private async _spendPolicyWrite(
    write: (client: BillingProviderClient) => Promise<void> | undefined,
    verb: string,
  ): Promise<void> {
    const pending = write(this._client);
    if (pending === undefined) {
      throw new Error(`The billing client cannot ${verb} spend policies.`);
    }
    await pending;
    await this._reload(this.spendPolicies);
  }

  private _reloadPaymentMethods(): Promise<void> {
    return this._reload(this.paymentMethods);
  }

  /**
   * After a write. A resource nobody has read is left alone: it loads fresh
   * when someone does. One that is loaded, or subscribed and waiting on a
   * failed load, is fetched again; `refetch` never rejects.
   */
  private async _reload<T>(
    keyed: KeyedResource<T, Record<string, never>>,
  ): Promise<void> {
    if (!keyed.has(SINGLETON)) {
      return;
    }
    const resource = keyed.get(SINGLETON);
    if (resource.snapshot.data !== undefined || resource.subscriberCount > 0) {
      await resource.refetch();
    }
  }

  /**
   * Re-reads the window already loaded, in as many requests as the API's
   * page cap needs. A window paged past that cap still comes back whole:
   * asking for it in one request would be a 400, and asking for only the
   * first page would drop the rest.
   */
  private async _reloadWindow(
    query: InvoiceQuery,
    window: number,
  ): Promise<InvoicePage> {
    const invoices: Invoice[] = [];
    let count = 0;
    while (invoices.length < window) {
      const page = await this._fetchInvoices(
        query,
        invoices.length,
        Math.min(INVOICE_MAX_PAGE_SIZE, window - invoices.length),
      );
      count = page.count;
      invoices.push(...page.invoices);
      // A history that shrank mid-walk ends it; otherwise an empty page
      // would leave the loop asking for the same offset forever.
      if (page.invoices.length === 0 || invoices.length >= count) {
        break;
      }
    }

    return {
      invoices,
      count,
      hasMore: invoices.length > 0 && invoices.length < count,
    };
  }

  /**
   * `_reloadWindow` for the credit ledger: re-reads from the newest entry,
   * following cursors until it has as many rows as were loaded.
   */
  private async _reloadCreditLedgerWindow(
    query: CreditLedgerQuery,
    window: number,
  ): Promise<CreditLedgerPage> {
    const entries: CreditLedgerEntry[] = [];
    let cursor: string | undefined;
    do {
      const page = await this._client.fetchCreditLedger({
        ...query,
        ...(cursor === undefined ? {} : { cursor }),
        limit: Math.min(INVOICE_MAX_PAGE_SIZE, window - entries.length),
      });
      entries.push(...page.entries);
      // An empty page ends the walk, as in loadMoreCreditLedger.
      cursor = page.entries.length > 0 ? page.nextCursor : undefined;
    } while (cursor !== undefined && entries.length < window);

    return creditLedgerPage(entries, cursor);
  }

  /**
   * Returns what the server said and nothing more: whether there is more to
   * load depends on the whole window, which only the caller assembling it
   * knows — `_reloadWindow` across its requests, and `loadMoreInvoices`
   * across the rows already loaded.
   */
  private _fetchInvoices(
    query: InvoiceQuery,
    offset: number,
    limit: number,
  ): Promise<InvoicesResult> {
    return this._client.fetchInvoices({ ...query, limit, offset });
  }
}

export const RESOURCE_NAMES: readonly BillingResourceName[] = [
  "catalog",
  "invoices",
  "upcomingInvoice",
  "paymentMethods",
  "featureUsage",
  "creditBalances",
  "creditLedger",
  "spendPolicies",
  "company",
  "taxIds",
];

/** A ledger page that carries `nextCursor` only when there is a next page. */
function creditLedgerPage(
  entries: CreditLedgerEntry[],
  nextCursor: string | undefined,
): CreditLedgerPage {
  return nextCursor === undefined ? { entries } : { entries, nextCursor };
}
