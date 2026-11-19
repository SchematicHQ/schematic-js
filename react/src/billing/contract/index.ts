/**
 * The billing contract lives in schematic-js. This package serves the slice
 * of it that has hooks here, and names that slice below rather than taking
 * the whole contract: schematic-js may already describe a resource or a
 * client method this release does not read, and typing the store by the
 * whole would make each addition there a compile error here, so that taking
 * a newer schematic-js meant adopting whatever it added. A resource joins
 * this list with the hook that reads it. The catalog (the company's view and
 * the public one), invoices, upcoming-invoice, payment-methods,
 * feature-usage, credits, credit-ledger, usage-history, company and tax-ID
 * slices so far; the rest of the contract ships with its elements.
 */
import {
  normalizeCatalogQuery as normalizeCatalog,
  normalizeCreditLedgerQuery as normalizeCreditLedger,
  normalizeInvoiceQuery as normalize,
} from "@schematichq/schematic-js";

import type {
  BillingClient as ContractClient,
  BillingResourceParams as ContractResourceParams,
  BillingResources as ContractResources,
  CatalogQuery,
  CreditLedgerQuery,
  CreditUsageHistory,
  FeatureUsageHistory,
  InvoiceQuery,
  UsageHistoryPeriod,
} from "@schematichq/schematic-js";

export {
  BillingCreditGrantReason,
  BillingCreditGrantZeroedOutReason,
  CheckoutDraft,
  CheckoutProblemCode,
  CheckoutStatus,
  checkoutProblemsOf,
  CreditEventType,
  CreditLedgerEntryKind,
  CreditOverdraftLimitSource,
  CreditUsageReason,
  DEFAULT_CATALOG_QUERY,
  DEFAULT_CREDIT_LEDGER_QUERY,
  DEFAULT_INVOICE_QUERY,
  InvoiceStatus,
  SINGLETON,
  UsageHistoryPeriod,
  type BillingData,
  type Catalog,
  type CatalogAutoTopup,
  type CatalogCheckoutField,
  type CatalogCreditBundle,
  type CatalogCustomCreditAmount,
  type CatalogEntitlement,
  type CatalogPlan,
  type CatalogQuery,
  type CatalogView,
  type Checkout,
  type CheckoutDraftState,
  type CheckoutPriceSnapshot,
  type CheckoutProblem,
  type CheckoutResult,
  type CheckoutSelections,
  type CheckoutTransport,
  type CheckoutWrite,
  type Company,
  type CompanyPlan,
  type CompanySubscription,
  type CreditAutoTopup,
  type CreditBalanceEntry,
  type CreditComposition,
  type CreditGrant,
  type CreditLedgerEntry,
  type CreditLedgerPage,
  type CreditLedgerQuery,
  type CreditOverdraft,
  type CreditOverdraftUpdate,
  type CreditUsageHistory,
  type CreditUsageHistoryDay,
  type CreditUsageHistoryEvent,
  type CreditUsageHistoryFeature,
  type CreditUserUsage,
  type CreditUserUsageRow,
  type CustomPlanBilling,
  type FeatureUsage,
  type FeatureUsageHistory,
  type FeatureUsageHistoryDay,
  type FeatureUserUsage,
  type Invoice,
  type InvoicePage,
  type Discount,
  type InvoiceQuery,
  type MeteredPrice,
  type PaymentMethod,
  type PerLicenseCreditGrant,
  type PublicCatalog,
  type PublicCatalogPlan,
  type ResourceState,
  type ScheduledDowngrade,
  type SetupIntent,
  type TaxId,
  type TaxIdInput,
  type UpcomingInvoice,
  type UserUsage,
} from "@schematichq/schematic-js";

/** The resources this package serves; a key of schematic-js's contract. */
export type BillingResourceName =
  | "catalog"
  | "publicCatalog"
  | "invoices"
  | "upcomingInvoice"
  | "paymentMethods"
  | "featureUsage"
  | "creditBalances"
  | "creditLedger"
  | "company"
  | "taxIds";
