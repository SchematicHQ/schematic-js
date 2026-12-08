# OverageLimit

How far past zero a credit the company's plan bills at the end of the period may go before usage pauses: the limit in force, what it would cost, and the extra usage not yet paid for. Where the plan allows, the company changes the limit in place, returns it to the plan's default, or turns overages off so usage stops at zero.

## Hooks and derivation

`useOverageLimit({ creditId })` reads the credit balances (`GET /company/credits`) and picks one credit's `overdraft`, which the server sends only for a credit the plan bills in arrears. Without `creditId` it takes the company's only such credit. `data` is `{ balance, overdraft }`; `null` once the balances load when there is no such credit, or when several have one and no `creditId` picked one, which `ambiguous` reports; `undefined` until they load. `pickOverageCredit(balances, creditId)` is the same rule as a pure function. A 404 means the account is not on the `company-context-api` flag and surfaces as an error.

`overdraft` carries, in credits: `overdraftLimit` (the limit in force, `null` for none), `planDefaultLimit`, `companyLimit`, `adminLimit`, `maxLimit` (the most the company may set: the plan's `planMaxLimit`, or the provider's cap when lower; `null` for no maximum) and `debt` (credits used past zero). `limitSource` says whether the plan, the company, the provider's cap or the company's contract set the limit, which the card words as "set by your provider" for a cap and "set by your contract" for a contract. A contract's limit is money shared across credits, so under one `overdraftLimit` is the debt plus the contract's remaining room and moves with usage. A company limit the plan's maximum holds down counts as the plan's. A cap only ever lowers the limit. `canChangeLimit` says whether the plan lets the company set its own, and `canDisablePostpaid` whether it lets the company turn overages off. `postpaidEnabled` is false once the company or the provider turned them off: `overdraftLimit` is then 0 and `overdraftLimitWhenOn` is the limit that applies again once they are back on, under a contract the contract's figure when that binds. `postpaidRatePerUnit` prices one credit in `currency`'s minor unit, with `postpaidRatePerUnitDecimal` for rates finer than one.

`save({ overdraftLimit })` sets the company's own limit and `save({ postpaidEnabled })` turns overages on or off (`PUT /company/credits/:credit_id/overdraft`) and `reset()` clears it (`DELETE` on the same route), leaving the plan's default or the provider's cap, whichever is lower; the balances reload once either lands. Both reject with the failure and record it on `mutationError`, with `isMutating` true while one is in flight. The server refuses a limit of zero or less, one above `maxLimit` or 9,999,999,999, a limit change where `canChangeLimit` is false, and turning overages off where `canDisablePostpaid` is false. Turning them back on is always accepted. Charges accrued before overages go off still invoice. A host's own `billingClient` without `updateCreditOverdraft` and `resetCreditOverdraft`, a provider given only `initialData`, or a `BillingDataProvider` without both actions reads the limit but cannot change it; `canWrite` is false then, and the card shows no actions.

`deriveOverageLimit` turns `{ balance, overdraft }` into display parts: the limit, the plan's default, the maximum and what was used, each as credits with the credit's name for that amount and the money beside it (`null` without a rate or currency), what is left, the percent used, a `tone` (`ok`, `warning` from `warnAt`, `blocked` at the limit), `postpaidEnabled` and `canTogglePostpaid` (the switch: `allowEdit`, and the plan allows it or overages are already off; while off, `limit` is the one that comes back), who set the limit (`source`), what a reset lands on (`resetTarget`: `plan`, `provider` or `none`), and the balance's reset date. `validateOverageLimit` reads a typed limit as the locale writes numbers, its own digits included, and checks it against zero and `maxLimit` (9,999,999,999 without one).

