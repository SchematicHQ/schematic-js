/**
 * `GET /company/credits/{credit_id}/history` and
 * `GET /company/usage/{feature_id}/history`. The wire shapes are generated from
 * the API's spec by scripts/generate-billing-api.sh and re-exported here under
 * their domain names.
 */

import type {
  CompanyCreditUsageHistoryDayResponseData,
  CompanyCreditUsageHistoryEventResponseData,
  CompanyCreditUsageHistoryFeatureResponseData,
  CompanyCreditUsageHistoryRecentDayResponseData,
  CompanyCreditUsageHistoryResponseData,
  CompanyFeatureUsageHistoryDayResponseData,
  CompanyFeatureUsageHistoryRecentDayResponseData,
  CompanyFeatureUsageHistoryResponseData,
} from "../api/generated/models";

export type {
  CompanyCreditUsageHistoryDayResponseData,
  CompanyCreditUsageHistoryEventResponseData,
  CompanyCreditUsageHistoryFeatureResponseData,
  CompanyCreditUsageHistoryRecentDayResponseData,
  CompanyCreditUsageHistoryResponseData,
  CompanyFeatureUsageHistoryDayResponseData,
  CompanyFeatureUsageHistoryRecentDayResponseData,
  CompanyFeatureUsageHistoryResponseData,
};
export { CreditEventType, UsageHistoryPeriod } from "../api/generated/models";

/**
 * One credit's balance by UTC day, oldest first. What the server has already
 * decided:
 *
 * * `billing` spans the credit's live grants, from the earliest one's start
 *   to now, or the last 30 days when it has none; `30d` and `7d` end today.
 * * Each day's `balance` is its closing balance, and `openingBalance` the
 *   balance before the first day. Both follow the grants the company owns: a
 *   parent's include its children's draws on its grants, and a child's leave
 *   out its draws on its parent's.
 * * `consumed` counts usage only; holding credits and releasing them move the
 *   balance without adding to it.
 * * `events` are the grants and zero-outs inside the window; transfers
 *   between grants are left out, as they leave the balance where it was.
 * * `recentDays` are the last seven UTC days through today whatever the
 *   window, so a forecast reads a full week in a period's first days.
 * * `firstActiveAt` is when the company was first granted the credit, live
 *   or not; absent when it never was.
 * * `external` — the ledger lives with the billing provider, and `days` and
 *   `recentDays` are empty.
 */
export type CreditUsageHistory = CompanyCreditUsageHistoryResponseData;

export type CreditUsageHistoryDay = CompanyCreditUsageHistoryDayResponseData;

export type CreditUsageHistoryEvent =
  CompanyCreditUsageHistoryEventResponseData;

export type CreditUsageHistoryFeature =
  CompanyCreditUsageHistoryFeatureResponseData;

export type CreditUsageHistoryRecentDay =
  CompanyCreditUsageHistoryRecentDayResponseData;

/**
 * One event-based feature's usage by UTC day, oldest first, through today.
 * For `billing` the window is the feature's current metric period, so
 * `endTime` is when it resets and can be in the future. `periodToDate` is the
 * metric period's running total, which restarts when a period does; in the
 * current period it ends today on the usage counted toward the limit. `limit`
 * is absent when the company's allocation is unlimited. `recentDays` are the
 * last seven UTC days' usage through today whatever the window, and
 * `firstActiveAt` when the company first used the feature.
 */
export type FeatureUsageHistory = CompanyFeatureUsageHistoryResponseData;

export type FeatureUsageHistoryDay = CompanyFeatureUsageHistoryDayResponseData;

export type FeatureUsageHistoryRecentDay =
  CompanyFeatureUsageHistoryRecentDayResponseData;
