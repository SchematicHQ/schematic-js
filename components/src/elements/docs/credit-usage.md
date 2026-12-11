# CreditUsage

The company's credit balances, a card each: what is left, the grants behind it, how the plan's grants add up, and who on the team spent it.

## Hooks and derivation

`useCreditBalances()` reads the company's credit balances, which the store loads from `GET /company/credits` the first time any component reads it. `data` is a `CreditBalanceEntry[]`; an empty list is a loaded answer. A 404 means the account is not on the `company-context-api` flag and surfaces as an error.

The server prepares the ledger before it arrives:

- Only live grants are listed, newest first; expired and zeroed-out ones are gone, so `total` is `used` plus `remaining`.
- A credit the plan draws on that the company holds none of is here as a zero balance with no grants.
- Each grant carries `resetsAt` or `expiresAt`, never both.
- `purchasable` says whether a bundle of the credit is on offer to the company's plan.
- `composition` states how a per-license plan grant adds up per period.

`deriveCreditUsage` turns the balances into display parts: each credit's remaining amount (to ten fraction digits; the server's net balance, with unpaid overage moved out of it rather than shown below zero), `extraUsed` for the unpaid overage on its postpaid overdraft grant, which a later grant doesn't clear, its ledger rows by `kind` (`plan`, `bundle`, `autoTopup`, `promotional`) with their dates, leaving out the grants that book and clear a postpaid credit's overage, and the composition, where the renewal day is an ordinal in English ("1st") and a plain number in other languages.

`useCreditUserUsage(creditId)` reads one credit's usage by user, which the store loads from `GET /company/credits/:credit_id/users` the first time it is read: the heaviest 20 users of a credit over the span of its live grants. A credit the company holds no live grant of gets an empty breakdown, so the element doesn't ask for one.

```tsx
import {
  deriveCreditUsage,
  useCreditBalances,
} from "@schematichq/schematic-components/elements";

function Credits() {
  const { data } = useCreditBalances();
  if (data === undefined) return <Spinner />;

  return deriveCreditUsage(data, { locale: "en-US" }).map((credit) => (
    <p key={credit.creditId}>
      {credit.name}: {credit.remaining.amount} {credit.remaining.units} left
    </p>
  ));
}
```

## The styled element

```tsx
<CreditUsage onBuyMore={(credit) => openTopUp(credit.creditId)} />
```

| Prop                          | Default | Effect                                                          |
| ----------------------------- | ------- | --------------------------------------------------------------- |
| `showHeader`                  | `false` | The "Credits" heading above the cards.                          |
| `showIcon`                    | `true`  | Each credit's icon; the circle is held even without one.        |
| `showDescription`             | `true`  | Each credit's description.                                      |
| `showExpiration`              | `true`  | When each grant expires or resets, in its balance details.      |
| `showUsage`                   | `true`  | What is left of each credit.                                    |
| `showUsageByUser`             | `true`  | The breakdown of consumption by user.                           |
| `visibleCredits`              | —       | Credit ids to show, in this order; every credit when absent.    |
| `onBuyMore`                   | —       | "Buy More" on a purchasable credit calls this with the balance. |
| `buyMoreUrl`, `buyMoreTarget` | —       | "Buy More" links here when there is no `onBuyMore`.             |
| `headingLevel`                | `2`     | The heading's level; names sit one below while it shows, to h6. |
| `className`, `locale`         | —       | Root class; BCP 47 tag for formatting.                          |
| `strings`                     | —       | Copy for this element by key; wins over the provider's.         |

"Buy More" shows only on a credit a bundle sells to the company's plan, and only when the host gives it somewhere to go. "See balance details" opens the ledger, which shows three grants and then "See all" for the rest; a credit with no grants shows neither the ledger nor usage by user. A credit with unpaid overage says how much extra was used, and its remaining leaves that overage out: 0 while it has nothing else, what is left after the debt once a later grant lands, and any other shortfall below zero as it is. The ledger leaves out the postpaid grants, so a credit owing only overage has no ledger but still shows usage by user; a host building its own card should gate the breakdown on `source.grants`, not on `ledger`. A company with no credits, and a plan that draws on none, renders nothing.

## Localizing it

The card's copy is under `creditUsage*`. It shares `usageByUser*` with MeteredFeatures and the `period*Short` suffixes with the other usage elements.