```tsx
import {
  deriveOverageLimit,
  useOverageLimit,
} from "@schematichq/schematic-components/elements";

function Cap() {
  const { data, error, save } = useOverageLimit({ creditId: "bcr_ai" });
  if (error !== undefined && data === undefined) return <p>Couldn't load.</p>;
  if (data === undefined) return <Spinner />;
  if (data === null) return null;

  const view = deriveOverageLimit(data, { locale: "en-US" });
  return (
    <p>
      {view.limit?.amount ?? "No limit"} · {view.used.amount} used
      {view.editable && (
        <button onClick={() => void save({ overdraftLimit: 5000 })}>
          5,000
        </button>
      )}
    </p>
  );
}
```

## The styled element

```tsx
<OverageLimit creditId="bcr_ai" onSaved={() => toast("Limit saved")} />
```

| Prop                  | Default | Effect                                                                                              |
| --------------------- | ------- | --------------------------------------------------------------------------------------------------- |
| `creditId`            | —       | The credit to show; the company's only credit with an overage limit when absent.                    |
| `allowEdit`           | `true`  | Change, reset and the overages switch, where the plan allows them. `false` is read-only either way. |
| `showUsage`           | `true`  | The meter and the extra credits used.                                                               |
| `warnAt`              | `80`    | Percent of the limit used that turns the card amber.                                                |
| `onSaved`             | —       | Called once a new limit, a reset or the overages switch has saved.                                  |
| `headingLevel`        | `2`     | The heading's level.                                                                                |
| `className`, `locale` | —       | Root class; BCP 47 tag for formatting.                                                              |
| `strings`             | —       | Copy for this element by key; wins over the provider's.                                             |

The card names the credit and its price per extra credit, then the limit in credits with "About $40.00" and who set it beside it. With nothing used past zero it explains what the limit does; once usage passes zero, a meter fills toward the limit with what was used, its cost and what is left. From `warnAt` the meter and the count turn amber with a warning; at the limit they turn red, "Change limit" becomes the primary action, and a second line names the date the plan's credits renew when the balance has one. With no limit there is no meter, only what was used.

"Change limit" opens an inline form: the limit in credits, what it would cost, and the plan's maximum. It refuses a value of zero or less, or above the maximum, before sending it, and shows the server's reason in the form when a save is refused, reloading the limits in case they changed. "Use plan default" in the form and "Reset to plan default" on the card show only when the company has set a limit of its own. They read "Use your provider's limit" and "Reset to your provider's limit" when the provider's cap is what a reset leaves, and "Remove limit" when nothing would. Under a contract's limit the form starts from the company's own limit or the plan's default, not the contract's figure, and a reached limit doesn't offer to raise it, since changing the company's own limit can't lift it. A plan that does not let the company change the limit shows "Your plan sets this limit." (or "Your provider sets this limit." under a provider's cap, "Your contract sets this limit." under a contract) and no actions; a limit the company set before the account stopped allowing changes shows "You can't change this limit right now."

Where the plan lets the company turn overages off, a switch sits beside the heading. With nothing used past zero it turns them off at once. Past zero it asks first, in place: what was used and its cost are still billed, and extra usage stops now, with "Turn off" and "Keep on". While off the card says "Overages are off.", that usage stops when the plan's credits run out, what is still billed, and the limit saved for when they come back, with no meter and no limit actions. Switching back on is immediate, and stays offered after the plan stops allowing the switch so a company is never left off.

Renders nothing for a company with no credit billed past zero, for a `creditId` that names a credit without one, and for several such credits with no `creditId`, which also logs a warning in development.

The form's field uses the shared `schematic-field` and `schematic-input` classes, as PaymentMethods' form does.

## Localizing it

The card's copy is under `overageLimit*`: `overageLimitSource*` for who set the limit, `overageLimitBlocked*` for the limit reached, `overageLimitReset*`, `overageLimitUse*` and `overageLimitRemove` for the reset actions, `overageLimitFieldMax*` for the form's hint, `overageLimitInvalid` / `overageLimitAboveMax` for the form's checks, `overageLimitSwitch` for the switch's label, `overageLimitConfirm*`, `overageLimitTurnOff` and `overageLimitKeepOn` for the confirmation, and `overageLimitOff*` for the off state.
