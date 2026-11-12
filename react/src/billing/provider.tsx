import React, { useEffect, useMemo, useRef } from "react";

import { sessionKey } from "@schematichq/schematic-js";

import { SchematicI18nProvider, type SchematicI18nConfig } from "../i18n";

import { BillingStore, type SessionInput } from "./client";
import {
  BillingDataContext,
  catalogSourceOf,
  type BillingDataSource,
  type ResourceHandle,
} from "./context";
import type {
  BillingData,
  BillingProviderClient,
  BillingResourceName,
  BillingResourceParams,
  BillingResources,
  CreditUserUsage,
  CreditUsageHistory,
  FeatureUsageHistory,
  FeatureUserUsage,
  ResourceState,
} from "./contract";
import type { Resource } from "./store";

interface BillingProviderDataProps {
  /**
   * Required: this provider does not build one, and without it every hook
   * reports the missing-source error and `session` has nowhere to go.
   * `SchematicProvider` constructs one from its publishable key and renders
   * this underneath, which is the usual path.
   */
  billingClient?: BillingProviderClient;
  /**
   * Read once, at mount. A prefetch stamped with its session paints on the
   * first render only if `session` is stated on that render; under
   * `undefined` it is held until the session starts. On a server-rendered
   * page, state the pair on the first client render — `token` may be an
   * async provider — or hydration will not match.
   */
  initialData?: BillingData;
  /**
   * Who is being read, and the credential for it: `{ company, user?, token }`
   * while someone is signed in, `null` when nobody is, and `undefined` while
   * the host is still finding out.
   *
   * The (company, user) pair is the identity, so a token that rotates — a
   * provider called again, a closure rebuilt on a render — is the same
   * session and keeps what is loaded, while another pair drops it.
   * `undefined` states nothing, which is what an auth resolving
   * asynchronously renders first.
   */
  session?: SessionInput;
  children?: React.ReactNode;
}

/**
 * The i18n props are forwarded to a `SchematicI18nProvider` and never reach
 * the data seam.
 */
export type BillingProviderProps = BillingProviderDataProps &
  SchematicI18nConfig;

/**
 * A client left over from an earlier mount and one another live provider is
 * reading look the same from here, so this names only what is observable.
 */
export const SESSION_REPLACED_MESSAGE =
  "BillingProvider is moving its billingClient from one session to another. A client holds one session: if another provider shares this client, each will keep installing its own and show the other's data. Give each provider its own client.";

/**
 * Provides the billing hooks from a `BillingStore` over a `BillingProviderClient`.
 * Rendered by `SchematicProvider`; usable on its own with a client.
 */
