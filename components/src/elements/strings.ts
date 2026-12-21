import type { Translate } from "@schematichq/schematic-react";

/**
 * The elements ship English only. A host overrides copy through `strings`
 * or routes it through its own `translate`, which then owns plurals and
 * interpolation.
 */

/** The defaults are English, so their plural forms resolve under English rules. */
export const DEFAULT_STRINGS_LOCALE = "en";

/**
 * Only the copy the elements render. A host building its own markup owns its
 * own labels and headers; those are not keys here.
 *
 * Plural forms follow i18next's `key_one` / `key_other` convention, looked
 * up by the bare `key` with `{ count }`.
 */
export type ElementStrings = {
  retry: string;

  invoicesLoading: string;
  invoicesHeader: string;
  invoicesError: string;
  invoicesUnavailable: string;
  invoicesEmpty: string;
  invoicesSeeMore: string;
  invoicesSeeLess: string;
  invoicesLoadMore: string;
  invoicesChargeTooltip: string;
  invoicesCreditTooltip: string;
  invoicesUndated: string;

  upcomingBillLoading: string;
  upcomingBillHeader: string;
  upcomingBillError: string;
  upcomingBillUnavailable: string;
  upcomingBillEmpty: string;
  upcomingBillEstimate: string;
  upcomingBillBalanceApplied: string;
  upcomingBillBalanceRemaining: string;
  upcomingBillDiscount: string;
  upcomingBillDiscountValue: string;
  upcomingBillDiscountRepeating: string;

  paymentMethodsLoading: string;
  paymentMethodsHeader: string;
  paymentMethodsError: string;
  paymentMethodsUnavailable: string;
  paymentMethodsEmpty: string;
  paymentMethodsEdit: string;
  paymentMethodsAdd: string;
  paymentMethodsExpiresInMonths: string;
  paymentMethodsExpired: string;
  paymentMethodsCardEndingIn: string;
  paymentMethodsApplePayEndingIn: string;
  paymentMethodsGooglePayEndingIn: string;
  paymentMethodsApplePay: string;
  paymentMethodsGooglePay: string;
  paymentMethodsAmazonPayAccount: string;
  paymentMethodsCashAppAccount: string;
  paymentMethodsPayPalAccount: string;
  paymentMethodsLinkAccount: string;
  paymentMethodsBankAccount: string;
  paymentMethodsGeneric: string;
  paymentMethodsDialogTitle: string;
  paymentMethodsClose: string;
  paymentMethodsChooseDifferent: string;
  paymentMethodsExpires: string;
  paymentMethodsSetDefault: string;
  paymentMethodsRemove: string;
  paymentMethodsAddNew: string;
  paymentMethodsSelectExisting: string;
  paymentMethodsFormLoading: string;
  paymentMethodsFormError: string;
  paymentMethodsEmail: string;
  paymentMethodsEmailPlaceholder: string;
  paymentMethodsSetupError: string;
  paymentMethodsSave: string;
  paymentMethodsSaving: string;
  paymentMethodsSaveError: string;
  paymentMethodsSetDefaultError: string;
  paymentMethodsRemoveError: string;

  includedFeaturesLoading: string;
  includedFeaturesHeader: string;
  includedFeaturesError: string;
  includedFeaturesUnavailable: string;
  includedFeaturesSeeAll: string;
  includedFeaturesHideAll: string;
  includedFeaturesExpires: string;
  includedFeaturesPerLicense: string;

  meteredFeaturesLoading: string;
  meteredFeaturesHeader: string;
  meteredFeaturesError: string;
  meteredFeaturesUnavailable: string;
  meteredFeaturesUsed: string;
  meteredFeaturesIncluded: string;
  meteredFeaturesInUse: string;
  meteredFeaturesLimitOf: string;
  meteredFeaturesNoLimit: string;
  meteredFeaturesAddMore: string;
  meteredFeaturesAdditional: string;
  meteredFeaturesTier: string;

  creditUsageLoading: string;
  creditUsageHeader: string;
  creditUsageError: string;
  creditUsageUnavailable: string;
  creditUsageRemaining: string;
  creditUsageExtraUsed: string;
  creditUsageBuyMore: string;
  creditUsageSeeDetails: string;
  creditUsageHideDetails: string;
  creditUsageSeeAll: string;
  creditUsageHideAll: string;
  creditUsageGrantPlan: string;
  creditUsageGrantBundle: string;
  creditUsageGrantAutoTopup: string;
  creditUsageGrantPromotional: string;
  creditUsageResets: string;
  creditUsageExpires: string;
  creditUsageComposition: string;
  creditUsageCompositionWithGrant: string;
  creditUsagePerLicense: string;
  creditUsageCompanyGrant: string;
  creditUsageRenewsOn: string;

  creditBundlesLoading: string;
  creditBundlesHeader: string;
  creditBundlesError: string;
  creditBundlesEmpty: string;
  creditBundlesEmptyNote: string;
  creditBundlesCredits: string;
  creditBundlesPerUnit: string;
  creditBundlesNeverExpire: string;
  creditBundlesExpireAfterDays: string;
  creditBundlesExpireAfterPeriods: string;
  creditBundlesExpirePeriodEnd: string;
  creditBundlesExpireNextPeriodEnd: string;
  creditBundlesExpireTrialEnd: string;
  creditBundlesBuyUnpriced: string;
  creditBundlesBuyLabel: string;
  creditBundlesBuyPriceLabel: string;

  creditLogLoading: string;
  creditLogHeader: string;
  creditLogError: string;
  creditLogUnavailable: string;
  creditLogEmpty: string;
  creditLogSeeMore: string;
  creditLogSeeLess: string;
  creditLogSeeAll: string;
  creditLogLoadMore: string;
  creditLogToday: string;
  creditLogYesterday: string;
  creditLogColumnDate: string;
  creditLogColumnActivity: string;
  creditLogColumnCredit: string;
  creditLogColumnBy: string;
  creditLogColumnAmount: string;
  creditLogActionUsage: string;
  creditLogActionRefund: string;
  creditLogActionRefundUnnamed: string;
  creditLogActionUsageAdjustment: string;
  creditLogActionAutoTopup: string;
  creditLogActionAutoTopupUnnamed: string;
  creditLogActionPurchase: string;
  creditLogActionPurchaseUnnamed: string;
  creditLogActionPlanGrant: string;
  creditLogActionFreeGrant: string;
  creditLogActionAdjustmentGrant: string;
  creditLogActionRollover: string;
  creditLogActionExpired: string;
  creditLogActionReset: string;
  creditLogActionPlanChange: string;
  creditLogActionLicenseRetired: string;
  creditLogActionRemoved: string;
  creditLogWhoAutoTopup: string;
  creditLogWhoPurchase: string;
  creditLogWhoPlan: string;
  creditLogWhoManual: string;

  overageLimitLoading: string;
  overageLimitHeader: string;
  overageLimitError: string;
  overageLimitUnavailable: string;
  overageLimitRate: string;
  overageLimitAmount: string;
  overageLimitNoLimit: string;
  overageLimitAbout: string;
  overageLimitSourcePlanDefault: string;
  overageLimitSourcePlan: string;
  overageLimitSourceCompany: string;
  overageLimitSourceProvider: string;
  overageLimitSourceContract: string;
  overageLimitExplainer: string;
  overageLimitExplainerNoLimit: string;
  overageLimitNoUsage: string;
  overageLimitUsed: string;
  overageLimitLeft: string;
  overageLimitWarning: string;
  overageLimitBlocked: string;
  overageLimitBlockedLocked: string;
  overageLimitRenews: string;
  overageLimitCantChange: string;
  overageLimitPlanSets: string;
  overageLimitProviderSets: string;
  overageLimitContractSets: string;
  overageLimitChange: string;
  overageLimitReset: string;
  overageLimitResetProvider: string;
  overageLimitUsePlanDefault: string;
  overageLimitUseProvider: string;
  overageLimitRemove: string;
  overageLimitField: string;
  overageLimitFieldMax: string;
  overageLimitFieldMaxProvider: string;
  overageLimitFieldMoney: string;
  overageLimitInvalid: string;
  overageLimitAboveMax: string;
  overageLimitSave: string;
  overageLimitCancel: string;
  overageLimitSaveError: string;
  overageLimitResetError: string;
  overageLimitSwitch: string;
  overageLimitOff: string;
  overageLimitOffExplainer: string;
  overageLimitOffSaved: string;
  overageLimitOffBilled: string;
  overageLimitOffBilledMoney: string;
  overageLimitConfirmTitle: string;
  overageLimitConfirmBody: string;
  overageLimitConfirmBodyNoMoney: string;
  overageLimitTurnOff: string;
  overageLimitKeepOn: string;
  overageLimitToggleError: string;
  creditBurndownLoading: string;
  creditBurndownHeader: string;
  creditBurndownError: string;
  creditBurndownUnavailable: string;
  creditBurndownEmpty: string;
  creditBurndownNoCredits: string;
  creditBurndownBalance: string;
  creditBurndownAdded: string;
  creditBurndownRemoved: string;
  creditBurndownUsedPerDay: string;
  creditBurndownOther: string;
  creditBurndownTotal: string;
  creditBurndownForecast: string;
  creditBurndownForecastBeforeReset: string;
  creditBurndownForecastAfterReset: string;
  creditBurndownDepleted: string;
  creditBurndownPastZero: string;
  creditBurndownExtraUsed: string;
  creditBurndownExtraUsedMoney: string;
  creditBurndownExtraBilled: string;
  creditBurndownExtraBilledMoney: string;
  creditBurndownForecastLimit: string;
  creditBurndownOverageBlocked: string;
  creditBurndownOverageBlockedLocked: string;
  creditBurndownOverageLimit: string;
  creditBurndownInvoicePaid: string;
  creditBurndownForgiven: string;
  creditBurndownAddCredits: string;
  creditBurndownChartLabel: string;
  creditBurndownColumnDate: string;
  creditBurndownRange: string;

  usageControlsLoading: string;
  usageControlsHeader: string;
  usageControlsError: string;
  usageControlsEmpty: string;
  usageControlsEmptyNote: string;
  usageControlsAdd: string;
  usageControlsEdit: string;
  usageControlsEditLabel: string;
  usageControlsEveryone: string;
  usageControlsEveryoneAt: string;
  usageControlsUnknownUser: string;
  usageControlsPerHour: string;
  usageControlsPerDay: string;
  usageControlsPerWeek: string;
  usageControlsPerMonth: string;
  usageControlsPerBillingPeriod: string;
  usageControlsPerUse: string;
  usageControlsResets: string;
  usageControlsNearLimit: string;
  usageControlsLimitReached: string;
  usageControlsAddTitle: string;
  usageControlsEditTitle: string;
  usageControlsClose: string;
  usageControlsAppliesTo: string;
  usageControlsOnePerson: string;
  usageControlsPerson: string;
  usageControlsChoosePerson: string;
  usageControlsNoPeople: string;
  usageControlsPeopleShown: string;
  usageControlsPeopleLoading: string;
  usageControlsPeopleError: string;
  usageControlsCredit: string;
  usageControlsKind: string;
  usageControlsKindWindow: string;
  usageControlsKindPerUse: string;
  usageControlsPeriod: string;
  usageControlsHourly: string;
  usageControlsDaily: string;
  usageControlsWeekly: string;
  usageControlsMonthly: string;
  usageControlsBillingPeriod: string;
  usageControlsAmount: string;
  usageControlsPreviewWindow: string;
  usageControlsPreviewPerUse: string;
  usageControlsPreviewHour: string;
  usageControlsPreviewDay: string;
  usageControlsPreviewWeek: string;
  usageControlsPreviewMonth: string;
  usageControlsPreviewBillingPeriod: string;
  usageControlsTaken: string;
  usageControlsTakenPeriods: string;
  usageControlsTakenPerUse: string;
  usageControlsSave: string;
  usageControlsCancel: string;
  usageControlsRemove: string;
  usageControlsRemoveConfirm: string;
  usageControlsRemoveYes: string;
  usageControlsRemoveNo: string;
  usageControlsSaveError: string;
  usageControlsDuplicateError: string;
  usageControlsRemoveError: string;
  balanceBadgeLoading: string;
  balanceBadgeAmount: string;
  balanceBadgeResetsOn: string;
  balanceBadgeResetsAt: string;
  balanceBadgeUnlocksOn: string;
  balanceBadgeUnlocksAt: string;
  balanceBadgeOutOf: string;
  balanceBadgeLimitReachedHourly: string;
  balanceBadgeLimitReachedDaily: string;
  balanceBadgeLimitReachedWeekly: string;
  balanceBadgeLimitReachedMonthly: string;
  balanceBadgeLeft: string;
  balanceBadgeResetsExact: string;
  balanceBadgeLimitUser: string;
  balanceBadgeLimitCompany: string;
  balanceBadgePeriodHourly: string;
  balanceBadgePeriodDaily: string;
  balanceBadgePeriodWeekly: string;
  balanceBadgePeriodMonthly: string;
  balanceBadgePerUse: string;
  balanceBadgeExtraUsed: string;
  balanceBadgeOverageReached: string;
  balanceBadgeOverage: string;
  balanceBadgeOverageNoLimit: string;
  balanceBadgeLimitsError: string;
  balanceBadgeMeterUsed: string;
  balanceBadgeMeterLimit: string;
  balanceBadgeMeterOverage: string;

  planManagerLoading: string;
  planManagerError: string;
  planManagerUnavailable: string;
  planManagerTrialEndsIn: string;
  planManagerTrialEndsSoon: string;
  planManagerTrialEnded: string;
  planManagerDays: string;
  planManagerHours: string;
  planManagerMinutes: string;
  planManagerCanceled: string;
  planManagerAccessEnds: string;
  planManagerPlanFallback: string;
  planManagerCustomAwaiting: string;
  planManagerCustomAwaitingDescription: string;
  planManagerCustomDue: string;
  planManagerCustomDueDescription: string;
  planManagerYourPlan: string;
  planManagerPayNow: string;
  planManagerDowngradeScheduled: string;
  planManagerUsageBased: string;
  planManagerFree: string;
  planManagerAddOns: string;
  planManagerAdditional: string;
  planManagerTierBased: string;
  planManagerCreditsInPlan: string;
  planManagerCreditsError: string;
  planManagerCreditsLoading: string;
  planManagerTopUps: string;
  planManagerCreditBundles: string;
  planManagerPromotionalCredits: string;
  planManagerChangePlan: string;
  planManagerCredits: string;
  planManagerCreditsPerPeriod: string;
  planManagerCreditsPerLicense: string;
  planManagerCreditsPlusPerPeriod: string;
  planManagerLicensesTimesCredits: string;
  planManagerLicensesTimesCreditsPlusCompany: string;
  planManagerUsed: string;
  planManagerAutoTopup: string;
  planManagerAutoTopupDisabled: string;
  planManagerAutoTopupAdds: string;
  planManagerAutoTopupTip: string;
  planManagerEdit: string;
  planManagerSeeAll: string;
  planManagerHideAll: string;

  pricingTableLoading: string;
  pricingTableError: string;
  pricingTableUnavailable: string;
  pricingTablePlans: string;
  pricingTableAddOns: string;
  pricingTableCurrency: string;
  pricingTablePeriod: string;
  pricingTableBilledMonthly: string;
  pricingTableBilledQuarterly: string;
  pricingTableBilledYearly: string;
  pricingTableFree: string;
  pricingTableUsageBased: string;
  pricingTableCustomPlan: string;
  pricingTableCustomPrice: string;
  pricingTableTalkToSupport: string;
  pricingTableActive: string;
  pricingTableTrialLeft: string;
  pricingTableCurrentPlan: string;
  pricingTableChoosePlan: string;
  pricingTableOverLimit: string;
  pricingTableOverLimitDetail: string;
  pricingTableChooseAddOn: string;
  pricingTableChangeAddOn: string;
  pricingTableRemoveAddOn: string;
  pricingTableEverythingIn: string;
  pricingTableSeeAll: string;
  pricingTableHideAll: string;
  pricingTableTierBased: string;
  pricingTableThen: string;
  pricingTableCredits: string;
  pricingTableCreditsPerPeriod: string;
  pricingTableCreditsPerLicense: string;
  pricingTableCreditsPerLicensePerPeriod: string;
  pricingTableCreditsPlus: string;
  pricingTableCreditsPlusPerPeriod: string;
  pricingTableSaveYearly: string;
  pricingTableSaveQuarterly: string;
  pricingTableSavingYearly: string;
  pricingTableSavingQuarterly: string;
  pricingTableUnitsPerPeriod: string;
  pricingTablePerUnitPerPeriod: string;
  pricingTablePerPackagePerPeriod: string;
  pricingTablePerUse: string;
  pricingTableUpTo: string;
  pricingTableUpToPerPeriod: string;

  unsubscribeButton: string;
  unsubscribeTitle: string;
  unsubscribeAccessUntil: string;
  unsubscribeNotReady: string;
  unsubscribeManagePlan: string;
  unsubscribePlan: string;
  unsubscribeAddOns: string;
  unsubscribeMonthlyTotal: string;
  unsubscribeQuarterlyTotal: string;
  unsubscribeYearlyTotal: string;
  unsubscribeConfirm: string;
  unsubscribeFailed: string;
  unsubscribeClose: string;
  unsubscribeError: string;
  unsubscribeUnavailable: string;

  usageByUserHeader: string;
  usageByUserTotal: string;
  usageByUserError: string;
  usageByUserUnattributed: string;
  usageByUserMore: string;
  usageByUserShowTop: string;
  usageByUserShowAllCount: string;
  usageByUserShowAll: string;
  usageByUserShowFewer: string;

  usageUnits: string;
  usagePerUnit: string;
  usagePerPackage: string;
  usageTierUpTo: string;
  usageTierUnlimited: string;
  usagePerUse: string;
  usageUnlimited: string;
  usageUnitPricePerPeriod: string;
  usagePackagePricePerPeriod: string;
  usageUsed: string;
  usageResets: string;
  usageLimited: string;
  usageUnlimitedUsed: string;
  usageHardLimitLabel: string;
  usageHardLimit: string;
  usageTieredPricingLabel: string;
  usageTiersVolume: string;
  usageTiersGraduated: string;
  periodMonthShort: string;
  periodQuarterShort: string;
  periodYearShort: string;
  periodDay: string;
  periodWeek: string;
  periodMonth: string;
  periodQuarter: string;
  periodYear: string;

  checkoutTitle: string;
  checkoutClose: string;
  checkoutLoading: string;
  checkoutError: string;
  checkoutUnavailable: string;
  checkoutStepsLabel: string;
  checkoutStepPlan: string;
  checkoutStepAutoTopup: string;
  checkoutStepUsage: string;
  checkoutStepAddOns: string;
  checkoutStepAddOnUsage: string;
  checkoutStepCredits: string;
  checkoutStepPayment: string;
  checkoutNext: string;
  checkoutBack: string;
  checkoutPeriodMonth: string;
  checkoutPeriodQuarter: string;
  checkoutPeriodYear: string;
  checkoutPerMonth: string;
  checkoutPerQuarter: string;
  checkoutPerYear: string;
  checkoutPeriodLabel: string;
  checkoutSavingsQuarter: string;
  checkoutSavingsYear: string;
  checkoutCurrencyLabel: string;
  checkoutFree: string;
  checkoutCurrentPlan: string;
  checkoutSelect: string;
  checkoutSelected: string;
  checkoutTrialDays: string;
  checkoutTrialToggle: string;
  checkoutPlanOverLimit: string;
  checkoutPlanOverLimitFeatures: string;
  checkoutPlanDowngradeBlocked: string;
  checkoutTalkToSupport: string;
  checkoutCustomPlan: string;
  checkoutCustomPlanPrice: string;
  checkoutPlanNotPriced: string;
  checkoutAddOnsEmpty: string;
  checkoutAdd: string;
  checkoutRemove: string;
  checkoutOneTime: string;
  checkoutOneTimePrice: string;
  checkoutQuantityLabel: string;
  checkoutCurrentQuantity: string;
  checkoutPerUnit: string;
  checkoutCreditsCount: string;
  checkoutCustomCreditRange: string;
  checkoutAutoTopupEnable: string;
  checkoutAutoTopupThreshold: string;
  checkoutAutoTopupAmount: string;
  checkoutAutoTopupCost: string;
  checkoutPaymentMethod: string;
  checkoutUseDifferentMethod: string;
  checkoutSavedMethods: string;
  checkoutUseMethod: string;
  checkoutPaymentNotRequired: string;
  checkoutPromoCode: string;
  checkoutPromoApply: string;
  checkoutPromoRemove: string;
  checkoutPromoApplied: string;
  checkoutTaxId: string;
  checkoutTaxIdCountry: string;
  checkoutTaxIdType: string;
  checkoutTaxIdValue: string;
  checkoutTaxIdSaved: string;
  checkoutTaxIdError: string;
  checkoutTaxIdFormat: string;
  checkoutCustomFields: string;
  checkoutRequired: string;
  checkoutOptInAccept: string;
  checkoutSummary: string;
  checkoutDueToday: string;
  checkoutTotalPerMonth: string;
  checkoutTotalPerQuarter: string;
  checkoutTotalPerYear: string;
  checkoutProration: string;
  checkoutProrationBilledAtRenewal: string;
  checkoutProrationCharge: string;
  checkoutProrationChargeUnnamed: string;
  checkoutProrationCredit: string;
  checkoutProrationCreditUnnamed: string;
  checkoutProrationHideDetails: string;
  checkoutProrationShowDetails: string;
  checkoutDiscount: string;
  checkoutTax: string;
  checkoutCreditApplied: string;
  checkoutCreditRemaining: string;
  checkoutTrialEnds: string;
  checkoutScheduledChange: string;
  checkoutDisclaimerMonth: string;
  checkoutDisclaimerQuarter: string;
  checkoutDisclaimerYear: string;
  checkoutPricing: string;
  checkoutPricingError: string;
  checkoutPay: string;
  checkoutStartTrial: string;
  checkoutConfirm: string;
  checkoutConfirmPayment: string;
  checkoutFinalizing: string;
  checkoutFinalizeError: string;
  checkoutPaymentFailed: string;
  checkoutPaymentFailedHeld: string;
  checkoutUnpaid: string;
  checkoutPayInvoice: string;
};

