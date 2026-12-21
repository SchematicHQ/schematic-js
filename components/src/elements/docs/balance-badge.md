# BalanceBadge

One credit's balance as a pill for the app shell: what is left, a meter of the share used, and when it resets. It turns amber near a limit and red at one, and hovering or focusing it shows the exact reset and the spend limits that apply.

## Spend limits

The badge reads the company's spend policies with `useCreditSpendPolicies()`, so it works under `BillingProvider` or `BillingDataProvider` like the other elements. A company-wide limit on the credit always counts. A member's limit counts only when `userId` names that member: the session names a company, and the browser can't tell which member is looking. Where the account has no spend limits the policies request answers 403 or 404 and the badge shows the balance alone. Any other failure also shows the balance, with "Spend limits couldn't be loaded." in the tooltip. A `BillingDataProvider` without `spendPolicies` stays loading, so pass `spendPolicies: []` for none.

The balance is the billing API's, so it changes on load, on `refetch`, and when `useInvalidateBillingData()` runs after a purchase or a run.

## Overage

On a credit billed in arrears (`overdraft.postpaidEnabled`), usage continues past zero. Once the grant is used up the pill turns amber: "0 AI credits" at zero, then "120 extra AI credits used" once overage is drawn, with the overage limit in the tooltip. It turns red, "Overage limit reached", with no unlock date, only when the debt reaches `overdraftLimit`; a `null` limit never blocks.

## Hooks and derivation

`deriveBalanceBadge(balances, options)` picks the credit and works out the state. It returns `null` when there is nothing to show.

- `creditId` names the credit. Without it the badge takes the company's only credit, and with several it takes none.
- `policies` are the company's spend policies, and `userId` the viewer. Window limits on the credit are compared with the balance. A limit sets `tone`, `percent` and `resetsAt` once it is tighter than the balance and at `warnAt` or over; until then the balance does. Per-use limits don't drive the state; the smallest shows as `perUse`.
- `warnAt` (default 80, held to 0–100) is the percent used that turns the badge amber; 100% blocks it.
- When several constraints are used up at once, the one that unlocks last sets the state, so the pill's unlock time holds. A constraint that never resets wins.
- `overage` is set once a credit billed in arrears has used up its grant: the extra used (`null` at zero, before any is drawn), the overage limit, and whether it is reached. `constraint.kind` is then `overage` unless a cap wins.

A company's `billing_period` limit reads as monthly, as UsageControls shows it.

```tsx
import {
  deriveBalanceBadge,
  useCreditBalances,
  useCreditSpendPolicies,
} from "@schematichq/schematic-components/elements";

function Balance({ userId }: { userId: string }) {
  const { data } = useCreditBalances();
  const { data: policies } = useCreditSpendPolicies();
  const view =
    data && deriveBalanceBadge(data, { locale: "en-US", policies, userId });
  if (!view) return null;

  return (
    <span data-tone={view.tone}>
      {view.remaining.amount} {view.remaining.units} · {view.percent}% used
    </span>
  );
}
```

## The styled element

```tsx
<BalanceBadge creditId="bcr_ai" href="/billing" />
```

| Prop                  | Default                   | Effect                                                  |
| --------------------- | ------------------------- | ------------------------------------------------------- |
| `creditId`            | the company's only credit | The credit to show.                                     |
| `href`, `target`      | —                         | The pill links here.                                    |
| `onClick`             | —                         | The pill is a button that calls this; wins over `href`. |
| `showMeter`           | `true`                    | The meter of the share used.                            |
| `showReset`           | `true`                    | When the balance or limit resets.                       |
| `warnAt`              | `80`                      | Percent used that turns the badge amber.                |
| `userId`              | —                         | The viewer, so their own spend limits count.            |
| `className`, `locale` | —                         | Root class; BCP 47 tag for formatting.                  |
| `strings`             | —                         | Copy for this element by key; wins over the provider's. |

| State                 | Pill                                                      |
| --------------------- | --------------------------------------------------------- |
| Under `warnAt`        | "2,450 AI credits", the meter, "Resets Aug 31"            |
| Warning               | Amber; a reset within a day reads "Resets 6:00 PM"        |
| Balance ran out       | Red, "Out of AI credits", the meter, "Unlocks Aug 31"     |
| A limit reached       | Red, "Daily limit reached", the meter, "Unlocks 12:00 AM" |
| Past zero, postpaid   | Amber, "120 extra AI credits used"                        |
| Overage limit reached | Red, "Overage limit reached", no date                     |
| Loading               | A pill-shaped skeleton                                    |

Without either `href` or `onClick` the pill is focusable but does nothing, so the tooltip still reaches a keyboard; it carries `schematic-balance-badge__pill--static`, with no pointer cursor or hover shadow. The meter is decorative; a visually hidden "51% used" (or "88% of the daily limit used") beside it carries the share to assistive technology. The tooltip lists the balance and its reset, each window limit that applies with its reset in the viewer's time zone, and the per-use limit. The badge renders nothing when the company holds no credit, when it holds several and `creditId` is absent, and when the balance can't be read; in development it logs why for several credits without `creditId`, an unknown `creditId`, a `creditId` the company holds no grant of, and a failed read. A server render leaves out the reset and the tooltip's times, which depend on the clock and the viewer's time zone, and fills them in after hydration.

## Localizing it

The pill's and tooltip's copy is under `balanceBadge*`.
