/**
 * The billing surface a company's own users read about themselves: what they
 * are subscribed to, what they have used, what they have been invoiced, and
 * — as the endpoints land — what changing any of it would cost. Everything
 * here is read with a temporary access token; the session that holds it, and
 * the request that carries it, are `SchematicSession`.
 */

import {
  CheckoutDraftResponseDataFromJSON,
  CheckoutResponseDataFromJSON,
  CompanyCatalogResponseDataFromJSON,
  CreateSetupIntentResponseFromJSON,
  GetCompanyCreditBalancesResponseFromJSON,
  GetCompanyCreditLedgerResponseFromJSON,
  GetCompanyResponseFromJSON,
  GetCompanyCreditUsageHistoryResponseFromJSON,
  GetCompanyCreditUserUsageResponseFromJSON,
  ListCompanySpendPoliciesResponseFromJSON,
  UpdateCheckoutTaxIDResponseDataFromJSON,
  GetCompanyFeatureUsageResponseFromJSON,
  GetCompanyFeatureUsageHistoryResponseFromJSON,
  GetCompanyFeatureUserUsageResponseFromJSON,
  GetCompanyInvoicesResponseFromJSON,
  GetCompanyPaymentMethodsResponseFromJSON,
  GetCompanyUpcomingInvoiceResponseFromJSON,
  InvoiceLinkFromJSON,
  PublicCatalogResponseDataFromJSON,
} from "./api/generated/models";
import type {
  BillingData,
  BillingResourceName,
  Catalog,
  CatalogQuery,
  Checkout,
  CheckoutResult,
  CheckoutSelections,
  CheckoutWrite,
  Company,
  CreditBalanceEntry,
  CreditLedgerPage,
  CreditLedgerQuery,
  CreditOverdraftUpdate,
  CreditUsageHistory,
  CreditUserUsage,
  FeatureUsage,
  FeatureUsageHistory,
  FeatureUserUsage,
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
  checkoutSelectionsToJSON,
  normalizeCatalogQuery,
  normalizeCreditLedgerQuery,
  normalizeInvoiceQuery,
} from "./contract";
import type {
  SessionEvent,
  SessionInput,
  SessionOptions,
  SessionStatus,
} from "./session";
import { SchematicSession } from "./session";

export interface InvoicesRequest extends InvoiceQuery {
  limit: number;
  offset: number;
}

/**
 * The rows asked for, and how many the query matches in total. `hasMore` is
 * the page's, and only the caller knows its offset.
 */
export type InvoicesResult = Omit<InvoicePage, "hasMore">;

export interface CreditLedgerRequest extends CreditLedgerQuery {
  /** The previous page's `nextCursor`; the newest page when omitted. */
  cursor?: string;
  limit: number;
}

export interface CreditUserUsageRequest {
  creditId: string;
  /** Users per page; the server's default when omitted. */
  limit?: number;
  offset?: number;
}

export interface FeatureUserUsageRequest {
  featureId: string;
  /** Users per page; the server's default when omitted. */
  limit?: number;
  offset?: number;
}

export interface CreditUsageHistoryRequest {
  creditId: string;
  /** `billing` when omitted. */
  period?: UsageHistoryPeriod;
}

export interface FeatureUsageHistoryRequest {
  featureId: string;
  /** `billing` when omitted. */
  period?: UsageHistoryPeriod;
}

/**
 * What a reader of billing data can ask for, and the few writes beside it.
 * Subscription and usage — the rest of what `hydrate` serves — and the
 * checkout calls that change them join this interface as their endpoints
 * ship.
 */
