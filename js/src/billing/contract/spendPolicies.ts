/**
 * `/company/credits/spend-policies`. The wire shapes are generated from the
 * API's spec by scripts/generate-billing-api.sh and re-exported here under
 * their domain names. The DataStream client already exports
 * `CreditSpendPolicy` for the policies binding the current user, so these
 * read `SpendPolicy`.
 */

import type {
  CompanySpendPolicyCreditResponseData,
  CompanySpendPolicyResponseData,
  CompanySpendPolicyUserResponseData,
  CreditSpendWindowUnit,
} from "../api/generated/models";

export type {
  CompanySpendPolicyCreditResponseData,
  CompanySpendPolicyResponseData,
  CompanySpendPolicyUserResponseData,
};
export { CreditSpendWindowUnit as SpendWindowUnit } from "../api/generated/models";

/**
 * One cap on a company's spend of a credit:
 *
 * * `scopeType` is `company` for the whole company, `user` for one member,
 *   who is on `user`.
 * * A policy caps either a window (`windowAmount` per `windowUnit`) or a
 *   single draw (`maxPerDraw`), never both.
 * * `consumed`, `headroom` and `resetsAt` are set on window caps only.
 * * `billing_period` windows are company-only.
 * * `credit` is null if the credit is gone, and `user` if the member is.
 */
export type SpendPolicy = CompanySpendPolicyResponseData;

/**
 * A new policy: a per-use cap (`maxPerDraw`) or a window cap (`windowAmount`
 * per `windowUnit`), never both. Leave out `userId` to cap the whole company.
 */
export type SpendPolicyInput = {
  creditId: string;
  userId?: string;
} & (
  | { maxPerDraw: number; windowAmount?: never; windowUnit?: never }
  | {
      maxPerDraw?: never;
      windowAmount: number;
      windowUnit: CreditSpendWindowUnit;
    }
);

/**
 * What an edit may change. A policy's credit, scope and kind are fixed: a
 * window cap takes no `maxPerDraw`, and a per-draw cap no window.
 */
export interface SpendPolicyChanges {
  maxPerDraw?: number;
  windowAmount?: number;
  windowUnit?: CreditSpendWindowUnit;
}
