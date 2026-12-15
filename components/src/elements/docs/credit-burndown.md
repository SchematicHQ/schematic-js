# CreditBurndown

One credit's balance by day, projected forward to when it runs out.

## Hooks and derivation

`useUsageHistory({ credit, period })` reads one credit's history from `GET /company/credits/{credit_id}/history`. `period` is `billing` (the default), `30d` or `7d`; each credit and period is read once and shared. Days are UTC days, oldest first. A 404 means the account is not on the `company-context-api` flag.

What the server decides:

- A credit's `billing` window runs from its earliest live grant to now, leaving out the overdraft, settlement and forgiveness grants of a credit billed in arrears. A purchase or auto top-up opens it at its creation, and a credit holding no live grant besides those covers the last 30 days.
- Each credit day carries its closing `balance`, what was `consumed`, and the consumption `byFeature`. `openingBalance` is the balance before the first day, and `events` the grants and zero-outs inside the window. The balance follows the grants the company owns: a parent's includes its children's draws on its grants, and a child's leaves out its draws on its parent's. `consumed` counts usage only, so holding credits and releasing them move the balance without adding to it.
- `resetsAt` is the earliest refresh among the credit's live grants that renew.
- `external` means the ledger lives with the billing provider, and `days` and `recentDays` are empty.

`deriveCreditBurndown` splits each day by feature, heaviest first, keeping up to five, or four and "Other" past that or when a draw names no feature, and projects the forecast once the credit has been held for `minHistoryDays` (`MIN_HISTORY_DAYS`, 3, by default): `activeDays` counts the days since `firstActiveAt`, its first grant, and `enoughHistory` says they reach it. Short of that `forecast` is `null`, unless the balance is already at its floor (`depleted`). The forecast is the consumption over `recentDays`, the last seven days whatever the window, from that first grant on, per day elapsed, today counted by the share of it gone, run from the latest balance to zero. `forecast` is `runsOut` (with `zeroAt`, `ratePerDay`, `beforeReset`, `warn` and `toLimit`), `depleted` (with `pastZero`, the overage still owed), or `null` with no recent burn. Pass the credit's `balance` from `useCreditBalances`: for a credit billed in arrears, `arrears` reads its `overdraft` as the company has it now (`enabled`, the `debt` owed on the overdraft grant with `debtMoney`, the overage `limit`, and a `tone` of `ok`, `warning` from `warnAt` percent of the limit, or `blocked` at it). While arrears are on, the forecast runs to the overage limit below zero instead of to zero (`toLimit`), and with no limit there is none; with them off, usage stops at zero. A day whose grants all paid overage off has a `changeReason` of `settled` or `forgiven`. `minBalance` and `maxBalance` bound the line, grant steps included. It says how many day slots the plot runs on past today (`extraDays`) to reach the forecast's day, and the axis's last label (`endText`, with `endWarn` when that day comes before the reset).

```tsx
import {
  deriveCreditBurndown,
  useUsageHistory,
} from "@schematichq/schematic-components/elements";

function RunsOut() {
  const { data } = useUsageHistory({ credit: "bcr_ai" });
  if (data === undefined || data.external) return null;

  const { forecast } = deriveCreditBurndown(data, { locale: "en-US" });
  return forecast?.kind === "runsOut" ? (
    <p>Runs out around {forecast.zeroText}</p>
  ) : null;
}
```

## The styled element

```tsx
<CreditBurndown creditId="bcr_ai" onAddCredits={() => openCheckout()} />
```

| Prop                                | Default   | Effect                                                                   |
| ----------------------------------- | --------- | ------------------------------------------------------------------------ |
| `creditId`                          | —         | The credit to chart.                                                     |
| `period`                            | `billing` | `billing`, `30d` or `7d`.                                                |
| `groupBy`                           | `feature` | Each day split by feature, or as one bar with `none`.                    |
| `showForecast`                      | `true`    | The projection, its dotted line, and the axis running on to its day.     |
| `minHistoryDays`                    | `3`       | Days of history, today included, before the chart and the forecast show. |
| `showLegend`                        | `true`    | The key to the feature colours, the balance line and the overage limit.  |
| `showHeader`                        | `true`    | The heading, naming the credit, with the dates plotted beside it.        |
| `onAddCredits`                      | —         | "Add credits", shown when a credit has run out or will before the reset. |
| `addCreditsUrl`, `addCreditsTarget` | —         | "Add credits" links here when there is no `onAddCredits`.                |
| `headingLevel`                      | `2`       | The heading's level.                                                     |
| `className`, `locale`               | —         | Root class; BCP 47 tag for formatting.                                   |
| `strings`                           | —         | Copy for this element by key; wins over the provider's.                  |

The chart draws each day's usage as bars, with the credit's balance as a line over them. The bars take the lower part of the plot on a scale of their own, and only the line's values are labelled: where it starts, and today's, on a dot. Past today a dotted line follows the forecast, and the axis runs on to the day it lands on, in red when that comes before the reset, or within seven days for a credit that never resets. Hovering, or focusing the chart and pressing the arrow keys, shows a day's numbers, and the arrow keys announce them to screen readers; a visually hidden table carries all of them too. The chart runs left to right in every writing direction. The caption gives the forecast, with its day in bold, in the warning colour with "Add credits" when a credit billed up front has run out or will before the reset, or within seven days for one that never resets. A balance below zero gets a dotted zero line. For a credit billed in arrears with arrears on, the overage limit is dashed in red below it, named in the legend (on the plot when the legend is hidden), and the caption says how much extra was used and when the limit is reached at this rate, or that the credit lasts until its reset when that comes first, with "Add credits" when the limit comes before the reset; its colour follows the debt, the warning colour from 80% of the limit and red, with "Add credits", once usage is paused at it. An overage limit of zero, which a contract sets once other credits have used its room, draws no limit line, and a credit with some left reads as running out, as one paid up front does. At the limit with credits left, the caption stays in the warning colour: red is for usage that is paused. With arrears off, a credit below zero says what was used past zero is still billed. A step that paid overage off shows its amount on the line, like any other, and its day's numbers name it "Invoice paid", or "Forgiven" when it was written off. A window with no usage says so. Until a credit has been held for `minHistoryDays`, counted from its first grant rather than from the window, so a renewed period draws on the week before it and a quiet week doesn't read as new, the card reads "The chart appears after 3 days of history." in place of the chart and makes no forecast; the caption still says what was used past zero and when usage is paused. A credit the company holds none of, with a balance of zero throughout, reads "This account holds none of these credits." in place of the chart, as for a child company drawing on its parent's pool. A credit kept on the billing provider's ledger renders nothing.

The feature hues are `--schematic-series-a` through `--schematic-series-e`, set like any other token.

## Localizing it

The card's copy is under `creditBurndown*`, with `creditBurndownForecast*` for the caption.