export interface BillingClient {
  /** The environment's catalog, or the one `catalogId` names. */
  fetchCatalog(query?: CatalogQuery): Promise<Catalog>;
  /**
   * The same catalog with no company's standing in it, read with the
   * publishable key whether or not a session is active.
   */
  fetchPublicCatalog(query?: CatalogQuery): Promise<PublicCatalog>;
  /** Whether `fetchPublicCatalog` has a key to read with. */
  readonly hasPublishableKey: boolean;
  /** Opens a checkout, priced when the cart is priceable. */
  createCheckout(selections: CheckoutSelections): Promise<CheckoutWrite>;
  getCheckout(id: string): Promise<Checkout>;
  /**
   * Replaces the cart and re-prices it. `version` is the one the caller last
   * read; a stale one is a 409.
   */
  updateCheckout(
    id: string,
    version: number,
    selections: CheckoutSelections,
  ): Promise<CheckoutWrite>;
  /**
   * Charges the cart at `version`. `sessionId` is the one the last write
   * answered with; without it the finalize starts a session of its own.
   */
  finalizeCheckout(
    id: string,
    version: number,
    options?: { sessionId?: string },
  ): Promise<CheckoutResult>;
  fetchInvoices(params: InvoicesRequest): Promise<InvoicesResult>;
  /**
   * The current hosted URL for invoice `id`. The `url` on a listed invoice
   * can expire; this asks the provider again. Rejects with a 404 when the
   * invoice is not the company's or has no link.
   */
  fetchInvoiceLink(id: string): Promise<string>;
  /** `null` when the company has no next bill. */
  fetchUpcomingInvoice(): Promise<UpcomingInvoice | null>;
  /** Empty when the company has no method on file. */
  fetchPaymentMethods(): Promise<PaymentMethod[]>;
  /** What a provider's card form is mounted with to add a method. */
  createSetupIntent(): Promise<SetupIntent>;
  /**
   * Saves the method to the company, by the provider's id (`externalId`),
   * and makes it the default. With `makeDefault: false` it is saved and the
   * default left as it was; it becomes the default once a checkout paid
   * with it completes.
   */
  updatePaymentMethod(
    externalId: string,
    options?: { makeDefault?: boolean },
  ): Promise<void>;
  /** Removes the method, by Schematic's id (`id`). */
  deletePaymentMethod(id: string): Promise<void>;
  /**
   * Cancels the company's subscription at the end of its billing period.
   * Rejects when it has no single active subscription, or that one is
   * already set to cancel.
   */
  cancelSubscription(): Promise<void>;
  /** Empty when the company is entitled to nothing. */
  fetchFeatureUsage(): Promise<FeatureUsage[]>;
  /** Empty when the company has none on file. */
  fetchTaxIds(): Promise<TaxId[]>;
  /** Sets the company's tax ID, and answers with every one now on file. */
  updateTaxId(taxId: TaxIdInput): Promise<TaxId[]>;
  /** One event-based feature's usage by user over its metric period. */
  fetchFeatureUserUsage(
    params: FeatureUserUsageRequest,
  ): Promise<FeatureUserUsage>;
  /** One event-based feature's usage by UTC day. */
  fetchFeatureUsageHistory(
    params: FeatureUsageHistoryRequest,
  ): Promise<FeatureUsageHistory>;
  /** Empty when the company holds no credits and its plan draws on none. */
  fetchCreditBalances(): Promise<CreditBalanceEntry[]>;
  /**
   * Sets the company's own overdraft limit for a credit, in credits, or turns
   * billing in arrears on or off for it. Rejects when the plan does not let
   * the company make that change, or the limit is not above zero or is above
   * the credit's `maxLimit`.
   */
  updateCreditOverdraft(
    creditId: string,
    update: CreditOverdraftUpdate,
  ): Promise<void>;
  /**
   * Clears the company's own overdraft limit for a credit. Rejects when the
   * plan does not bill the credit in arrears or let the company change it.
   */
  resetCreditOverdraft(creditId: string): Promise<void>;
  /** A page of the company's credit activity, newest first. */
  fetchCreditLedger(params: CreditLedgerRequest): Promise<CreditLedgerPage>;
  /**
   * Every spend policy that applies in the company — its own and its
   * members' — across all credits. Window caps carry their current usage.
   */
  fetchSpendPolicies(): Promise<SpendPolicy[]>;
  /**
   * A 409 when the scope already has a per-use cap on the credit, or a cap
   * over that window.
   */
  createSpendPolicy(input: SpendPolicyInput): Promise<void>;
  /** A 409 when the new window is one the scope already caps. */
  updateSpendPolicy(id: string, changes: SpendPolicyChanges): Promise<void>;
  deleteSpendPolicy(id: string): Promise<void>;
  /** One credit's consumption by user over the span of its live grants. */
  fetchCreditUserUsage(
    params: CreditUserUsageRequest,
  ): Promise<CreditUserUsage>;
  /** One credit's balance and consumption by UTC day. */
  fetchCreditUsageHistory(
    params: CreditUsageHistoryRequest,
  ): Promise<CreditUsageHistory>;
  /** The company's plan, add-ons, and subscription state. */
  fetchCompany(): Promise<Company>;

