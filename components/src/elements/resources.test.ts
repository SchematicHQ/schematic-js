import { Checkout } from "./Checkout";
import { CreditBundles } from "./CreditBundles";
import { CreditBurndown } from "./CreditBurndown";
import { CreditLog } from "./CreditLog";
import { CreditUsage } from "./CreditUsage";
import { IncludedFeatures } from "./IncludedFeatures";
import { Invoices } from "./Invoices";
import { MeteredFeatures } from "./MeteredFeatures";
import { OverageLimit } from "./OverageLimit";
import { PaymentMethods } from "./PaymentMethods";
import { PlanManager } from "./PlanManager";
import { PricingTable } from "./PricingTable";
import { UnsubscribeButton } from "./UnsubscribeButton";
import { UpcomingBill } from "./UpcomingBill";
import { UsageControls } from "./UsageControls";
import { billingResources, type ReadsBillingResources } from "./common";

/**
 * What each element declares it reads is what its hook asks the store for.
 * A page prefetches by this list, so an element reading a resource it does
 * not declare would fetch after hydration, and one declaring a resource it
 * does not read would prefetch for nothing.
 */
describe("what the elements read", () => {
  test("each element names its resources", () => {
    expect(Invoices.resources).toEqual(["invoices"]);
    expect(UpcomingBill.resources).toEqual(["upcomingInvoice"]);
    expect(PaymentMethods.resources).toEqual(["paymentMethods"]);
    expect(IncludedFeatures.resources).toEqual(["featureUsage"]);
    expect(MeteredFeatures.resources).toEqual(["featureUsage"]);
    expect(CreditUsage.resources).toEqual(["creditBalances"]);
    expect(CreditLog.resources).toEqual(["creditLedger"]);
    expect(CreditBundles.resources).toEqual(["catalog", "company"]);
    expect(OverageLimit.resources).toEqual(["creditBalances"]);
    expect(CreditBurndown.resources).toEqual(["creditBalances"]);
    expect(UsageControls.resources).toEqual([
      "spendPolicies",
      "creditBalances",
      "company",
    ]);
    expect(PlanManager.resources).toEqual([
      "company",
      "featureUsage",
      "creditBalances",
    ]);
    expect(UnsubscribeButton.resources).toEqual(["company", "featureUsage"]);
    expect(Checkout.resources).toEqual([
      "catalog",
      "company",
      "paymentMethods",
      "featureUsage",
    ]);
    expect(PricingTable.resources).toEqual([
      "catalog",
      "publicCatalog",
      "company",
    ]);
  });

  test("billingResources collects them once each, in the order given", () => {
    expect(
      billingResources(UpcomingBill, Invoices, PaymentMethods, UpcomingBill),
    ).toEqual(["upcomingInvoice", "invoices", "paymentMethods"]);
    expect(billingResources()).toEqual([]);
    const custom: ReadsBillingResources = {
      resources: ["invoices", "upcomingInvoice"],
    };
    expect(billingResources(custom, Invoices)).toEqual([
      "invoices",
      "upcomingInvoice",
    ]);
  });
});
