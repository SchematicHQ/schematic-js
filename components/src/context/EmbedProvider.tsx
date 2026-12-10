import { IconStyles } from "@schematichq/schematic-icons";
import debounce from "lodash/debounce";
import merge from "lodash/merge";
import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { ThemeProvider } from "styled-components";
import { v4 as uuidv4 } from "uuid";

import {
  CheckoutexternalApi,
  Configuration as CheckoutConfiguration,
  type ChangeSubscriptionRequestBody,
  type CheckoutResponseData,
  type ConfigurationParameters,
  type TaxIDInput,
} from "../api/checkoutexternal";
import {
  ComponentspublicApi,
  Configuration as PublicConfiguration,
} from "../api/componentspublic";
import { FETCH_DEBOUNCE_TIMEOUT, LEADING_DEBOUNCE_SETTINGS } from "../const";
import {
  LocalizationProvider,
  type SchematicI18nInstance,
  type SchematicTranslations,
} from "../localization";
import type { DeepPartial, HydrateDataWithCompanyContext } from "../types";
import { ERROR_UNKNOWN, debounceByKey, isError } from "../utils";

import { EmbedContext, type RehydrateParams } from "./EmbedContext";
import { reducer } from "./embedReducer";
import {
  initialState,
  resolveSettings,
  type BypassConfig,
  type CheckoutPrefill,
  type CheckoutState,
  type EmbedLayout,
  type EmbedSettings,
  type WarningThresholdConfig,
} from "./embedState";

const getCustomHeaders = (sessionId: string) => ({
  "X-Schematic-Components-Version":
    process.env.SCHEMATIC_COMPONENTS_VERSION || "unknown",
  "X-Schematic-Session-ID": sessionId,
});

export interface EmbedProviderProps {
  children: React.ReactNode;
  apiKey?: string;
  apiConfig?: ConfigurationParameters;
  settings?: DeepPartial<EmbedSettings>;
  debug?: boolean;
  /**
   * Restricts which currencies are presented in components that support
   * multi-currency display (PricingTable, CheckoutDialog). Entries are
   * ISO-4217 codes; case-insensitive. Omit to disable filtering.
   */
  currencyFilter?: string[];
  /**
   * Controls how entitlement warning thresholds are displayed across components.
   * Set `{ showAsLimit: true }` to display the configured warning threshold in
   * place of an entitlement's hard limit. Omit to keep the default behavior.
   */
  warningThresholdConfig?: WarningThresholdConfig;
  checkoutPrefill?: CheckoutPrefill;
  /**
   * The host's own i18next instance (v21 or later). The components read from
   * its `schematic` namespace in its current language, and fall back to
   * `translations`, then English, for any key it lacks.
   */
  i18n?: SchematicI18nInstance;
  /**
   * Translation bundles keyed by language (e.g. `{ it: {...} }`), for a host
   * without its own i18next instance. Any key left out falls back to English.
   */
  translations?: Record<string, SchematicTranslations>;
  /**
   * BCP 47 tag for the components' language and for number, currency, and
   * date formatting. Defaults to the `i18n` instance's language, else `en-US`.
   */
  locale?: string;
}

const normalizeCurrencyFilter = (
  filter: string[] | undefined,
): string[] | undefined => {
  if (!filter || filter.length === 0) return undefined;
  return Array.from(new Set(filter.map((c) => c.toUpperCase())));
};

const normalizeString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const normalizeCheckoutPrefill = (
  prefill: CheckoutPrefill | undefined,
): CheckoutPrefill | undefined => {
  if (!prefill) return undefined;

  const billingDetails = prefill.billingDetails;
  const email = normalizeString(billingDetails?.email);
  const name = normalizeString(billingDetails?.name);

  if (!email && !name) return undefined;

  return { billingDetails: { email, name } };
};