  readonly sessionStatus: SessionStatus;

  readonly sessionKey: string | undefined;

  setSession(session: SessionInput): void;
  onSessionChange(listener: (event: SessionEvent) => void): () => void;
}

export type BillingClientOptions = SessionOptions;

/** The header a checkout's session rides in, both ways. */
export const CHECKOUT_SESSION_HEADER = "X-Checkout-Session-ID";

/** The `data` of a response, or a malformed-response error naming the path. */
function dataOf(body: unknown, path: string): unknown {
  if (
    body === null ||
    typeof body !== "object" ||
    !("data" in body) ||
    (body as { data: unknown }).data == null
  ) {
    throw new Error(`Malformed response from ${path}`);
  }
  return (body as { data: unknown }).data;
}

function periodQuery(period: UsageHistoryPeriod | undefined): string {
  return period === undefined ? "" : `?${new URLSearchParams({ period })}`;
}

function spendPolicyCapBody(cap: SpendPolicyChanges): Record<string, unknown> {
  return {
    ...(cap.maxPerDraw === undefined ? {} : { max_per_draw: cap.maxPerDraw }),
    ...(cap.windowAmount === undefined
      ? {}
      : { window_amount: cap.windowAmount }),
    ...(cap.windowUnit === undefined ? {} : { window_unit: cap.windowUnit }),
  };
}

export const INVOICE_PAGE_SIZE = 12;

export const CREDIT_LEDGER_PAGE_SIZE = 20;

/** A `limit` above this is a 400 (PaginationFilter in schematic-api). */
export const INVOICE_MAX_PAGE_SIZE = 250;

export class SchematicBillingClient implements BillingClient {
  /**
   * Public so a second client over the same surface can be constructed on
   * this one rather than minting tokens of its own.
   */
  readonly session: SchematicSession;

  constructor(options: BillingClientOptions | SchematicSession = {}) {
    this.session =
      options instanceof SchematicSession
        ? options
        : new SchematicSession(options);
  }

  get sessionKey(): string | undefined {
    return this.session.key;
  }

  get sessionStatus(): SessionStatus {
    return this.session.status;
  }

  get hasPublishableKey(): boolean {
    return this.session.hasPublishableKey;
  }

  setSession(session: SessionInput): void {
    this.session.set(session);
  }

  onSessionChange(listener: (event: SessionEvent) => void): () => void {
    return this.session.onChange(listener);
  }

  fetchCatalog(query: CatalogQuery = {}): Promise<Catalog> {
    // A 404 (account off the catalog flag, or another account's catalog) is
    // left as it is.
    const path =
      query.catalogId === undefined
        ? "/catalog/view"
        : `/catalogs/${encodeURIComponent(query.catalogId)}/view`;
    return this.session
      .request(path)
      .then((body) => CompanyCatalogResponseDataFromJSON(dataOf(body, path)));
  }

  fetchPublicCatalog(query: CatalogQuery = {}): Promise<PublicCatalog> {
    // A 404 is the account being off the catalog flag, as for the view.
    const path =
      query.catalogId === undefined
        ? "/public/catalog"
        : `/public/catalogs/${encodeURIComponent(query.catalogId)}`;
    return this.session
      .requestPublic(path)
      .then((body) => PublicCatalogResponseDataFromJSON(dataOf(body, path)));
  }

  createCheckout(selections: CheckoutSelections): Promise<CheckoutWrite> {
    return this.checkoutWrite("/checkouts", {
      method: "POST",
      body: checkoutSelectionsToJSON(selections),
    });
  }

  getCheckout(id: string): Promise<Checkout> {
    const path = `/checkouts/${encodeURIComponent(id)}`;
    return this.session
      .request(path)
      .then((body) => CheckoutDraftResponseDataFromJSON(dataOf(body, path)));
  }

