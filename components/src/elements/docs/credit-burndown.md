# CreditBurndown

One credit's balance by day, or one metered feature's usage against its limit. For a credit it projects when the balance runs out.

## Hooks and derivation

`useUsageHistory({ credit, period })` reads one credit's history from `GET /company/credits/{credit_id}/history`, and `useUsageHistory({ feature, period })` one event-based feature's from `GET /company/usage/{feature_id}/history`. `period` is `billing` (the default), `30d` or `7d`; each credit or feature and period is read once and shared. Days are UTC days, oldest first. A 404 means the account is not on the `company-context-api` flag, or, for a feature, that the company has no event-based entitlement to it.

What the server decides:

- A credit's `billing` window runs from its earliest live grant to now; a feature's is its current metric period, so `endTime` can be in the future.
- Each credit day carries its closing `balance`, what was `consumed`, and the consumption `byFeature`. `openingBalance` is the balance before the first day, and `events` the grants and zero-outs inside the window.
- `resetsAt` is the earliest refresh among the credit's live grants that renew.
- `external` means the ledger lives with the billing provider, and `days` is empty.
- Each feature day carries that day's `usage` and the metric period's running `periodToDate`; `limit` is absent when the allocation is unlimited.

`deriveCreditBurndown` splits each day by feature, heaviest first, folding the rest into "Other" past four, and projects the forecast: the mean consumption over the last seven days, today's so far included, run from the latest balance to zero. `forecast` is `runsOut` (with `zeroAt`, `ratePerDay` and `beforeReset`), `depleted`, or `null` with no recent burn. `deriveFeatureBurndown` reads the period total against the limit, with `overLimit` once it is reached. Both say how many day slots the plot runs on past today (`extraDays`), to the reset or the zero day.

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
<CreditBurndown featureId="feat_api_calls" period="30d" />
```

| Prop                                | Default   | Effect                                                              |
| ----------------------------------- | --------- | ------------------------------------------------------------------- |
| `creditId` or `featureId`           | —         | Which credit or feature to chart; one is required.                  |
| `period`                            | `billing` | `billing`, `30d` or `7d`.                                           |
| `groupBy`                           | `feature` | For a credit, each day split by feature, or as one bar with `none`. |
| `showForecast`                      | `true`    | A credit's projected run-out and the dotted line to it.             |
| `showLegend`                        | `true`    | The key to the feature colours, when a day is split.                |
| `showHeader`                        | `true`    | The heading, with the credit or feature named beside it.            |
| `onAddCredits`                      | —         | "Add credits", shown when the forecast runs out before the reset.   |
| `addCreditsUrl`, `addCreditsTarget` | —         | "Add credits" links here when there is no `onAddCredits`.           |
| `headingLevel`                      | `2`       | The heading's level.                                                |
| `className`, `locale`               | —         | Root class; BCP 47 tag for formatting.                              |
| `strings`                           | —         | Copy for this element by key; wins over the provider's.             |

The chart is two plots on one day axis, each with its own scale, so a balance in the thousands never flattens a day's draws: the balance (or a feature's period total, with its limit dashed) above, and each day's usage below. Past today the axis runs on to the reset or the forecast's zero, marked by a dotted "Today" line. Hovering, or focusing the chart and pressing the arrow keys, shows a day's numbers; a visually hidden table carries all of them for screen readers. The caption gives the forecast, in the warning colour with "Add credits" when the balance runs out before the reset; a feature's caption gives its usage against the limit and when it resets. A window with no usage says so. A credit kept on the billing provider's ledger renders nothing.

The feature hues are `--schematic-series-a` through `--schematic-series-e`, set like any other token.

## Localizing it

The card's copy is under `creditBurndown*`: `creditBurndownForecast*` for the caption, and `creditBurndownFeatureUsed*` for a feature's.