export const EmbedProvider = ({
  children,
  apiKey,
  apiConfig,
  currencyFilter,
  warningThresholdConfig,
  checkoutPrefill,
  i18n,
  translations,
  locale,
  ...options
}: EmbedProviderProps) => {
  const sessionId = useMemo(() => uuidv4(), []);
  const styleRef = useRef<HTMLLinkElement>(null);

  // Stabilize `apiConfig` against inline object props (e.g. `apiConfig={{}}`): a
  // new-but-equal reference each render would otherwise rebuild the API clients
  // (and the debounced methods derived from them), re-firing the pricing table's
  // public hydration into a duplicate `/public/plans` fetch. Keying on the
  // serialized contents ignores that churn; function-typed fields drop out, as
  // intended.
  const apiConfigKey = JSON.stringify(apiConfig ?? {});
  const stableApiConfig = useMemo(
    () => apiConfig ?? {},
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally keyed on contents, not reference
    [apiConfigKey],
  );

  // Stabilize `settings` against inline object props (`settings={{ ... }}`, which
  // is what the docs show): a new-but-equal reference on every parent render
  // would otherwise re-fire the effect that applies it on each one.
  const settingsKey = JSON.stringify(options.settings ?? null);
  const stableSettings = useMemo(
    () => options.settings,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally keyed on contents, not reference
    [settingsKey],
  );

  const [state, dispatch] = useReducer(reducer, options, (opts) => {
    // Seed the consumer layer, not `settings` directly — otherwise the builder
    // update that arrives after hydration would merge over the top of it.
    const settingsOverrides = opts.settings || {};
    const providedState = {
      settingsOverrides,
      settings: resolveSettings({ ...initialState, settingsOverrides }),
      currencyFilter: normalizeCurrencyFilter(currencyFilter),
      warningThresholdConfig,
      checkoutPrefill: normalizeCheckoutPrefill(checkoutPrefill),
    };
    const resolvedState = merge({}, initialState, providedState);

    return resolvedState;
  });

  const publicApi = useMemo(() => {
    if (!apiKey) return undefined;
    const configParams = merge({}, stableApiConfig, {
      apiKey,
      headers: getCustomHeaders(sessionId),
    });
    return new ComponentspublicApi(new PublicConfiguration(configParams));
  }, [apiKey, stableApiConfig, sessionId]);

  const checkoutApi = useMemo(() => {
    if (!state.accessToken) return undefined;
    const configParams = merge({}, stableApiConfig, {
      apiKey: state.accessToken,
      headers: getCustomHeaders(sessionId),
    });
    return new CheckoutexternalApi(new CheckoutConfiguration(configParams));
  }, [state.accessToken, stableApiConfig, sessionId]);

  const debug = useCallback(
    (message: string, ...args: unknown[]) => {
      if (options.debug) {
        console.debug(`[Schematic] ${message}`, ...args);
      }
    },
    [options.debug],
  );

  const finishCheckout = useCallback(
    (checkoutData: CheckoutResponseData) => {
      // Called once the payment intent has confirmed, so a failure the
      // response reported before confirmation no longer holds.
      dispatch({
        type: "CHECKOUT",
        data: { ...checkoutData, paymentFailure: undefined },
      });
    },
    [dispatch],
  );

  // hydration

  /**
   * Retrieves company-specific data that does not require a user context
   * Used for standalone components where an access token is not required
   * Requires an api key to be passed to the embed provider
   */
  const hydratePublic = useCallback(async () => {
    dispatch({ type: "HYDRATE_STARTED" });

    if (!publicApi) {
      console.warn(
        "Error: Public API client is not initialized. Please provide an apiKey prop to EmbedProvider.",
      );
    }

    try {
      const response = await publicApi?.getPublicPlans();

      if (response) {
        dispatch({
          type: "HYDRATE_PUBLIC",
          data: response.data,
        });
      }

      return response?.data;
    } catch (err) {
      dispatch({
        type: "ERROR",
        error: isError(err) ? err : ERROR_UNKNOWN,
      });
    }
  }, [publicApi]);

  const debouncedHydratePublic = useMemo(
    () =>
      debounce(
        hydratePublic,
        FETCH_DEBOUNCE_TIMEOUT,
        LEADING_DEBOUNCE_SETTINGS,
      ),
    [hydratePublic],
  );

  /**
   * Retrieves company-specific data with user context
   * Used for standalone components when more control is needed
   * (e.g. triggering a checkout flow from a custom element)
   * Requires an access token to be managed externally
   */
  const hydrate = useCallback(async () => {
    dispatch({ type: "HYDRATE_STARTED" });

    try {
      const response = await checkoutApi?.hydrate();

      if (response) {
        dispatch({
          type: "HYDRATE",
          data: response.data,
        });
      }

      return response?.data;
    } catch (err) {
      dispatch({
        type: "ERROR",
        error: isError(err) ? err : ERROR_UNKNOWN,
      });
    }
  }, [checkoutApi]);

  const debouncedHydrate = useMemo(
    () => debounce(hydrate, FETCH_DEBOUNCE_TIMEOUT, LEADING_DEBOUNCE_SETTINGS),
    [hydrate],
  );

  /**
   * Retrieves company-specific data with user context
   * Used when basic configuration can be managed from the components builder
   * Requires an access token to be managed externally
   */
  const hydrateComponent = useCallback(
    async (id: string) => {
      dispatch({ type: "HYDRATE_STARTED" });

      try {
        const response = await checkoutApi?.hydrateComponent({
          componentId: id,
        });

        if (response) {
          dispatch({
            type: "HYDRATE_COMPONENT",
            data: response.data,
          });
        }

        return response?.data;
      } catch (err) {
        dispatch({
          type: "ERROR",
          error: isError(err) ? err : ERROR_UNKNOWN,
        });
      }
    },
    [checkoutApi],
  );

  const debouncedHydrateComponent = useMemo(
    () =>
      debounce(
        hydrateComponent,
        FETCH_DEBOUNCE_TIMEOUT,
        LEADING_DEBOUNCE_SETTINGS,
      ),
    [hydrateComponent],
  );

  /**
   * Used for managing custom or preview data
   * Accepts a function that returns data in `hydrate` format
   */
  const hydrateExternal = useCallback(async function (
    fn: () => Promise<HydrateDataWithCompanyContext>,
  ) {
    dispatch({ type: "HYDRATE_STARTED" });

    try {
      const response = await fn();

      dispatch({
        type: "HYDRATE_EXTERNAL",
        data: response,
      });

      return response;
    } catch (err) {
      dispatch({
        type: "ERROR",
        error: isError(err) ? err : ERROR_UNKNOWN,
      });
    }
  }, []);

  const debouncedHydrateExternal = useMemo(
    () =>
      debounce(
        hydrateExternal,
        FETCH_DEBOUNCE_TIMEOUT,
        LEADING_DEBOUNCE_SETTINGS,
      ),
    [hydrateExternal],
  );

  /**
   * Re-fetches the hydrated component with extra params, e.g. add-ons to offer
   * that aren't live. Not debounced, since the caller awaits the result.
   */
  const rehydrateWithParams = useCallback(
    async (params: RehydrateParams) => {
      // Only a component hydrate carries `component`, which also means a
      // `SchematicEmbed` is mounted.
      const componentId = state.data?.component?.id;
      if (!componentId || !checkoutApi) {
        throw new Error(
          "[Schematic] `rehydrateWithParams` needs a `SchematicEmbed` that has loaded.",
        );
      }

      // Skip `HYDRATE_STARTED`: it swaps the whole embed for its loading
      // state. A failed fetch rejects for the caller to handle.
      const response = await checkoutApi.hydrateComponent({
        componentId,
        includeAddOnIds: params.includeAddOnIds,
      });

      const returnedIds = new Set(
        response.data.activeAddOns.map((addOn) => addOn.id),
      );
      const missingIds = (params.includeAddOnIds ?? []).filter(
        (id) => !returnedIds.has(id),
      );
      if (missingIds.length > 0) {
        console.warn(
          `[Schematic] These included add-ons were left out because each must be an add-on with a billing product: ${missingIds.join(", ")}`,
        );
      }

      dispatch({ type: "HYDRATE_COMPONENT", data: response.data });

      return response.data;
    },
    [checkoutApi, state.data?.component?.id],
  );

  // api methods
  const createSetupIntent = useCallback(async () => {
    return checkoutApi?.createSetupIntent();
  }, [checkoutApi]);

  const debouncedCreateSetupIntent = useMemo(
    () =>
      debounce(
        createSetupIntent,
        FETCH_DEBOUNCE_TIMEOUT,
        LEADING_DEBOUNCE_SETTINGS,
      ),
    [createSetupIntent],
  );

  const updatePaymentMethod = useCallback(
    async (paymentMethodId: string, options?: { makeDefault?: boolean }) => {
      const makeDefault = options?.makeDefault !== false;
      const response = await checkoutApi?.updatePaymentMethod({
        updatePaymentMethodRequestBody: {
          paymentMethodId,
          ...(!makeDefault && { makeDefault }),
        },
      });

      if (response) {
        dispatch({
          type: "UPDATE_PAYMENT_METHOD",
          paymentMethod: response.data,
          makeDefault,
        });
      }

      return response;
    },
    [checkoutApi],
  );

  const debouncedUpdatePaymentMethod = useMemo(
    () =>
      debounce(
        updatePaymentMethod,
        FETCH_DEBOUNCE_TIMEOUT,
        LEADING_DEBOUNCE_SETTINGS,
      ),
    [updatePaymentMethod],
  );

  const deletePaymentMethod = useCallback(
    async (paymentMethodId: string) => {
      const response = await checkoutApi?.deletePaymentMethod({
        checkoutId: paymentMethodId,
      });

      if (response) {
        dispatch({
          type: "DELETE_PAYMENT_METHOD",
          paymentMethodId,
        });
      }

      return response;
    },
    [checkoutApi],
  );

  const debouncedDeletePaymentMethod = useMemo(
    () =>
      debounce(
        deletePaymentMethod,
        FETCH_DEBOUNCE_TIMEOUT,
        LEADING_DEBOUNCE_SETTINGS,
      ),
    [deletePaymentMethod],
  );

  const checkout = useCallback(
    async (changeSubscriptionRequestBody: ChangeSubscriptionRequestBody) => {
      const response = await checkoutApi?.checkout({
        changeSubscriptionRequestBody,
      });

      if (response && !response.data.confirmPaymentIntentClientSecret) {
        dispatch({
          type: "CHECKOUT",
          data: response.data,
        });
      }

      return response;
    },
    [checkoutApi],
  );

  const debouncedCheckout = useMemo(
    () => debounce(checkout, FETCH_DEBOUNCE_TIMEOUT, LEADING_DEBOUNCE_SETTINGS),
    [checkout],
  );

  const previewCheckout = useCallback(
    async (changeSubscriptionRequestBody: ChangeSubscriptionRequestBody) => {
      return checkoutApi?.previewCheckout({ changeSubscriptionRequestBody });
    },
    [checkoutApi],
  );

  const unsubscribe = useCallback(async () => {
    const response = await checkoutApi?.checkoutUnsubscribe();

    if (response) {
      dispatch({
        type: "UNSUBSCRIBE",
        data: response.data,
      });
    }

    return response;
  }, [checkoutApi]);

  const debouncedUnsubscribe = useMemo(
    () =>
      debounce(unsubscribe, FETCH_DEBOUNCE_TIMEOUT, LEADING_DEBOUNCE_SETTINGS),
    [unsubscribe],
  );

  const updateCustomFieldValues = useCallback(
    async (values: Record<string, string>) => {
      const companyId = state.data?.company?.id;
      if (!companyId) {
        // Surface as an error to the caller rather than silently resolving, so
        // the UI does not report a successful save when nothing was persisted.
        throw new Error("Cannot update custom field values without a company.");
      }

      await checkoutApi?.updateCheckoutFieldValues({
        updateCheckoutFieldValuesRequestBody: {
          values: Object.entries(values).map(([id, value]) => ({
            id,
            value,
          })),
        },
      });

      dispatch({
        type: "UPDATE_CUSTOM_FIELD_VALUES",
        values,
      });
    },
    [checkoutApi, state.data?.company?.id],
  );

  // Hydrate data does not carry tax IDs, so there is no local state to
  // update; the response holds the customer's resulting tax IDs.
  const updateTaxId = useCallback(
    async (taxId: TaxIDInput) => {
      return checkoutApi?.updateCheckoutTaxID({
        updateCheckoutTaxIDRequestBody: { taxId },
      });
    },
    [checkoutApi],
  );

  const getTaxId = useCallback(async () => {
    return checkoutApi?.getCheckoutTaxID();
  }, [checkoutApi]);

  const getUpcomingInvoice = useCallback(
    async (id: string) => {
      return checkoutApi?.hydrateUpcomingInvoice({
        componentId: id,
      });
    },
    [checkoutApi],
  );

  const debouncedGetUpcomingInvoice = useMemo(
    () =>
      debounce(
        getUpcomingInvoice,
        FETCH_DEBOUNCE_TIMEOUT,
        LEADING_DEBOUNCE_SETTINGS,
      ),
    [getUpcomingInvoice],
  );

  const getCustomerBalance = useCallback(async () => {
    return checkoutApi?.fetchCustomerBalance();
  }, [checkoutApi]);

  const debouncedGetCustomerBalance = useMemo(
    () =>
      debounce(
        getCustomerBalance,
        FETCH_DEBOUNCE_TIMEOUT,
        LEADING_DEBOUNCE_SETTINGS,
      ),
    [getCustomerBalance],
  );

  const listInvoices = useCallback(async () => {
    return checkoutApi?.listInvoices();
  }, [checkoutApi]);

  const debouncedListInvoices = useMemo(
    () =>
      debounce(listInvoices, FETCH_DEBOUNCE_TIMEOUT, LEADING_DEBOUNCE_SETTINGS),
    [listInvoices],
  );

  // Not debounced: each click asks about its own invoice, and a debounce
  // would hand a second click the first one's answer.
  const getInvoiceLink = useCallback(
    async (billingInvoiceId: string) => {
      return checkoutApi?.getInvoiceLink({ billingInvoiceId });
    },
    [checkoutApi],
  );

  const getCreditUsageByUser = useCallback(
    async (billingCreditId: string, limit?: number) => {
      return checkoutApi?.getCreditUsageByUser({ billingCreditId, limit });
    },
    [checkoutApi],
  );

  // Keyed by credit id: one `MeteredFeatures` renders a section per credit and
  // they all fetch in the same tick, so a shared debounce would hand every
  // section the first credit's response.
  const debouncedGetCreditUsageByUser = useMemo(
    () =>
      debounceByKey(
        getCreditUsageByUser,
        FETCH_DEBOUNCE_TIMEOUT,
        LEADING_DEBOUNCE_SETTINGS,
      ),
    [getCreditUsageByUser],
  );

  const getFeatureUsageByUser = useCallback(
    async (featureId: string, limit?: number) => {
      return checkoutApi?.getFeatureUsageByUser({ featureId, limit });
    },
    [checkoutApi],
  );

  // Keyed by feature id, for the same reason as credits above.
  const debouncedGetFeatureUsageByUser = useMemo(
    () =>
      debounceByKey(
        getFeatureUsageByUser,
        FETCH_DEBOUNCE_TIMEOUT,
        LEADING_DEBOUNCE_SETTINGS,
      ),
    [getFeatureUsageByUser],
  );

  // components
  const setError = useCallback(
    (error: Error) => {
      debug(error.message);
      dispatch({ type: "ERROR", error });
    },
    [debug],
  );

  const setAccessToken = useCallback((token: string) => {
    dispatch({ type: "SET_ACCESS_TOKEN", token });
  }, []);

  const setData = useCallback((data: HydrateDataWithCompanyContext) => {
    dispatch({ type: "SET_DATA", data });
  }, []);

  const updateSettings = useCallback(
    (
      settings: DeepPartial<EmbedSettings> = {},
      options?: { update?: boolean },
    ) => {
      dispatch({
        type: "UPDATE_SETTINGS",
        settings,
        update: options?.update,
        source: "consumer",
      });
    },
    [],
  );

  const setBuilderSettings = useCallback(
    (settings: DeepPartial<EmbedSettings>) => {
      dispatch({
        type: "UPDATE_SETTINGS",
        settings,
        update: true,
        source: "builder",
      });
    },
    [],
  );

  const setLayout = useCallback((layout: EmbedLayout) => {
    dispatch({ type: "CHANGE_LAYOUT", layout });
  }, []);

  const setCheckoutState = useCallback((state: CheckoutState) => {
    dispatch({ type: "SET_CHECKOUT_STATE", state });
  }, []);

  const clearCheckoutState = useCallback(() => {
    dispatch({ type: "CLEAR_CHECKOUT_STATE" });
  }, []);

  const acknowledgePaymentFailure = useCallback(() => {
    dispatch({ type: "ACKNOWLEDGE_PAYMENT_FAILURE" });
  }, []);

  const initializeWithPlan = useCallback((config: string | BypassConfig) => {
    dispatch({ type: "SET_PLANID_BYPASS", config });
  }, []);

  const requestUnsubscribe = useCallback(() => {
    // Mirror the guard the built-in `UnsubscribeButton` applies before it
    // renders: there is nothing to cancel unless a live subscription exists.
    const subscription = state.data?.subscription;
    const hasActiveSubscription =
      subscription &&
      subscription.status !== "cancelled" &&
      !subscription.cancelAt;

    if (!hasActiveSubscription) {
      console.warn(
        "[Schematic] `requestUnsubscribe` was called, but there is no active subscription to cancel; ignoring.",
      );
      return;
    }

    dispatch({ type: "CHANGE_LAYOUT", layout: "unsubscribe" });
  }, [state.data?.subscription]);

  useEffect(() => {
    const element = document.getElementById(
      "schematic-fonts",
    ) as HTMLLinkElement;
    if (element) {
      styleRef.current = element;
    } else {
      const style = document.createElement("link");
      style.id = "schematic-fonts";
      style.rel = "stylesheet";
      document.head.appendChild(style);
      styleRef.current = style;
    }

    const darkModeQuery = matchMedia("(prefers-color-scheme: dark)");
    const colorMode = darkModeQuery.matches ? "dark" : "light";
    dispatch({
      type: "UPDATE_SETTINGS",
      settings: { theme: { colorMode } },
      update: true,
    });

    function darkModeQueryHandler(event: MediaQueryListEvent) {
      const newColorMode = event.matches ? "dark" : "light";
      dispatch({
        type: "UPDATE_SETTINGS",
        settings: { theme: { colorMode: newColorMode } },
        update: true,
      });
    }

    darkModeQuery.addEventListener("change", darkModeQueryHandler);

    return () => {
      darkModeQuery.removeEventListener("change", darkModeQueryHandler);
    };
  }, []);

  useEffect(() => {
    const fontSet = new Set<string>([]);
    Object.values(state.settings.theme.typography).forEach(({ fontFamily }) => {
      fontSet.add(fontFamily);
    });

    if (fontSet.size > 0) {
      const weights = new Array(9).fill(0).map((_, i) => (i + 1) * 100);
      const src = `https://fonts.googleapis.com/css2?${[...fontSet]
        .map(
          (fontFamily) =>
            `family=${fontFamily}:wght@${weights.join(";")}&display=swap`,
        )
        .join("&")}`;
      if (styleRef.current) {
        styleRef.current.href = src;
      }
    }
  }, [styleRef, state.settings.theme.typography]);

  useEffect(() => {
    if (stableSettings) {
      updateSettings(stableSettings, { update: true });
    }
  }, [stableSettings, updateSettings]);

  useEffect(() => {
    dispatch({
      type: "SET_CURRENCY_FILTER",
      currencyFilter: normalizeCurrencyFilter(currencyFilter),
    });
  }, [currencyFilter]);

  useEffect(() => {
    dispatch({
      type: "SET_CHECKOUT_PREFILL",
      checkoutPrefill: normalizeCheckoutPrefill(checkoutPrefill),
    });
  }, [checkoutPrefill]);

  useEffect(() => {
    function planChangedHandler(event: Event) {
      if (event instanceof CustomEvent) {
        debug("plan changed", event.detail);
      }
    }

    window.addEventListener("plan-changed", planChangedHandler);

    return () => {
      window.removeEventListener("plan-changed", planChangedHandler);
    };
  }, [debug]);

  return (
    <EmbedContext.Provider
      value={{
        isPending: state.isPending,
        stale: state.stale,
        accessToken: state.accessToken,
        data: state.data,
        error: state.error,
        settings: state.settings,
        layout: state.layout,
        checkoutState: state.checkoutState,
        currencyFilter: state.currencyFilter,
        warningThresholdConfig: state.warningThresholdConfig,
        checkoutPrefill: state.checkoutPrefill,
        paymentFailure: state.paymentFailure,
        hydratePublic: debouncedHydratePublic,
        hydrate: debouncedHydrate,
        hydrateComponent: debouncedHydrateComponent,
        hydrateExternal: debouncedHydrateExternal,
        rehydrateWithParams,
        createSetupIntent: debouncedCreateSetupIntent,
        updatePaymentMethod: debouncedUpdatePaymentMethod,
        deletePaymentMethod: debouncedDeletePaymentMethod,
        checkout: debouncedCheckout,
        previewCheckout,
        unsubscribe: debouncedUnsubscribe,
        updateCustomFieldValues,
        updateTaxId,
        getTaxId,
        getUpcomingInvoice: debouncedGetUpcomingInvoice,
        getCustomerBalance: debouncedGetCustomerBalance,
        listInvoices: debouncedListInvoices,
        getInvoiceLink,
        getCreditUsageByUser: debouncedGetCreditUsageByUser,
        getFeatureUsageByUser: debouncedGetFeatureUsageByUser,
        finishCheckout,
        setError,
        setAccessToken,
        setLayout,
        setCheckoutState,
        clearCheckoutState,
        acknowledgePaymentFailure,
        initializeWithPlan,
        requestUnsubscribe,
        setData,
        updateSettings,
        setBuilderSettings,
        debug,
      }}
    >
      <LocalizationProvider
        i18n={i18n}
        translations={translations}
        locale={locale}
      >
        <ThemeProvider theme={state.settings.theme}>
          <IconStyles />
          {children}
        </ThemeProvider>
      </LocalizationProvider>
    </EmbedContext.Provider>
  );
};