export type StringKey = keyof ElementStrings;

/** A flat catalogue, the shape of both a host's `strings` and the defaults. */
export type StringCatalog = Record<string, string | undefined>;

/** The i18next plural suffixes a key can carry. */
type PluralSuffix = "zero" | "one" | "two" | "few" | "many" | "other";

/**
 * Copy overrides, on the provider or on an element. Plural spellings are
 * accepted so an override can vary by count rather than answering `1` and
 * `14` with the same words.
 */
export type StringOverrides = Partial<ElementStrings> &
  Partial<Record<`${StringKey}_${PluralSuffix}`, string>>;

/** Interpolation values, and `count` for the plural form. */
export type StringVars = Record<string, unknown>;

export type Translator = (key: StringKey, vars?: StringVars) => string;

/**
 * The English copy, and the fallback for anything a host does not answer.
 * It is a plain resource bundle, so it can be registered as one:
 *
 * ```ts
 * i18n.addResourceBundle("en", "schematic", DEFAULT_STRINGS);
 * ```
 *
 * Registering it is optional: the elements render the English themselves on
 * a miss.
 *
 * Also typed as a catalogue so plural variants can sit beside the bare key
 * they inflect.
 */
export const DEFAULT_STRINGS: ElementStrings & StringCatalog = {
  retry: "Try again",

  invoicesLoading: "Loading invoices",
  invoicesHeader: "Invoices",
  invoicesError: "There was a problem retrieving your invoices.",
  invoicesUnavailable: "Invoices are not available for this account.",
  invoicesEmpty: "No invoices created yet",
  invoicesSeeMore: "See more",
  invoicesSeeLess: "See less",
  invoicesLoadMore: "Load more",
  invoicesChargeTooltip: "Charge — you were billed this amount",
  invoicesCreditTooltip:
    "Credit — this amount was returned to your account, typically due to a plan change or proration",
  invoicesUndated: "View invoice",

  upcomingBillLoading: "Loading your next bill",
  upcomingBillHeader: "Next bill due {{date}}",
  upcomingBillError: "There was a problem retrieving your upcoming invoice.",
  upcomingBillUnavailable:
    "Your upcoming invoice is not available for this account.",
  upcomingBillEmpty: "No upcoming invoice",
  upcomingBillEstimate: "Estimated bill",
  upcomingBillBalanceApplied: "Applied balance towards next invoice",
  upcomingBillBalanceRemaining: "Remaining balance after next invoice",
  upcomingBillDiscount: "Discount",
  upcomingBillDiscountValue: "{{value}} off",
  // Looked up by the bare key with `{ count }`; English has two forms.
  upcomingBillDiscountRepeating: "{{value}} off for next {{count}} months",
  upcomingBillDiscountRepeating_one: "{{value}} off for next month",
  upcomingBillDiscountRepeating_other:
    "{{value}} off for next {{count}} months",

  paymentMethodsLoading: "Loading payment methods",
  paymentMethodsHeader: "Payment Details",
  paymentMethodsError: "Could not load payment methods",
  paymentMethodsUnavailable: "Payment methods are not available",
  paymentMethodsEmpty: "No payment method added yet",
  paymentMethodsEdit: "Edit",
  paymentMethodsAdd: "Add",
  paymentMethodsExpiresInMonths: "Expires in {{months}} mo",
  paymentMethodsExpired: "Expired",
  paymentMethodsCardEndingIn: "Card ending in",
  paymentMethodsApplePayEndingIn: "Apple Pay ending in",
  paymentMethodsGooglePayEndingIn: "Google Pay ending in",
  paymentMethodsApplePay: "Apple Pay",
  paymentMethodsGooglePay: "Google Pay",
  paymentMethodsAmazonPayAccount: "Amazon Pay account",
  paymentMethodsCashAppAccount: "CashApp account",
  paymentMethodsPayPalAccount: "PayPal account",
  paymentMethodsLinkAccount: "Link account",
  paymentMethodsBankAccount: "Bank account",
  paymentMethodsGeneric: "Payment method",
  paymentMethodsDialogTitle: "Edit payment details",
  paymentMethodsClose: "Close",
  paymentMethodsChooseDifferent: "Choose different payment method",
  paymentMethodsExpires: "Expires {{date}}",
  paymentMethodsSetDefault: "Set default",
  paymentMethodsRemove: "Remove",
  paymentMethodsAddNew: "Add new payment method",
  paymentMethodsSelectExisting: "Select existing payment method",
  paymentMethodsFormLoading: "Loading payment form",
  paymentMethodsFormError:
    "Unable to load payment form. Your browser's security or privacy settings may be blocking it. Please try a different browser or adjust your privacy settings.",
  paymentMethodsEmail: "Email",
  paymentMethodsEmailPlaceholder: "Enter email address",
  paymentMethodsSetupError:
    "Error initializing payment method change. Please try again.",
  paymentMethodsSave: "Save payment method",
  paymentMethodsSaving: "Loading",
  paymentMethodsSaveError:
    "A problem occurred while saving your payment method.",
  paymentMethodsSetDefaultError:
    "Error updating payment method. Please try again.",
  paymentMethodsRemoveError: "Error deleting payment method. Please try again.",

  includedFeaturesLoading: "Loading features",
  includedFeaturesHeader: "Included features",
  includedFeaturesError: "There was a problem retrieving your features.",
  includedFeaturesUnavailable: "Features are not available for this account.",
  includedFeaturesSeeAll: "See all",
  includedFeaturesHideAll: "Hide all",
  includedFeaturesExpires: "Expires {{date}}",
  includedFeaturesPerLicense:
    "Includes {{amount}} {{creditName}} per {{licenseName}}",

  meteredFeaturesLoading: "Loading usage",
  meteredFeaturesHeader: "Usage",
  meteredFeaturesError: "There was a problem retrieving your usage.",
  meteredFeaturesUnavailable: "Usage is not available for this account.",
  meteredFeaturesUsed: "{{amount}} {{units}} used",
  meteredFeaturesIncluded: "{{amount}} included",
  meteredFeaturesInUse: "{{amount}} used",
  meteredFeaturesLimitOf: "Limit of {{amount}}",
  meteredFeaturesNoLimit: "No limit",
  meteredFeaturesAddMore: "Add More",
  meteredFeaturesAdditional: "Additional",
  meteredFeaturesTier: "Tier",

  creditUsageLoading: "Loading credits",
  creditUsageHeader: "Credits",
  creditUsageError: "There was a problem retrieving your credits.",
  creditUsageUnavailable: "Credits are not available for this account.",
  creditUsageRemaining: "{{amount}} {{units}} remaining",
  creditUsageExtraUsed: "{{amount}} extra {{units}} used",
  creditUsageBuyMore: "Buy More",
  creditUsageSeeDetails: "See balance details",
  creditUsageHideDetails: "Hide balance details",
  creditUsageSeeAll: "See all ({{total}})",
  creditUsageHideAll: "Hide all",
  creditUsageGrantPlan: "{{amount}} {{item}} included in plan",
  creditUsageGrantBundle: "{{amount}} {{item}} bundle purchased {{createdAt}}",
  creditUsageGrantAutoTopup:
    "{{amount}} {{item}} auto-topup purchased {{createdAt}}",
  creditUsageGrantPromotional:
    "{{amount}} promotional {{item}} granted {{createdAt}}",
  creditUsageResets: "Resets {{date}}",
  creditUsageExpires: "Expires {{date}}",
  creditUsageComposition:
    "Your plan includes {{total}} {{creditName}}/{{period}} — {{perLicense}}.",
  creditUsageCompositionWithGrant:
    "Your plan includes {{total}} {{creditName}}/{{period}} — {{perLicense}} + {{companyGrant}}.",
  creditUsagePerLicense: "{{quantity}} {{licenseName}} × {{perUnit}}",
  creditUsageCompanyGrant: "{{amount}} company grant",
  creditUsageRenewsOn: "Renews on the {{day}}.",

  creditBundlesLoading: "Loading credit bundles",
  creditBundlesHeader: "Credit bundles",
  creditBundlesError: "There was a problem retrieving credit bundles.",
  creditBundlesEmpty: "No credit bundles for your plan",
  creditBundlesEmptyNote: "Contact your account team to add credits.",
  creditBundlesCredits: "{{amount}} {{credits}}",
  creditBundlesPerUnit: "{{price}} per {{credit}}",
  creditBundlesNeverExpire: "Never expire",
  creditBundlesExpireAfterDays: "Expire after {{count}} days",
  creditBundlesExpireAfterDays_one: "Expire after {{count}} day",
  creditBundlesExpireAfterDays_other: "Expire after {{count}} days",
  creditBundlesExpireAfterPeriods: "Expire after {{count}} billing periods",
  creditBundlesExpireAfterPeriods_one: "Expire after {{count}} billing period",
  creditBundlesExpireAfterPeriods_other:
    "Expire after {{count}} billing periods",
  creditBundlesExpirePeriodEnd: "Expire at period end",
  creditBundlesExpireNextPeriodEnd: "Expire at the end of next period",
  creditBundlesExpireTrialEnd: "Expire when the trial ends",
  creditBundlesBuyUnpriced: "Buy",
  creditBundlesBuyLabel: "Buy {{name}}",
  creditBundlesBuyPriceLabel: "Buy {{name}} for {{price}}",
  creditLogLoading: "Loading credit activity",
  creditLogHeader: "Credit activity",
  creditLogError: "There was a problem retrieving your credit activity.",
  creditLogUnavailable: "Credit activity is not available for this account.",
  creditLogEmpty: "No credit activity yet",
  creditLogSeeMore: "See full log",
  creditLogSeeLess: "See less",
  creditLogSeeAll: "See all",
  creditLogLoadMore: "Load more",
  creditLogToday: "Today, {{time}}",
  creditLogYesterday: "Yesterday, {{time}}",
  creditLogColumnDate: "Date",
  creditLogColumnActivity: "Activity",
  creditLogColumnCredit: "Credit",
  creditLogColumnBy: "By",
  creditLogColumnAmount: "Amount",
  creditLogActionUsage: "Usage",
  creditLogActionRefund: "Refund: {{feature}}",
  creditLogActionRefundUnnamed: "Refund",
  creditLogActionUsageAdjustment: "Usage adjustment",
  creditLogActionAutoTopup: "Auto top-up, {{bundle}}",
  creditLogActionAutoTopupUnnamed: "Auto top-up",
  creditLogActionPurchase: "Purchased {{bundle}}",
  creditLogActionPurchaseUnnamed: "Credits purchased",
  creditLogActionPlanGrant: "Plan grant",
  creditLogActionFreeGrant: "Free credits",
  creditLogActionAdjustmentGrant: "Credit adjustment",
  creditLogActionRollover: "Rolled over",
  creditLogActionExpired: "Unused grant expired",
  creditLogActionReset: "Unused credits reset",
  creditLogActionPlanChange: "Removed on plan change",
  creditLogActionLicenseRetired: "Removed with license",
  creditLogActionRemoved: "Credits removed",
  creditLogWhoAutoTopup: "Auto top-up",
  creditLogWhoPurchase: "Purchase",
  creditLogWhoPlan: "Plan",
  creditLogWhoManual: "Manual",

  overageLimitLoading: "Loading your overage limit",
  overageLimitHeader: "Overages",
  overageLimitError: "There was a problem retrieving your overage limit.",
  overageLimitUnavailable:
    "Your overage limit is not available for this account.",
  overageLimitRate: "{{rate}} per extra {{unit}}",
  overageLimitAmount: "{{amount}} {{units}}",
  overageLimitNoLimit: "No limit",
  overageLimitAbout: "About {{amount}}",
  overageLimitSourcePlanDefault: "your plan's default",
  overageLimitSourcePlan: "set by your plan",
  overageLimitSourceCompany: "set by you",
  overageLimitSourceProvider: "set by your provider",
  overageLimitSourceContract: "set by your contract",
  overageLimitExplainer:
    "When your plan's credits run out, extra usage is billed at the end of the period, up to this limit. After that, usage pauses.",
  overageLimitExplainerNoLimit:
    "When your plan's credits run out, extra usage is billed at the end of the period.",
  overageLimitNoUsage: "No extra usage yet",
  overageLimitUsed: "{{amount}} extra {{units}} used",
  overageLimitLeft: "{{amount}} left",
  overageLimitWarning:
    "You are close to your limit. Usage pauses at {{amount}} extra {{units}}.",
  overageLimitBlocked:
    "Limit reached. Extra usage is paused until you raise the limit or your invoice for it is paid.",
  overageLimitBlockedLocked:
    "Limit reached. Extra usage is paused until your invoice for it is paid.",
  overageLimitRenews: "Your plan's credits renew on {{date}}.",
  overageLimitCantChange: "You can't change this limit right now.",
  overageLimitPlanSets: "Your plan sets this limit.",
  overageLimitProviderSets: "Your provider sets this limit.",
  overageLimitContractSets: "Your contract sets this limit.",
  overageLimitChange: "Change limit",
  overageLimitReset: "Reset to plan default",
  overageLimitResetProvider: "Reset to your provider's limit",
  overageLimitUsePlanDefault: "Use plan default",
  overageLimitUseProvider: "Use your provider's limit",
  overageLimitRemove: "Remove limit",
  overageLimitField: "Limit",
  overageLimitFieldMax: "Your plan allows up to {{amount}} {{units}}.",
  overageLimitFieldMaxProvider:
    "Your provider allows up to {{amount}} {{units}}.",
  overageLimitFieldMoney: "About {{amount}}.",
  overageLimitInvalid: "Enter a number of {{units}} above zero.",
  overageLimitAboveMax: "Enter {{amount}} {{units}} or fewer.",
  overageLimitSave: "Save",
  overageLimitCancel: "Cancel",
  overageLimitSaveError: "Your limit could not be saved.",
  overageLimitResetError: "Your limit could not be reset.",
  overageLimitSwitch: "Allow overages",
  overageLimitOff: "Overages are off.",
  overageLimitOffExplainer:
    "Usage stops when your plan's credits run out. Turn overages on to keep working past that, billed per extra {{unit}}.",
  overageLimitOffSaved:
    "Your limit of {{amount}} {{units}} is saved for when you turn them back on.",
  overageLimitOffBilled: "{{amount}} extra {{units}} used, still billed",
  overageLimitOffBilledMoney:
    "{{amount}} extra {{units}} used · {{money}}, still billed",
  overageLimitConfirmTitle: "Turn off overages?",
  overageLimitConfirmBody:
    "You have used {{amount}} extra {{units}}. That {{money}} is still billed. Extra usage stops now.",
  overageLimitConfirmBodyNoMoney:
    "You have used {{amount}} extra {{units}}, which is still billed. Extra usage stops now.",
  overageLimitTurnOff: "Turn off",
  overageLimitKeepOn: "Keep on",
  overageLimitToggleError: "Your overages could not be changed.",
  creditBurndownLoading: "Loading usage history",
  creditBurndownHeader: "Credit burndown",
  creditBurndownError: "There was a problem retrieving your usage history.",
  creditBurndownUnavailable: "Usage history is not available for this account.",
  creditBurndownEmpty: "No usage this period.",
  creditBurndownNoCredits: "This account holds none of these credits.",
  creditBurndownBalance: "Balance",
  creditBurndownAdded: "Added",
  creditBurndownRemoved: "Removed",
  creditBurndownUsedPerDay: "Used per day",
  creditBurndownOther: "Other",
  creditBurndownTotal: "Usage",
  creditBurndownForecast: "At this rate you run out around {{date}}.",
  creditBurndownForecastBeforeReset:
    "At this rate you run out around {{date}}, before the {{reset}} reset.",
  creditBurndownForecastAfterReset:
    "At this rate you have enough until the {{reset}} reset.",
  creditBurndownDepleted: "None left.",
  creditBurndownPastZero: "None left. {{amount}} extra {{units}} used.",
  creditBurndownExtraUsed: "{{amount}} extra {{units}} used.",
  creditBurndownExtraUsedMoney: "{{amount}} extra {{units}} used · {{money}}.",
  creditBurndownExtraBilled:
    "None left. {{amount}} extra {{units}} used, still billed.",
  creditBurndownExtraBilledMoney:
    "None left. {{amount}} extra {{units}} used · {{money}}, still billed.",
  creditBurndownForecastLimit:
    "At this rate you reach your overage limit on {{date}}.",
  creditBurndownOverageBlocked:
    "Limit reached. Extra usage is paused until you raise the limit or your invoice is paid.",
  creditBurndownOverageBlockedLocked:
    "Limit reached. Extra usage is paused until your invoice is paid.",
  creditBurndownOverageLimit: "Overage limit {{limit}}",
  creditBurndownInvoicePaid: "Invoice paid",
  creditBurndownForgiven: "Forgiven",
  creditBurndownAddCredits: "Add credits",
  creditBurndownChartLabel: "Usage by day, {{start}} to {{end}}",
  creditBurndownColumnDate: "Date",
  creditBurndownRange: "{{start}} to {{end}}",

  usageControlsLoading: "Loading usage controls",
  usageControlsHeader: "Usage controls",
  usageControlsError: "There was a problem retrieving usage controls.",
  usageControlsEmpty: "No usage controls",
  usageControlsEmptyNote: "Everyone shares the company balance.",
  usageControlsAdd: "Add a policy",
  usageControlsEdit: "Edit",
  usageControlsEditLabel: "Edit limit for {{scope}}: {{cap}}",
  usageControlsEveryone: "Everyone",
  usageControlsEveryoneAt: "Everyone at {{company}}",
  usageControlsUnknownUser: "Unknown user",
  usageControlsPerHour: "{{amount}} {{credits}} per hour",
  usageControlsPerDay: "{{amount}} {{credits}} per day",
  usageControlsPerWeek: "{{amount}} {{credits}} per week",
  usageControlsPerMonth: "{{amount}} {{credits}} per month",
  usageControlsPerBillingPeriod: "{{amount}} {{credits}} per billing period",
  usageControlsPerUse: "{{amount}} {{credits}} per use",
  usageControlsResets: "Resets {{when}}",
  usageControlsNearLimit: "Near limit · {{used}} of {{limit}}",
  usageControlsLimitReached: "Limit reached · {{used}} of {{limit}}",
  usageControlsAddTitle: "Add a policy",
  usageControlsEditTitle: "Edit policy",
  usageControlsClose: "Close",
  usageControlsAppliesTo: "Applies to",
  usageControlsOnePerson: "One person",
  usageControlsPerson: "Person",
  usageControlsChoosePerson: "Choose a person",
  usageControlsNoPeople: "This company has no people yet.",
  usageControlsPeopleShown:
    "Showing {{shown}} of {{total}} people: those who use these credits most.",
  usageControlsPeopleLoading: "Loading people…",
  usageControlsPeopleError: "There was a problem loading people.",
  usageControlsCredit: "Credit",
  usageControlsKind: "Limit",
  usageControlsKindWindow: "Per period",
  usageControlsKindPerUse: "Per use",
  usageControlsPeriod: "Period",
  usageControlsHourly: "Hourly",
  usageControlsDaily: "Daily",
  usageControlsWeekly: "Weekly",
  usageControlsMonthly: "Monthly",
  usageControlsBillingPeriod: "Billing period",
  usageControlsAmount: "Amount ({{credits}})",
  usageControlsPreviewWindow:
    "Up to {{amount}} {{credits}} {{period}}, resets {{when}}",
  usageControlsPreviewPerUse: "Up to {{amount}} {{credits}} on any one use",
  usageControlsPreviewHour: "an hour",
  usageControlsPreviewDay: "a day",
  usageControlsPreviewWeek: "a week",
  usageControlsPreviewMonth: "a month",
  usageControlsPreviewBillingPeriod: "a billing period",
  usageControlsTaken: "Already has a limit",
  usageControlsTakenPeriods:
    "Periods that already have a limit are turned off.",
  usageControlsTakenPerUse: "This already has a per-use limit.",
  usageControlsSave: "Save",
  usageControlsCancel: "Cancel",
  usageControlsRemove: "Remove",
  usageControlsRemoveConfirm: "Remove this limit?",
  usageControlsRemoveYes: "Remove",
  usageControlsRemoveNo: "Keep",
  usageControlsSaveError: "There was a problem saving this limit.",
  usageControlsDuplicateError:
    "There is already a limit for that period. Edit that one instead.",
  usageControlsRemoveError: "There was a problem removing this limit.",
  balanceBadgeLoading: "Loading credit balance",
  balanceBadgeAmount: "{{amount}} {{units}}",
  balanceBadgeResetsOn: "Resets {{date}}",
  balanceBadgeResetsAt: "Resets {{time}}",
  balanceBadgeUnlocksOn: "Unlocks {{date}}",
  balanceBadgeUnlocksAt: "Unlocks {{time}}",
  balanceBadgeOutOf: "Out of {{units}}",
  balanceBadgeLimitReachedHourly: "Hourly limit reached",
  balanceBadgeLimitReachedDaily: "Daily limit reached",
  balanceBadgeLimitReachedWeekly: "Weekly limit reached",
  balanceBadgeLimitReachedMonthly: "Monthly limit reached",
  balanceBadgeLeft: "{{remaining}} of {{total}} {{units}} left.",
  balanceBadgeResetsExact: "Resets {{dateTime}}.",
  balanceBadgeLimitUser:
    "Your {{period}} limit: {{consumed}} of {{limit}} used.",
  balanceBadgeLimitCompany:
    "Your team's {{period}} limit: {{consumed}} of {{limit}} used.",
  balanceBadgePeriodHourly: "hourly",
  balanceBadgePeriodDaily: "daily",
  balanceBadgePeriodWeekly: "weekly",
  balanceBadgePeriodMonthly: "monthly",
  balanceBadgePerUse: "Up to {{limit}} {{units}} per use.",
  balanceBadgeExtraUsed: "{{amount}} extra {{units}} used",
  balanceBadgeOverageReached: "Overage limit reached",
  balanceBadgeOverage: "{{amount}} extra {{units}} used of {{limit}} allowed.",
  balanceBadgeOverageNoLimit:
    "{{amount}} extra {{units}} used, billed at the end of the period.",
  balanceBadgeLimitsError: "Spend limits couldn't be loaded.",
  balanceBadgeMeterUsed: "{{percent}}% used",
  balanceBadgeMeterLimit: "{{percent}}% of the {{period}} limit used",
  balanceBadgeMeterOverage: "{{percent}}% of the overage limit used",

  planManagerLoading: "Loading your plan",
  planManagerError: "There was a problem retrieving your plan.",
  planManagerUnavailable: "Your plan is not available for this account.",
  planManagerTrialEndsIn: "Trial ends in {{amount}} {{units}}",
  planManagerTrialEndsSoon: "Trial ends in less than a minute",
  planManagerTrialEnded: "Your trial has ended",
  // The trial countdown's units, looked up by the bare key with `{ count }`.
  planManagerDays: "days",
  planManagerDays_one: "day",
  planManagerDays_other: "days",
  planManagerHours: "hours",
  planManagerHours_one: "hour",
  planManagerHours_other: "hours",
  planManagerMinutes: "minutes",
  planManagerMinutes_one: "minute",
  planManagerMinutes_other: "minutes",
  planManagerCanceled: "Subscription canceled",
  planManagerAccessEnds: "Access to {{plan}} will end on {{date}}.",
  planManagerPlanFallback: "plan",
  planManagerCustomAwaiting: "Pay to activate {{plan}}",
  planManagerCustomAwaitingDescription:
    "Pay the invoice to activate your custom plan. Due by {{date}}.",
  planManagerCustomDue: "Pay by {{date}} to keep {{plan}}",
  planManagerCustomDueDescription:
    "Access to {{plan}} will end on {{date}} unless the invoice is paid.",
  planManagerYourPlan: "your plan",
  planManagerPayNow: "Pay now",
  planManagerDowngradeScheduled: "Downgrade to {{plan}} scheduled",
  planManagerUsageBased: "Usage-based",
  planManagerFree: "Free",
  planManagerAddOns: "Add-ons",
  planManagerAdditional: "Additional",
  planManagerTierBased: "Tier-based",
  planManagerCreditsInPlan: "Credits in plan",
  planManagerCreditsError: "There was a problem retrieving your credits.",
  planManagerCreditsLoading: "Loading your credits",
  planManagerTopUps: "Top-ups",
  planManagerCreditBundles: "Credit bundles",
  planManagerPromotionalCredits: "Promotional credits",
  planManagerChangePlan: "Change plan",
  planManagerCredits: "{{amount}} {{creditName}}",
  planManagerCreditsPerPeriod: "{{amount}} {{creditName}} per {{period}}",
  planManagerCreditsPerLicense: "{{amount}} {{creditName}} per {{licenseName}}",
  planManagerCreditsPlusPerPeriod: "+ {{amount}} {{creditName}} per {{period}}",
  planManagerLicensesTimesCredits:
    "{{quantity}} {{licenseName}} × {{perUnit}} = {{total}} {{creditName}}/{{period}}",
  planManagerLicensesTimesCreditsPlusCompany:
    "{{quantity}} {{licenseName}} × {{perUnit}} + {{fixed}} = {{total}} {{creditName}}/{{period}}",
  planManagerUsed: "{{amount}} used",
  planManagerAutoTopup: "Auto top-up",
  planManagerAutoTopupDisabled: "Auto top-up disabled for {{unit}}",
  planManagerAutoTopupAdds:
    "Adds {{amount}} {{unit}} when {{threshold}} remaining in balance",
  planManagerAutoTopupTip:
    "When credit balance reaches {{threshold}} remaining, an auto top-up of {{amount}} credits will be processed.",
  planManagerEdit: "Edit",
  planManagerSeeAll: "See all ({{total}})",
  planManagerHideAll: "Hide all",

  pricingTableLoading: "Loading plans",
  pricingTableError: "Plans could not be loaded.",
  pricingTableUnavailable: "Plans are not available for this account.",
  pricingTablePlans: "Plans",
  pricingTableAddOns: "Add-ons",
  pricingTableCurrency: "Currency",
  pricingTablePeriod: "Billing period",
  pricingTableBilledMonthly: "Billed monthly",
  pricingTableBilledQuarterly: "Billed quarterly",
  pricingTableBilledYearly: "Billed yearly",
  pricingTableFree: "Free",
  pricingTableUsageBased: "Usage-based",
  pricingTableCustomPlan: "Custom",
  pricingTableCustomPrice: "Custom price",
  pricingTableTalkToSupport: "Talk to support",
  pricingTableActive: "Active",
  pricingTableTrialLeft: "{{days}} days left in trial",
  pricingTableTrialLeft_one: "{{days}} day left in trial",
  pricingTableTrialLeft_other: "{{days}} days left in trial",
  pricingTableCurrentPlan: "Current plan",
  pricingTableChoosePlan: "Choose plan",
  pricingTableOverLimit: "Over plan limit",
  pricingTableOverLimitDetail: "{{features}} usage is over the limit.",
  pricingTableChooseAddOn: "Choose add-on",
  pricingTableChangeAddOn: "Change add-on",
  pricingTableRemoveAddOn: "Remove add-on",
  pricingTableEverythingIn: "Everything in {{plan}}, plus",
  pricingTableSeeAll: "See all",
  pricingTableHideAll: "Hide all",
  pricingTableTierBased: "Tier-based",
  pricingTableThen: "then {{price}}",
  pricingTableCredits: "{{amount}} {{creditName}}",
  pricingTableCreditsPerPeriod: "{{amount}} {{creditName}} per {{period}}",
  pricingTableCreditsPerLicense:
    "{{amount}} {{creditName}} per {{licenseName}}",
  pricingTableCreditsPerLicensePerPeriod:
    "{{amount}} {{creditName}} per {{licenseName}} per {{period}}",
  pricingTableCreditsPlus: "Plus {{amount}} {{creditName}} for your company",
  pricingTableCreditsPlusPerPeriod:
    "Plus {{amount}} {{creditName}} per {{period}} for your company",
  pricingTableSaveYearly: "Save up to {{percent}} with yearly billing",
  pricingTableSaveQuarterly: "Save up to {{percent}} with quarterly billing",
  pricingTableSavingYearly: "You are saving {{percent}} with yearly billing",
  pricingTableSavingQuarterly:
    "You are saving {{percent}} with quarterly billing",
  pricingTableUnitsPerPeriod: "{{amount}} {{units}} per {{period}}",
  pricingTablePerUnitPerPeriod: "{{cost}} per {{unit}} per {{period}}",
  pricingTablePerPackagePerPeriod:
    "{{cost}} per {{size}} {{units}} per {{period}}",
  pricingTablePerUse: "{{amount}} {{credits}} per {{unit}}",
  pricingTableUpTo: "Up to {{amount}} {{units}}",
  pricingTableUpToPerPeriod: "Up to {{amount}} {{units}} per {{period}}",

  unsubscribeButton: "Unsubscribe",
  unsubscribeTitle: "Cancel subscription",
  unsubscribeAccessUntil:
    "You will retain access to your plan until the end of the billing period, on {{date}}",
  unsubscribeNotReady: "Not ready to cancel?",
  unsubscribeManagePlan: "Manage plan",
  unsubscribePlan: "Plan",
  unsubscribeAddOns: "Add-ons",
  unsubscribeMonthlyTotal: "Monthly total:",
  unsubscribeQuarterlyTotal: "Quarterly total:",
  unsubscribeYearlyTotal: "Yearly total:",
  unsubscribeConfirm: "Cancel subscription",
  unsubscribeFailed: "Unsubscribe failed",
  unsubscribeClose: "Close",
  unsubscribeError: "There was a problem retrieving your subscription.",
  unsubscribeUnavailable:
    "Your subscription is not available for this account.",

  usageByUserHeader: "Usage by user",
  usageByUserTotal: "{{amount}} used by your team this period",
  usageByUserError: "There was a problem retrieving usage by user.",
  usageByUserUnattributed: "Unattributed",
  // Looked up by the bare key with `{ count }`; `shown` is the count formatted.
  usageByUserMore: "plus {{shown}} more",
  usageByUserShowTop: "Show top {{shown}} users",
  usageByUserShowTop_one: "Show top {{shown}} user",
  usageByUserShowTop_other: "Show top {{shown}} users",
  usageByUserShowAllCount: "Show all {{shown}} users",
  usageByUserShowAllCount_one: "Show all {{shown}} user",
  usageByUserShowAllCount_other: "Show all {{shown}} users",
  usageByUserShowAll: "Show all",
  usageByUserShowFewer: "Show fewer",

  // Shared by the usage elements.
  usageUnits: "{{amount}} {{units}}",
  usagePerUnit: "{{cost}} per {{unit}}",
  usagePerPackage: "{{cost}} per {{size}} {{units}}",
  usageTierUpTo: "Up to {{amount}} {{feature}} in this tier",
  usageTierUnlimited: "Unlimited {{feature}} in this tier",
  usagePerUse: "{{amount}} {{units}} per use",
  usageUnlimited: "Unlimited {{item}}",
  usageUnitPricePerPeriod: "{{cost}}/{{unit}}/{{period}}",
  usagePackagePricePerPeriod: "{{cost}}/{{size}} {{units}}/{{period}}",
  usageUsed: "{{amount}} {{units}} used",
  usageResets: "Resets {{date}}",
  usageLimited: "{{amount}} of {{allocation}} used",
  usageUnlimitedUsed: "{{amount}} used",
  usageHardLimitLabel: "Limit",
  usageHardLimit: "Up to a limit of {{amount}} {{units}}",
  usageTieredPricingLabel: "Tiered pricing",
  usageTiersVolume: "Price by unit based on final tier reached.",
  usageTiersGraduated: "Tiers apply progressively as quantity increases.",
  periodMonthShort: "mo",
  periodQuarterShort: "qtr",
  periodYearShort: "yr",
  periodDay: "day",
  periodWeek: "week",
  periodMonth: "month",
  periodQuarter: "quarter",
  periodYear: "year",

  checkoutTitle: "Checkout",
  checkoutClose: "Close",
  checkoutLoading: "Loading checkout",
  checkoutError: "There was a problem loading checkout.",
  checkoutUnavailable: "Checkout is not available for this account.",
  checkoutStepsLabel: "Checkout steps",
  checkoutStepPlan: "Plan",
  checkoutStepAutoTopup: "Auto top-up",
  checkoutStepUsage: "Quantity",
  checkoutStepAddOns: "Add-ons",
  checkoutStepAddOnUsage: "Add-on quantity",
  checkoutStepCredits: "Credits",
  checkoutStepPayment: "Checkout",
  checkoutNext: "Next: {{step}}",
  checkoutBack: "Back",
  checkoutPeriodMonth: "Monthly",
  checkoutPeriodQuarter: "Quarterly",
  checkoutPeriodYear: "Yearly",
  checkoutPerMonth: "/month",
  checkoutPerQuarter: "/quarter",
  checkoutPerYear: "/year",
  checkoutPeriodLabel: "Billing period",
  checkoutSavingsQuarter: "Save {{percent}} with quarterly billing",
  checkoutSavingsYear: "Save {{percent}} with yearly billing",
  checkoutCurrencyLabel: "Currency",
  checkoutFree: "Free",
  checkoutCurrentPlan: "Current plan",
  checkoutSelect: "Select",
  checkoutSelected: "Selected",
  checkoutTrialDays: "{{count}} day free trial",
  checkoutTrialDays_one: "{{count}} day free trial",
  checkoutTrialDays_other: "{{count}} day free trial",
  checkoutTrialToggle: "Start with a free trial",
  checkoutPlanOverLimit: "Over plan limit",
  checkoutPlanOverLimitFeatures: "Over the plan limit for {{features}}",
  checkoutPlanDowngradeBlocked: "Downgrade not permitted",
  checkoutTalkToSupport: "Talk to us",
  checkoutCustomPlan: "Custom plan",
  checkoutCustomPlanPrice: "Custom pricing",
  checkoutPlanNotPriced: "Not available for this billing period",
  checkoutAddOnsEmpty: "No add-ons are available for this plan.",
  checkoutAdd: "Add",
  checkoutRemove: "Remove",
  checkoutOneTime: "One-time",
  checkoutOneTimePrice: "one time",
  checkoutQuantityLabel: "Quantity of {{name}}",
  checkoutCurrentQuantity: "Currently {{count}}",
  checkoutPerUnit: "{{price}} each",
  checkoutCreditsCount: "{{count}} {{credits}}",
  checkoutCustomCreditRange: "{{min}}–{{max}}",
  checkoutAutoTopupEnable: "Top up {{credits}} automatically",
  checkoutAutoTopupThreshold: "When the balance falls below",
  checkoutAutoTopupAmount: "Buy",
  checkoutAutoTopupCost: "{{cost}} per top-up",
  checkoutPaymentMethod: "Payment method",
  checkoutUseDifferentMethod: "Use a different payment method",
  checkoutSavedMethods: "Other payment methods on file",
  checkoutUseMethod: "Use",
  checkoutPaymentNotRequired: "No payment is needed today.",
  checkoutPromoCode: "Promo code",
  checkoutPromoApply: "Apply",
  checkoutPromoRemove: "Remove",
  checkoutPromoApplied: "{{code}} applied",
  checkoutTaxId: "Tax ID",
  checkoutTaxIdCountry: "Country",
  checkoutTaxIdType: "Type",
  checkoutTaxIdValue: "Tax ID number",
  checkoutTaxIdSaved: "Tax ID saved",
  checkoutTaxIdError: "There was a problem saving your tax ID.",
  checkoutTaxIdFormat: "Double-check this matches the format {{example}}.",
  checkoutCustomFields: "Additional details",
  checkoutRequired: "Required",
  checkoutOptInAccept: "I agree",
  checkoutSummary: "Summary",
  checkoutDueToday: "Due today",
  checkoutTotalPerMonth: "Total per month",
  checkoutTotalPerQuarter: "Total per quarter",
  checkoutTotalPerYear: "Total per year",
  checkoutProration: "Proration",
  checkoutProrationBilledAtRenewal:
    "Prorated changes are billed on your next invoice, {{date}}.",
  checkoutProrationCharge: "Remaining time on {{name}}",
  checkoutProrationChargeUnnamed: "Remaining time",
  checkoutProrationCredit: "Unused time on {{name}}",
  checkoutProrationCreditUnnamed: "Unused time",
  checkoutProrationHideDetails: "Hide details",
  checkoutProrationShowDetails: "Show details",
  checkoutDiscount: "Discount",
  checkoutTax: "Tax",
  checkoutCreditApplied: "Credit applied",
  checkoutCreditRemaining:
    "{{amount}} in credit will be applied to your future invoices.",
  checkoutTrialEnds: "Your trial ends {{date}}; you will be charged then.",
  checkoutScheduledChange: "This change takes effect {{date}}.",
  checkoutDisclaimerMonth: "Renews monthly until cancelled.",
  checkoutDisclaimerQuarter: "Renews quarterly until cancelled.",
  checkoutDisclaimerYear: "Renews yearly until cancelled.",
  checkoutPricing: "Updating price",
  checkoutPricingError: "There was a problem pricing this checkout.",
  checkoutPay: "Pay now",
  checkoutStartTrial: "Start trial",
  checkoutConfirm: "Confirm",
  checkoutConfirmPayment: "Confirm payment",
  checkoutFinalizing: "Processing",
  checkoutFinalizeError: "There was a problem completing checkout.",
  checkoutPaymentFailed: "The payment was not completed: {{message}}",
  checkoutPaymentFailedHeld:
    "The payment was not completed: {{message}} Your plan has not changed.",
  checkoutUnpaid: "Your plan has changed, but the payment failed: {{message}}",
  checkoutPayInvoice: "Pay invoice",
};