export function BillingProvider({
  billingClient,
  children,
  initialData,
  locale,
  onMissingString,
  session,
  strings,
  translate,
}: BillingProviderProps) {
  // The seed is read once: later prop changes never overwrite live data.
  const initialRef = useRef(initialData);

  // As stated, token included: the client absorbs a same-pair restatement,
  // and a stamp added here could only guess whose token the host minted.
  const install = () => {
    billingClient?.setSession?.(session);
  };

  // Two providers over one client overwrite each other's session. A warning,
  // not an error: a client kept across mounts trips the same check.
  useEffect(() => {
    const claim = billingClient?.sessionKey;
    if (
      claim !== undefined &&
      session !== null &&
      session !== undefined &&
      claim !== sessionKey(session)
    ) {
      console.warn(SESSION_REPLACED_MESSAGE);
    }
    // Only the state at mount is in question: a later change is this
    // provider's own session moving on.
  }, []);

  // Never during render: a client another store is listening to would reset
  // that store, and every subscriber, mid-render. Children subscribe before
  // this runs; the store holds them until `connect()` below.
  useEffect(install);

  // Only the first store that commits is seeded: one rebuilt for another
  // client would adopt rows the first has refetched past. Marked from an
  // effect because StrictMode runs the memo twice and keeps the second.
  const seedSpent = useRef(false);
  const store = useMemo(
    () =>
      billingClient === undefined
        ? undefined
        : new BillingStore(
            billingClient,
            seedSpent.current ? undefined : initialRef.current,
            {
              // What `install` is about to say, so a stamped prefetch is
              // judged now rather than after the effect.
              session,
            },
          ),
    // `session` is read only when the store is built: the client learns
    // later sessions through `install`, and the store through the client.
    [billingClient],
  );
  useEffect(() => {
    if (store !== undefined) {
      seedSpent.current = true;
    }
  }, [store]);

  // After `install`, so the store opens under the session this provider
  // stated. Armed and torn down together so StrictMode's remount leaves it
  // listening.
  useEffect(() => store?.connect(), [store]);

  const source = useMemo<BillingDataSource | undefined>(() => {
    if (store === undefined) {
      return initialRef.current === undefined
        ? undefined
        : staticSource(initialRef.current);
    }
    // `useSyncExternalStore` needs the same handle while nothing changed, and
    // a `Resource` replaces its snapshot object on every change, so snapshot
    // identity is the comparison. Weak, so an evicted resource takes its
    // handle with it; a bounded cache thrashes once keys outnumber its slots.
    const handles = new WeakMap<
      Resource<unknown>,
      { snapshot: ResourceState<unknown>; handle: ResourceHandle<unknown> }
    >();
    const handleOf = <T,>(resource: Resource<T>): ResourceHandle<T> => {
      const snapshot = resource.getSnapshot();
      const cached = handles.get(resource as Resource<unknown>);
      if (cached !== undefined && cached.snapshot === snapshot) {
        return cached.handle as ResourceHandle<T>;
      }
      const next: ResourceHandle<T> = {
        ...snapshot,
        refetch: () => void resource.refetch(),
      };
      handles.set(resource as Resource<unknown>, {
        snapshot,
        handle: next as ResourceHandle<unknown>,
      });
      return next;
    };
    const handle = <K extends BillingResourceName>(
      name: K,
      params: BillingResourceParams[K],
    ): ResourceHandle<BillingResources[K]> =>
      handleOf(store.resource(name).get(params));
    return {
      subscribe: (name, params, listener) =>
        store.resource(name).subscribe(params, listener),
      handle,
      subscribeFeatureUserUsage: (featureId, listener) =>
        store.featureUserUsage.subscribe({ featureId }, listener),
      featureUserUsage: (featureId) =>
        handleOf(store.featureUserUsage.get({ featureId })),
      subscribeCreditUserUsage: (creditId, listener) =>
        store.creditUserUsage.subscribe({ creditId }, listener),
      creditUserUsage: (creditId) =>
        handleOf(store.creditUserUsage.get({ creditId })),
      subscribeCreditUsageHistory: (creditId, period, listener) =>
        store.creditUsageHistory.subscribe({ creditId, period }, listener),
      creditUsageHistory: (creditId, period) =>
        handleOf(store.creditUsageHistory.get({ creditId, period })),
      subscribeFeatureUsageHistory: (featureId, period, listener) =>
        store.featureUsageHistory.subscribe({ featureId, period }, listener),
      featureUsageHistory: (featureId, period) =>
        handleOf(store.featureUsageHistory.get({ featureId, period })),
      loadMoreInvoices: (query) => store.loadMoreInvoices(query),
      loadMoreCreditLedger: (query) => store.loadMoreCreditLedger(query),
      invalidateAll: () => store.invalidateAll(),
      actions: {
        setDefaultPaymentMethod: (externalId) =>
          store.setDefaultPaymentMethod(externalId),
        savePaymentMethod: (externalId) => store.savePaymentMethod(externalId),
        removePaymentMethod: (id) => store.removePaymentMethod(id),
        createSetupIntent: () => store.createSetupIntent(),
        fetchInvoiceLink: (id) => store.fetchInvoiceLink(id),
        createSpendPolicy: (input) => store.createSpendPolicy(input),
        updateSpendPolicy: (id, changes) =>
          store.updateSpendPolicy(id, changes),
        removeSpendPolicy: (id) => store.removeSpendPolicy(id),
        unsubscribe: () => store.unsubscribe(),
        updateTaxId: (taxId) => store.updateTaxId(taxId),
        updateCreditOverdraft: (creditId, update) =>
          store.updateCreditOverdraft(creditId, update),
        resetCreditOverdraft: (creditId) =>
          store.resetCreditOverdraft(creditId),
        createCheckout: (selections) => store.createCheckout(selections),
        getCheckout: (id) => store.getCheckout(id),
        updateCheckout: (id, version, selections) =>
          store.updateCheckout(id, version, selections),
        finalizeCheckout: (id, version, options) =>
          store.finalizeCheckout(id, version, options),
      },
      onSessionChange: (listener) => store.onSessionChange(listener),
      catalogSource: () => store.catalogSource(),
      canWriteOverdraft: () => store.canWriteOverdraft(),
    };
  }, [store]);

  // Rendered either way, so a host with neither a client nor prefetched
  // data still has its copy overrides in place.
  const localized = (
    <SchematicI18nProvider
      locale={locale}
      strings={strings}
      translate={translate}
      onMissingString={onMissingString}
    >
      {children}
    </SchematicI18nProvider>
  );

  if (source === undefined) {
    // Hooks below fall back to the missing-source error.
    return localized;
  }

  return (
    <BillingDataContext.Provider value={source}>
      {localized}
    </BillingDataContext.Provider>
  );
}

/**
 * A source over prefetched data alone (no client): serves it, never fetches.
 * No `actions`: with nothing to write through, the hooks reject every write
 * as unavailable.
 */
function staticSource(data: BillingData): BillingDataSource {
  const handles = new Map<BillingResourceName, ResourceHandle<unknown>>();
  // A prefetch carries no usage by user, and with no client there is nothing
  // to fetch it with: every feature's breakdown stays pending.
  const pendingUserUsage: ResourceHandle<FeatureUserUsage> = {
    data: undefined,
    error: undefined,
    isPending: true,
    refetch: () => {},
  };
  const pendingCreditUsage: ResourceHandle<CreditUserUsage> = {
    data: undefined,
    error: undefined,
    isPending: true,
    refetch: () => {},
  };
  const pendingCreditHistory: ResourceHandle<CreditUsageHistory> = {
    data: undefined,
    error: undefined,
    isPending: true,
    refetch: () => {},
  };
  const pendingFeatureHistory: ResourceHandle<FeatureUsageHistory> = {
    data: undefined,
    error: undefined,
    isPending: true,
    refetch: () => {},
  };
  return {
    subscribeFeatureUserUsage: () => () => {},
    featureUserUsage: () => pendingUserUsage,
    subscribeCreditUserUsage: () => () => {},
    creditUserUsage: () => pendingCreditUsage,
    subscribeCreditUsageHistory: () => () => {},
    creditUsageHistory: () => pendingCreditHistory,
    subscribeFeatureUsageHistory: () => () => {},
    featureUsageHistory: () => pendingFeatureHistory,
    subscribe: () => () => {},
    handle: (name) => {
      const cached = handles.get(name);
      if (cached !== undefined) {
        return cached as never;
      }
      const value = data[name];
      const next = {
        data: value,
        error: undefined,
        isPending: value === undefined,
        refetch: () => {},
      };
      handles.set(name, next);
      return next as never;
    },
    loadMoreInvoices: () => Promise.resolve(),
    loadMoreCreditLedger: () => Promise.resolve(),
    invalidateAll: () => {},
    catalogSource: () => catalogSourceOf(data),
  };
}