  updateCheckout(
    id: string,
    version: number,
    selections: CheckoutSelections,
  ): Promise<CheckoutWrite> {
    return this.checkoutWrite(`/checkouts/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: { ...checkoutSelectionsToJSON(selections), version },
    });
  }

  finalizeCheckout(
    id: string,
    version: number,
    options: { sessionId?: string } = {},
  ): Promise<CheckoutResult> {
    const path = `/checkouts/${encodeURIComponent(id)}/finalize`;
    return this.session
      .request(path, {
        method: "POST",
        body: { version },
        ...(options.sessionId === undefined
          ? {}
          : { headers: { [CHECKOUT_SESSION_HEADER]: options.sessionId } }),
      })
      .then((body) => CheckoutResponseDataFromJSON(dataOf(body, path)));
  }

  private checkoutWrite(
    path: string,
    options: { method: string; body: unknown },
  ): Promise<CheckoutWrite> {
    return this.session
      .requestWithResponse(path, options)
      .then(({ body, headers }) => {
        const checkout = CheckoutDraftResponseDataFromJSON(dataOf(body, path));
        const sessionId = headers.get(CHECKOUT_SESSION_HEADER) ?? undefined;
        return sessionId === undefined ? { checkout } : { checkout, sessionId };
      });
  }

  fetchInvoices(params: InvoicesRequest): Promise<InvoicesResult> {
    const query = new URLSearchParams({
      limit: String(Math.min(params.limit, INVOICE_MAX_PAGE_SIZE)),
      offset: String(params.offset),
    });
    if (params.includePending !== undefined) {
      query.set("include_pending", String(params.includePending));
    }
    const path = `/company/invoices?${query}`;
    return this.session.request(path).then((body) => {
      if (body === null || typeof body !== "object" || !("data" in body)) {
        throw new Error(`Malformed response from ${path}`);
      }
      // The generated decoder throws on a null where an empty history is
      // the right answer. `== null` catches the omitted field too.
      const data = (body as { data: unknown }).data as {
        invoices?: unknown;
      } | null;
      if (data == null || data.invoices == null) {
        return { invoices: [], count: 0 };
      }
      const decoded = GetCompanyInvoicesResponseFromJSON(body).data;
      return { invoices: decoded.invoices, count: decoded.count };
    });
  }

  fetchInvoiceLink(id: string): Promise<string> {
    const path = `/components/invoices/${encodeURIComponent(id)}/link`;
    return this.session
      .request(path)
      .then((body) => InvoiceLinkFromJSON(dataOf(body, path)).url);
  }

  fetchUpcomingInvoice(): Promise<UpcomingInvoice | null> {
    const path = "/company/upcoming-invoice";
    // A company with nothing to bill — no subscription, or a trial that
    // cancels — is a 204, and resolves `null`. A 404 means the bill cannot
    // be read: the account is not on the company-context-api flag, or the
    // provider no longer knows the customer. It stays the error it is, so
    // an element can say "not available" rather than a false "nothing to
    // bill". A 200 with no body is neither, and is malformed like an empty
    // invoice page.
    return this.session.request(path, { noContentOn: [204] }).then((body) => {
      if (body === undefined) {
        return null;
      }
      if (body === null || typeof body !== "object" || !("data" in body)) {
        throw new Error(`Malformed response from ${path}`);
      }
      return GetCompanyUpcomingInvoiceResponseFromJSON(body).data;
    });
  }

  fetchPaymentMethods(): Promise<PaymentMethod[]> {
    const path = "/company/payment-methods";
    // No method on file is a 200 with an empty list, never a 204. A 404 is
    // the account being off the flag, or the provider not knowing the
    // customer, and stays the error it is.
    return this.session.request(path).then((body) => {
      if (body === null || typeof body !== "object" || !("data" in body)) {
        throw new Error(`Malformed response from ${path}`);
      }
      // As for invoices: a null list from anywhere in the chain is no
      // methods, not a throw in the decoder.
      const data = (body as { data: unknown }).data as {
        payment_methods?: unknown;
      } | null;
      if (data == null || data.payment_methods == null) {
        return [];
      }
      return GetCompanyPaymentMethodsResponseFromJSON(body).data.paymentMethods;
    });
  }

  createSetupIntent(): Promise<SetupIntent> {
    const path = "/components/setup-intent";
    return this.session.request(path, { method: "POST" }).then((body) => {
      if (body === null || typeof body !== "object" || !("data" in body)) {
        throw new Error(`Malformed response from ${path}`);
      }
      return CreateSetupIntentResponseFromJSON(body).data;
    });
  }

  updatePaymentMethod(
    externalId: string,
    options: { makeDefault?: boolean } = {},
  ): Promise<void> {
    // The body is the method as the provider reports it, which the caller
    // already has from the list; nothing to decode.
    return this.session
      .request("/checkout/paymentmethod/update", {
        method: "POST",
        body: {
          payment_method_id: externalId,
          ...(options.makeDefault !== undefined && {
            make_default: options.makeDefault,
          }),
        },
      })
      .then(() => undefined);
  }

  deletePaymentMethod(id: string): Promise<void> {
    return this.session
      .request(`/checkout/paymentmethod/${encodeURIComponent(id)}`, {
        method: "DELETE",
      })
      .then(() => undefined);
  }

  cancelSubscription(): Promise<void> {
    return this.session
      .request("/checkout/unsubscribe", { method: "DELETE" })
      .then(() => undefined);
  }

  fetchTaxIds(): Promise<TaxId[]> {
    const path = "/checkout/tax-id";
    return this.session
      .request(path)
      .then(
        (body) =>
          UpdateCheckoutTaxIDResponseDataFromJSON(dataOf(body, path)).taxIds,
      );
  }

  updateTaxId(taxId: TaxIdInput): Promise<TaxId[]> {
    const path = "/checkout/tax-id";
    return this.session
      .request(path, {
        method: "POST",
        body: { tax_id: { type: taxId.type, value: taxId.value } },
      })
      .then(
        (body) =>
          UpdateCheckoutTaxIDResponseDataFromJSON(dataOf(body, path)).taxIds,
      );
  }

  fetchFeatureUsage(): Promise<FeatureUsage[]> {
    const path = "/company/usage";
    // No entitlements is a 200 with an empty list. A 404 is the account
    // being off the flag, and stays the error it is.
    return this.session.request(path).then((body) => {
      if (body === null || typeof body !== "object" || !("data" in body)) {
        throw new Error(`Malformed response from ${path}`);
      }
      const data = (body as { data: unknown }).data as {
        features?: unknown;
      } | null;
      if (data == null || data.features == null) {
        return [];
      }
      return GetCompanyFeatureUsageResponseFromJSON(body).data.features;
    });
  }

  fetchCompany(): Promise<Company> {
    const path = "/company";
    // The endpoint always returns a company, so a null `data` is malformed.
    // A 404 is the account being off the flag, and stays the error it is.
    return this.session.request(path).then((body) => {
      if (
        body === null ||
        typeof body !== "object" ||
        !("data" in body) ||
        (body as { data: unknown }).data == null
      ) {
        throw new Error(`Malformed response from ${path}`);
      }
      return GetCompanyResponseFromJSON(body).data;
    });
  }

  fetchCreditBalances(): Promise<CreditBalanceEntry[]> {
    const path = "/company/credits";
    // No credits is a 200 with an empty list; a 404 means the account is off
    // the flag, and stays an error.
    return this.session.request(path).then((body) => {
      if (body === null || typeof body !== "object" || !("data" in body)) {
        throw new Error(`Malformed response from ${path}`);
      }
      const data = (body as { data: unknown }).data as {
        balances?: unknown;
      } | null;
      if (data == null || data.balances == null) {
        return [];
      }
      return GetCompanyCreditBalancesResponseFromJSON(body).data.balances;
    });
  }

  updateCreditOverdraft(
    creditId: string,
    update: CreditOverdraftUpdate,
  ): Promise<void> {
    return this.session
      .request(`/company/credits/${encodeURIComponent(creditId)}/overdraft`, {
        method: "PUT",
        body: {
          ...(update.overdraftLimit !== undefined && {
            overdraft_limit: update.overdraftLimit,
          }),
          ...(update.postpaidEnabled !== undefined && {
            postpaid_enabled: update.postpaidEnabled,
          }),
        },
      })
      .then(() => undefined);
  }

  resetCreditOverdraft(creditId: string): Promise<void> {
    return this.session
      .request(`/company/credits/${encodeURIComponent(creditId)}/overdraft`, {
        method: "DELETE",
      })
      .then(() => undefined);
  }

  fetchCreditLedger(params: CreditLedgerRequest): Promise<CreditLedgerPage> {
    const query = new URLSearchParams({
      limit: String(Math.min(params.limit, INVOICE_MAX_PAGE_SIZE)),
    });
    if (params.cursor !== undefined) {
      query.set("cursor", params.cursor);
    }
    for (const credit of params.credits ?? []) {
      query.append("credit_ids", credit);
    }
    if (params.includeGrants !== undefined) {
      query.set("include_grants", String(params.includeGrants));
    }
    const path = `/company/credits/ledger?${query}`;
    return this.session.request(path).then((body) => {
      if (body === null || typeof body !== "object" || !("data" in body)) {
        throw new Error(`Malformed response from ${path}`);
      }
      // As for invoices: the generated decoder throws on a null list where
      // no activity is the right answer.
      const data = (body as { data: unknown }).data as {
        entries?: unknown;
      } | null;
      if (data == null || data.entries == null) {
        return { entries: [] };
      }
      const { entries, nextCursor } =
        GetCompanyCreditLedgerResponseFromJSON(body).data;
      return nextCursor == null ? { entries } : { entries, nextCursor };
    });
  }

  fetchCreditUserUsage(
    params: CreditUserUsageRequest,
  ): Promise<CreditUserUsage> {
    const query = new URLSearchParams();
    if (params.limit !== undefined) {
      query.set("limit", String(params.limit));
    }
    if (params.offset !== undefined) {
      query.set("offset", String(params.offset));
    }
    const search = query.toString();
    const path = `/company/credits/${encodeURIComponent(params.creditId)}/users${search === "" ? "" : `?${search}`}`;
    // A credit the company has no claim to is a 404; a plan credit with no
    // live grant is an empty breakdown.
    return this.session.request(path).then((body) => {
      if (body === null || typeof body !== "object" || !("data" in body)) {
        throw new Error(`Malformed response from ${path}`);
      }
      return GetCompanyCreditUserUsageResponseFromJSON(body).data;
    });
  }

  fetchCreditUsageHistory(
    params: CreditUsageHistoryRequest,
  ): Promise<CreditUsageHistory> {
    const path = `/company/credits/${encodeURIComponent(params.creditId)}/history${periodQuery(params.period)}`;
    // A credit the environment has no record of is a 404.
    return this.session.request(path).then((body) => {
      if (body === null || typeof body !== "object" || !("data" in body)) {
        throw new Error(`Malformed response from ${path}`);
      }
      return GetCompanyCreditUsageHistoryResponseFromJSON(body).data;
    });
  }

  fetchFeatureUsageHistory(
    params: FeatureUsageHistoryRequest,
  ): Promise<FeatureUsageHistory> {
    const path = `/company/usage/${encodeURIComponent(params.featureId)}/history${periodQuery(params.period)}`;
    // As for the users breakdown: a feature the company has no event-based
    // entitlement to is a 404.
    return this.session.request(path).then((body) => {
      if (body === null || typeof body !== "object" || !("data" in body)) {
        throw new Error(`Malformed response from ${path}`);
      }
      return GetCompanyFeatureUsageHistoryResponseFromJSON(body).data;
    });
  }

  fetchSpendPolicies(): Promise<SpendPolicy[]> {
    const path = "/company/credits/spend-policies";
    return this.session.request(path).then((body) => {
      if (body === null || typeof body !== "object" || !("data" in body)) {
        throw new Error(`Malformed response from ${path}`);
      }
      // As for invoices: the generated decoder throws on a null list where
      // no policies is the right answer.
      if ((body as { data: unknown }).data == null) {
        return [];
      }
      return ListCompanySpendPoliciesResponseFromJSON(body).data;
    });
  }

  // Writes answer with the bare policy, without usage or names; callers
  // refetch the list rather than splice a partial row into it.
  createSpendPolicy(input: SpendPolicyInput): Promise<void> {
    return this.session
      .request("/company/credits/spend-policies", {
        method: "POST",
        body: {
          billing_credit_id: input.creditId,
          ...(input.userId === undefined ? {} : { user_id: input.userId }),
          ...spendPolicyCapBody(input),
        },
      })
      .then(() => undefined);
  }

  updateSpendPolicy(id: string, changes: SpendPolicyChanges): Promise<void> {
    return this.session
      .request(`/company/credits/spend-policies/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: spendPolicyCapBody(changes),
      })
      .then(() => undefined);
  }

  deleteSpendPolicy(id: string): Promise<void> {
    return this.session
      .request(`/company/credits/spend-policies/${encodeURIComponent(id)}`, {
        method: "DELETE",
      })
      .then(() => undefined);
  }

  fetchFeatureUserUsage(
    params: FeatureUserUsageRequest,
  ): Promise<FeatureUserUsage> {
    const query = new URLSearchParams();
    if (params.limit !== undefined) {
      query.set("limit", String(params.limit));
    }
    if (params.offset !== undefined) {
      query.set("offset", String(params.offset));
    }
    const search = query.toString();
    const path = `/company/usage/${encodeURIComponent(params.featureId)}/users${search === "" ? "" : `?${search}`}`;
    // A feature the company has no event-based entitlement to is a 404:
    // there is no breakdown for it to read.
    return this.session.request(path).then((body) => {
      if (body === null || typeof body !== "object" || !("data" in body)) {
        throw new Error(`Malformed response from ${path}`);
      }
      return GetCompanyFeatureUserUsageResponseFromJSON(body).data;
    });
  }
}