/**
 * Passed to a host's `translate` as `defaultValue` so a miss is detectable
 * from a stack that answers every key. The leading NUL is nothing a real
 * catalogue would contain.
 */
export const MISSING_STRING = "\u0000schematic:missing";

/**
 * Fills `{{name}}` placeholders, i18next style. A placeholder with no value
 * is left as written so the omission is visible.
 */
export function interpolate(template: string, vars?: StringVars): string {
  if (vars === undefined || !template.includes("{{")) {
    return template;
  }
  return template.replace(/\{\{(\w+)\}\}/g, (whole, name: string) => {
    const value = vars[name];
    return value === undefined || value === null ? whole : String(value);
  });
}

/** `other` when `Intl` rejects the locale. */
function pluralCategory(count: number, locale: string): Intl.LDMLPluralRule {
  try {
    return new Intl.PluralRules(locale).select(count);
  } catch {
    return "other";
  }
}

/**
 * `locale` is the language the catalogue is written in, since that decides
 * its plural forms: English for the defaults, the resolved locale for a
 * host's overrides. Returns `undefined` on a miss so callers can fall
 * through to the next source.
 */
export function lookup(
  catalog: StringCatalog | undefined,
  key: string,
  vars?: StringVars,
  locale: string = DEFAULT_STRINGS_LOCALE,
): string | undefined {
  if (catalog === undefined) {
    return undefined;
  }
  const count = vars?.count;
  const template =
    typeof count === "number"
      ? (catalog[`${key}_${pluralCategory(count, locale)}`] ??
        catalog[`${key}_other`] ??
        catalog[key])
      : catalog[key];
  return template === undefined ? undefined : interpolate(template, vars);
}

/**
 * Bottoms out at the key itself, so the `Translator` return type holds even
 * for a key the catalogue lacks.
 */
export function defaultString(key: StringKey, vars?: StringVars): string {
  return lookup(DEFAULT_STRINGS, key, vars) ?? DEFAULT_STRINGS[key] ?? key;
}

export type { Translate };
