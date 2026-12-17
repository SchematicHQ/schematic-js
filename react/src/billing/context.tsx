import React, { createContext, useContext, useMemo } from "react";

import { SchematicI18nProvider, type SchematicI18nConfig } from "../i18n";

import type {
  BillingData,
  BillingResourceName,
  BillingResourceParams,
  BillingResources,
  CatalogView,
  Checkout,
  CheckoutResult,
  CheckoutSelections,
  CheckoutWrite,
  CreditLedgerQuery,
  CreditOverdraftUpdate,
  CreditUsageHistory,
  CreditUserUsage,
  FeatureUsageHistory,
  FeatureUserUsage,
  InvoiceQuery,
  ResourceState,
  SetupIntent,
  SpendPolicyChanges,
  SpendPolicyInput,
  TaxIdInput,
  UsageHistoryPeriod,
} from "./contract";
import type { SessionEvent } from "./client";

export interface ResourceHandle<T> extends ResourceState<T> {
  refetch: () => void;
}

/** Which catalog `useCatalog` reads: `catalog` or `publicCatalog`. */
export type CatalogSource = CatalogView["source"];

/**
 * The writes a source can carry out. Each rejects with the failure; a source
 * that reads only (a prefetch with no client) leaves the object off, and the
 * hooks reject every write with `BILLING_ACTION_UNAVAILABLE_MESSAGE`.
 */
export interface BillingActions {
  /** Makes `externalId` the default payment method and reloads the list. */
  setDefaultPaymentMethod(externalId: string): Promise<void>;
  /** Saves `externalId` without making it the default and reloads the list. */
  savePaymentMethod(externalId: string): Promise<void>;
  /** Removes payment method `id` and reloads the list. */
  removePaymentMethod(id: string): Promise<void>;
  /** Mints a new setup intent every call; nothing is cached. */
  createSetupIntent(): Promise<SetupIntent>;
  /** The current hosted URL for invoice `id`; nothing is cached. */
  fetchInvoiceLink(id: string): Promise<string>;
  /** Adds a spend policy and reloads the list. */
  createSpendPolicy(input: SpendPolicyInput): Promise<void>;
  /** Changes spend policy `id`'s cap and reloads as `createSpendPolicy` does. */
  updateSpendPolicy(id: string, changes: SpendPolicyChanges): Promise<void>;
  /** Removes spend policy `id` and reloads as `createSpendPolicy` does. */
  removeSpendPolicy(id: string): Promise<void>;
  /** Cancels the subscription at period end and reloads what that changes. */
  unsubscribe(): Promise<void>;
  /** Sets the company's tax ID and takes the list it answers with. */
  updateTaxId(taxId: TaxIdInput): Promise<void>;
  /** Sets the company's own overage limit for a credit and reloads the balances. */
  updateCreditOverdraft(
    creditId: string,
    update: CreditOverdraftUpdate,
  ): Promise<void>;
  /** Clears the company's own overage limit for a credit and reloads the balances. */
  resetCreditOverdraft(creditId: string): Promise<void>;
  /** Opens a checkout; the store holds nothing of it, `useCheckout` does. */
  createCheckout(selections: CheckoutSelections): Promise<CheckoutWrite>;
  getCheckout(id: string): Promise<Checkout>;
  updateCheckout(
    id: string,
    version: number,
    selections: CheckoutSelections,
  ): Promise<CheckoutWrite>;
  finalizeCheckout(
    id: string,
    version: number,
    options?: { sessionId?: string },
  ): Promise<CheckoutResult>;
}

/**
 * The seam between the hooks and whatever supplies data: the provider's
 * store, a server prefetch, or fixtures.
 */