export interface BillingPrefetchOptions {
  /**
   * The resources the page renders, and no default: each one is a request
   * on the server — the upcoming invoice is a live provider preview — and
   * the list grows with every element, so a page names what it needs rather
   * than paying for everything.
   */
  names: BillingResourceName[];
  /** The invoice query to prefetch for; the element must ask the same one. */
  invoices?: InvoiceQuery;
  /** The credit ledger query to prefetch for; the element must ask the same one. */
  creditLedger?: CreditLedgerQuery;
  /**
   * The catalog to prefetch, as `catalog` or `publicCatalog`; the element
   * must ask the same one.
   */
  catalog?: CatalogQuery;
}

/**
 * Server prefetch for a provider's `initialData`. A resource that fails is
 * left out rather than thrown, so one of them cannot block a page.
 */
export async function fetchBillingData(
  client: BillingClient,
  options: BillingPrefetchOptions,
): Promise<BillingData> {
  const wanted = options.names;
  const data: BillingData = {};
  // Normalized as the store normalizes what an element asks, so that a
  // prefetch for a non-default query is claimed rather than fetched again.
  const invoices =
    options.invoices === undefined
      ? undefined
      : normalizeInvoiceQuery(options.invoices);
  const creditLedger =
    options.creditLedger === undefined
      ? undefined
      : normalizeCreditLedgerQuery(options.creditLedger);
  const catalog =
    options.catalog === undefined
      ? undefined
      : normalizeCatalogQuery(options.catalog);
  if (
    invoices !== undefined ||
    creditLedger !== undefined ||
    catalog !== undefined
  ) {
    data.params = {
      ...(invoices === undefined ? {} : { invoices }),
      ...(creditLedger === undefined ? {} : { creditLedger }),
      ...(catalog === undefined ? {} : { catalog, publicCatalog: catalog }),
    };
  }
  // A page rendered before its auth resolves hands these rows to whichever
  // session turns up; it has to be the one they were fetched for.
  data.sessionKey = client.sessionKey;
  await Promise.all(
    wanted.map(async (name) => {
      try {
        switch (name) {
          case "catalog": {
            data.catalog = await client.fetchCatalog(catalog ?? {});
            break;
          }
          case "publicCatalog": {
            data.publicCatalog = await client.fetchPublicCatalog(catalog ?? {});
            break;
          }
          case "invoices": {
            const page = await client.fetchInvoices({
              ...(invoices ?? {}),
              limit: INVOICE_PAGE_SIZE,
              offset: 0,
            });
            data.invoices = {
              invoices: page.invoices,
              count: page.count,
              // Two queries on the server: a count that outran the rows
              // would seed a page that pages nothing.
              hasMore:
                page.invoices.length > 0 && page.invoices.length < page.count,
            };
            break;
          }
          case "upcomingInvoice": {
            // `null` is an answer, and seeding it is what spares the page a
            // request the prefetch has already made.
            data.upcomingInvoice = await client.fetchUpcomingInvoice();
            break;
          }
          case "paymentMethods": {
            data.paymentMethods = await client.fetchPaymentMethods();
            break;
          }
          case "featureUsage": {
            data.featureUsage = await client.fetchFeatureUsage();
            break;
          }
          case "creditBalances": {
            data.creditBalances = await client.fetchCreditBalances();
            break;
          }
          case "creditLedger": {
            data.creditLedger = await client.fetchCreditLedger({
              ...(creditLedger ?? {}),
              limit: CREDIT_LEDGER_PAGE_SIZE,
            });
            break;
          }
          case "spendPolicies": {
            data.spendPolicies = await client.fetchSpendPolicies();
            break;
          }
          case "company": {
            data.company = await client.fetchCompany();
            break;
          }
          case "taxIds": {
            data.taxIds = await client.fetchTaxIds();
            break;
          }
        }
      } catch {
        // left out
      }
    }),
  );
  return data;
}