export type BillingResources = Pick<ContractResources, BillingResourceName>;
export type BillingResourceParams = Pick<
  ContractResourceParams,
  BillingResourceName
>;

/**
 * What `BillingProvider` asks of its client: the session it reads under, the
 * fetch behind each resource above, and the payment-method and checkout
 * actions the hooks expose. schematic-js's `SchematicBillingClient`
 * satisfies it, and so does a host's own client that implements only this
 * much. Named apart from schematic-js's `BillingClient`, which is the whole
 * interface; this is the part the hooks here call.
 */
export type BillingProviderClient = Pick<
  ContractClient,
  | "sessionStatus"
  | "sessionKey"
  | "setSession"
  | "onSessionChange"
  | "fetchCatalog"
  | "createCheckout"
  | "getCheckout"
  | "updateCheckout"
  | "finalizeCheckout"
  | "fetchInvoices"
  | "fetchUpcomingInvoice"
  | "fetchPaymentMethods"
  | "createSetupIntent"
  | "updatePaymentMethod"
  | "deletePaymentMethod"
  | "fetchFeatureUsage"
  | "fetchFeatureUsageHistory"
  | "fetchFeatureUserUsage"
  | "fetchCreditBalances"
  | "fetchCreditLedger"
  | "fetchCreditUsageHistory"
  | "fetchCreditUserUsage"
  | "fetchCompany"
  | "cancelSubscription"
  | "fetchTaxIds"
  | "updateTaxId"
> & {
  // schematic-js 1.22.1 types this with one argument. Drop the member once
  // the dependency is on a release whose `updatePaymentMethod` takes options.
  updatePaymentMethod(
    externalId: string,
    options?: { makeDefault?: boolean },
  ): Promise<void>;
} &
  // Optional, so a host's client written before the public catalog still
  // satisfies this; without them, a reader with no session gets nothing.
  // `fetchInvoiceLink` likewise: without it, an invoice opens at the URL
  // it was listed with. Without the overdraft writes, the overage limit
  // reads but cannot be changed.
  Partial<
    Pick<
      ContractClient,
      | "fetchPublicCatalog"
      | "hasPublishableKey"
      | "fetchInvoiceLink"
      | "updateCreditOverdraft"
      | "resetCreditOverdraft"
    >
  >;

/**
 * Keeps only the fields the request reads. The store keys a row set by the
 * query's shape, so a field the API never sees would key a row set of its
 * own, and a varying one a row set per render. schematic-js's normalizer
 * passes unknown fields through; this export shadows it on purpose.
 */
export function normalizeInvoiceQuery(query: InvoiceQuery): InvoiceQuery {
  return normalize(query).includePending === true
    ? { includePending: true }
    : {};
}

/** As `normalizeInvoiceQuery`: only the catalog id keys a catalog. */
export function normalizeCatalogQuery(query: CatalogQuery): CatalogQuery {
  const { catalogId } = normalizeCatalog(query);
  return catalogId === undefined ? {} : { catalogId };
}

/** As `normalizeInvoiceQuery`: only the credits and `includeGrants` key a ledger. */
export function normalizeCreditLedgerQuery(
  query: CreditLedgerQuery,
): CreditLedgerQuery {
  const { credits, includeGrants } = normalizeCreditLedger(query);
  return {
    ...(credits === undefined ? {} : { credits }),
    ...(includeGrants === undefined ? {} : { includeGrants }),
  };
}

/** One credit's or one feature's history by day; `billing` when `period` is omitted. */
export type UsageHistoryParams =
  | { credit: string; feature?: never; period?: UsageHistoryPeriod }
  | { feature: string; credit?: never; period?: UsageHistoryPeriod };

export type UsageHistory = CreditUsageHistory | FeatureUsageHistory;

/** As `normalizeInvoiceQuery`: `{ credit }` and `{ credit, period: "billing" }` are one history. */
export function normalizeUsageHistoryParams(
  params: UsageHistoryParams,
): UsageHistoryParams {
  const period = params.period ?? "billing";
  return params.credit !== undefined
    ? { credit: params.credit, period }
    : { feature: params.feature, period };
}