export interface BillingDataSource {
  /**
   * Sources that hold one value per resource (fixtures, prefetch) serve it
   * for every parameter set.
   */
  subscribe<K extends BillingResourceName>(
    name: K,
    params: BillingResourceParams[K],
    listener: () => void,
  ): () => void;
  handle<K extends BillingResourceName>(
    name: K,
    params: BillingResourceParams[K],
  ): ResourceHandle<BillingResources[K]>;
  /**
   * One feature's usage by user. Keyed by feature, so it sits beside the
   * named resources rather than among them: a source that holds one value
   * per name has no slot for it.
   */
  subscribeFeatureUserUsage(
    featureId: string,
    listener: () => void,
  ): () => void;
  featureUserUsage(featureId: string): ResourceHandle<FeatureUserUsage>;
  /** One credit's consumption by user, keyed like `featureUserUsage`. */
  subscribeCreditUserUsage(creditId: string, listener: () => void): () => void;
  creditUserUsage(creditId: string): ResourceHandle<CreditUserUsage>;
  /** One credit's history by day over `period`, keyed like `featureUserUsage`. */
  subscribeCreditUsageHistory(
    creditId: string,
    period: UsageHistoryPeriod,
    listener: () => void,
  ): () => void;
  creditUsageHistory(
    creditId: string,
    period: UsageHistoryPeriod,
  ): ResourceHandle<CreditUsageHistory>;
  /** One feature's usage by day over `period`, keyed like `featureUserUsage`. */
  subscribeFeatureUsageHistory(
    featureId: string,
    period: UsageHistoryPeriod,
    listener: () => void,
  ): () => void;
  featureUsageHistory(
    featureId: string,
    period: UsageHistoryPeriod,
  ): ResourceHandle<FeatureUsageHistory>;
  /** Never rejects: a failure lands on the resource's `error`. */
  loadMoreInvoices: (query: InvoiceQuery) => Promise<void>;
  /** Never rejects, as `loadMoreInvoices`. */
  loadMoreCreditLedger: (query: CreditLedgerQuery) => Promise<void>;
  invalidateAll: () => void;
  /** Absent on a source that only reads. */
  actions?: BillingActions;
  /**
   * The session changing under the source, for state kept outside the store
   * — a checkout in progress belongs to the session it was opened in. Absent
   * on a source whose session never changes.
   */
  onSessionChange?: (listener: (event: SessionEvent) => void) => () => void;
  /**
   * Which catalog a reader sees now; it changes only with the session, so
   * `onSessionChange` says when to ask again. Absent, the company's view.
   */
  catalogSource?: () => CatalogSource;
  /**
   * Whether the overage limit can be saved and reset. Absent, it can when
   * the source has `actions`.
   */
  canWriteOverdraft?: () => boolean;
}

/**
 * For a source over plain data: the public catalog where only that was
 * given, so a fixture for a page nobody has signed in to renders as one.
 */
export function catalogSourceOf(data: BillingData): CatalogSource {
  return data.catalog === undefined && data.publicCatalog !== undefined
    ? "public"
    : "company";
}

export const BillingDataContext = createContext<BillingDataSource | undefined>(
  undefined,
);

export const MISSING_BILLING_SOURCE_MESSAGE =
  "Schematic billing hooks need a SchematicProvider with a session, billingClient, or initialData, or a BillingDataProvider.";

const missingSourceError = new Error(MISSING_BILLING_SOURCE_MESSAGE);

export const BILLING_ACTION_UNAVAILABLE_MESSAGE = (
  name: keyof BillingActions,
): string =>
  `Schematic billing action ${name} is not available: the provider only reads. Writes need a SchematicProvider with a session or billingClient, or a BillingDataProvider given \`actions\`.`;

const ACTION_NAMES: readonly (keyof BillingActions)[] = [
  "setDefaultPaymentMethod",
  "savePaymentMethod",
  "removePaymentMethod",
  "createSetupIntent",
  "fetchInvoiceLink",
  "createSpendPolicy",
  "updateSpendPolicy",
  "removeSpendPolicy",
  "unsubscribe",
  "updateTaxId",
  "updateCreditOverdraft",
  "resetCreditOverdraft",
  "createCheckout",
  "getCheckout",
  "updateCheckout",
  "finalizeCheckout",
];

/** Every action rejects with `reason(name)`; `given` overrides per action. */
function rejectingActions(
  reason: (name: keyof BillingActions) => Error,
  given: Partial<BillingActions> = {},
): BillingActions {
  const actions: Partial<Record<keyof BillingActions, unknown>> = {};
  for (const name of ACTION_NAMES) {
    actions[name] =
      given[name] ?? ((): Promise<never> => Promise.reject(reason(name)));
  }
  return actions as BillingActions;
}

const unavailableActions = rejectingActions(
  (name) => new Error(BILLING_ACTION_UNAVAILABLE_MESSAGE(name)),
);

/** The source's actions, or ones that reject saying the source cannot write. */
export function actionsOf(source: BillingDataSource): BillingActions {
  return source.actions ?? unavailableActions;
}

// `useSyncExternalStore` requires `getSnapshot` to return the same reference
// while nothing changed, so every source hands out cached handles.
const missingHandle: ResourceHandle<never> = {
  data: undefined,
  error: missingSourceError,
  isPending: false,
  refetch: () => {},
};

/**
 * Used outside any provider: every resource fails with the missing-source
 * error, so the misconfiguration arrives through the same channel as any
 * other failure instead of throwing.
 */
export const missingBillingSource: BillingDataSource = {
  subscribe: () => () => {},
  handle: () => missingHandle,
  subscribeFeatureUserUsage: () => () => {},
  featureUserUsage: () => missingHandle,
  subscribeCreditUserUsage: () => () => {},
  creditUserUsage: () => missingHandle,
  subscribeCreditUsageHistory: () => () => {},
  creditUsageHistory: () => missingHandle,
  subscribeFeatureUsageHistory: () => () => {},
  featureUsageHistory: () => missingHandle,
  loadMoreInvoices: () => Promise.resolve(),
  loadMoreCreditLedger: () => Promise.resolve(),
  invalidateAll: () => {},
  // The same error a read reports, so a write outside any provider names
  // the misconfiguration rather than a source that only reads.
  actions: rejectingActions(() => missingSourceError),
  canWriteOverdraft: () => false,
};

export function useBillingDataSource(): BillingDataSource {
  return useContext(BillingDataContext) ?? missingBillingSource;
}

/** Per-resource status overrides, for fixtures that simulate loading and failure. */
export type BillingDataStatus = {
  [K in BillingResourceName]?: {
    isPending?: boolean;
    error?: Error;
  };
};

interface BillingDataProviderDataProps {
  /** A missing key reports as pending. */
  data: BillingData;
  /** Usage by user, by feature id; a feature left out reports as pending. */
  featureUserUsage?: Record<string, FeatureUserUsage>;
  /** Consumption by user, by credit id; a credit left out reports as pending. */
  creditUserUsage?: Record<string, CreditUserUsage>;
  /**
   * History by credit id: one answer for every period, or one per period
   * (`billing`, `30d`, `7d`). A credit or period left out reports as pending.
   */
  creditUsageHistory?: Record<string, UsageHistoryFixture<CreditUsageHistory>>;
  /** As `creditUsageHistory`, by feature id. */
  featureUsageHistory?: Record<
    string,
    UsageHistoryFixture<FeatureUsageHistory>
  >;
  /** Simulated loading / failure per resource; wins over `data`. */
  status?: BillingDataStatus;
  onRefetch?: (name: BillingResourceName) => void;
  onLoadMoreInvoices?: (query: InvoiceQuery) => void;
  onLoadMoreCreditLedger?: (query: CreditLedgerQuery) => void;
  /**
   * What the write hooks call. Each rejects on its own; an action left out
   * rejects with `BILLING_ACTION_UNAVAILABLE_MESSAGE`. Nothing here touches
   * `data`: a fixture that wants the list to change after a write hands in
   * new `data`.
   */
  actions?: Partial<BillingActions>;
  children?: React.ReactNode;
}

/**
 * Feeds the billing hooks from plain data with no fetching: fixtures,
 * stories, tests, or a fully prefetched page. The i18n props configure a
 * `SchematicI18nProvider` around the children and never touch the data seam.
 */
export type BillingDataProviderProps = BillingDataProviderDataProps &
  SchematicI18nConfig;

/** One history for every period, or one per period. */
export type UsageHistoryFixture<T> = T | Partial<Record<UsageHistoryPeriod, T>>;

function forPeriod<T extends object>(
  fixture: T | Partial<Record<UsageHistoryPeriod, T>> | undefined,
  period: UsageHistoryPeriod,
): T | undefined {
  if (fixture === undefined) {
    return undefined;
  }
  return "days" in fixture
    ? (fixture as T)
    : (fixture as Partial<Record<UsageHistoryPeriod, T>>)[period];
}

// One handle per key, so a hook reading the same fixture twice gets the same
// object and useSyncExternalStore sees no change.
function fixtureHandle<T>(
  handles: Map<string, ResourceHandle<T>>,
  key: string,
  value: T | undefined,
): ResourceHandle<T> {
  const cached = handles.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const handle = {
    data: value,
    error: undefined,
    isPending: value === undefined,
    refetch: () => {},
  };
  handles.set(key, handle);
  return handle;
}

export function BillingDataProvider({
  actions,
  children,
  creditUsageHistory,
  creditUserUsage,
  data,
  featureUsageHistory,
  featureUserUsage,
  locale,
  onLoadMoreCreditLedger,
  onLoadMoreInvoices,
  onMissingString,
  onRefetch,
  status,
  strings,
  translate,
}: BillingDataProviderProps) {
  const source = useMemo<BillingDataSource>(() => {
    const handles = new Map<BillingResourceName, ResourceHandle<unknown>>();
    const userUsageHandles = new Map<
      string,
      ResourceHandle<FeatureUserUsage>
    >();
    const creditUsageHandles = new Map<
      string,
      ResourceHandle<CreditUserUsage>
    >();
    const creditHistoryHandles = new Map<
      string,
      ResourceHandle<CreditUsageHistory>
    >();
    const featureHistoryHandles = new Map<
      string,
      ResourceHandle<FeatureUsageHistory>
    >();
    return {
      actions: rejectingActions(
        (name) => new Error(BILLING_ACTION_UNAVAILABLE_MESSAGE(name)),
        actions,
      ),
      canWriteOverdraft: () =>
        actions?.updateCreditOverdraft !== undefined &&
        actions.resetCreditOverdraft !== undefined,
      subscribe: () => () => {},
      handle: (name) => {
        const cached = handles.get(name);
        if (cached !== undefined) {
          return cached as never;
        }
        const value = data[name];
        const override = status?.[name];
        const handle = {
          data: value,
          error: override?.error,
          isPending: override?.isPending ?? value === undefined,
          refetch: () => onRefetch?.(name),
        };
        handles.set(name, handle);
        return handle as never;
      },
      subscribeFeatureUserUsage: () => () => {},
      featureUserUsage: (featureId) => {
        const cached = userUsageHandles.get(featureId);
        if (cached !== undefined) {
          return cached;
        }
        const value = featureUserUsage?.[featureId];
        const handle = {
          data: value,
          error: undefined,
          isPending: value === undefined,
          refetch: () => {},
        };
        userUsageHandles.set(featureId, handle);
        return handle;
      },
      subscribeCreditUserUsage: () => () => {},
      creditUserUsage: (creditId) => {
        const cached = creditUsageHandles.get(creditId);
        if (cached !== undefined) {
          return cached;
        }
        const value = creditUserUsage?.[creditId];
        const handle = {
          data: value,
          error: undefined,
          isPending: value === undefined,
          refetch: () => {},
        };
        creditUsageHandles.set(creditId, handle);
        return handle;
      },
      subscribeCreditUsageHistory: () => () => {},
      creditUsageHistory: (creditId, period) =>
        fixtureHandle(
          creditHistoryHandles,
          `${creditId}:${period}`,
          forPeriod(creditUsageHistory?.[creditId], period),
        ),
      subscribeFeatureUsageHistory: () => () => {},
      featureUsageHistory: (featureId, period) =>
        fixtureHandle(
          featureHistoryHandles,
          `${featureId}:${period}`,
          forPeriod(featureUsageHistory?.[featureId], period),
        ),
      loadMoreInvoices: (query) => {
        onLoadMoreInvoices?.(query);
        return Promise.resolve();
      },
      loadMoreCreditLedger: (query) => {
        onLoadMoreCreditLedger?.(query);
        return Promise.resolve();
      },
      invalidateAll: () => {},
      catalogSource: () => catalogSourceOf(data),
    };
  }, [
    actions,
    creditUsageHistory,
    creditUserUsage,
    data,
    featureUsageHistory,
    featureUserUsage,
    onLoadMoreCreditLedger,
    onLoadMoreInvoices,
    onRefetch,
    status,
  ]);

  return (
    <BillingDataContext.Provider value={source}>
      <SchematicI18nProvider
        locale={locale}
        strings={strings}
        translate={translate}
        onMissingString={onMissingString}
      >
        {children}
      </SchematicI18nProvider>
    </BillingDataContext.Provider>
  );
}
