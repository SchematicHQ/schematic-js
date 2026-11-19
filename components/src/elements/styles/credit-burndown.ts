export const creditBurndownCss = `
.schematic-credit-burndown {
  display: flex;
  flex-direction: column;
}

.schematic-credit-burndown__name {
  text-align: end;
}

.schematic-credit-burndown__figure {
  display: flex;
  flex-direction: column;
  gap: calc(var(--schematic-space) / 4);
  margin: 0;
}

.schematic-credit-burndown__chart {
  border-radius: calc(var(--schematic-radius) / 2);
  display: flex;
  flex-direction: column;
  gap: calc(var(--schematic-space) / 2);
  position: relative;
}

.schematic-credit-burndown__chart:focus-visible {
  outline: 2px solid var(--schematic-accent);
  outline-offset: 4px;
}

.schematic-credit-burndown__panel {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.schematic-credit-burndown__plot {
  display: block;
  overflow: visible;
  width: 100%;
}

.schematic-credit-burndown__plot--upper {
  height: 7.5rem;
}

.schematic-credit-burndown__plot--lower {
  height: 4rem;
}

.schematic-credit-burndown__baseline {
  stroke: var(--schematic-border);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

.schematic-credit-burndown__hover {
  fill: var(--schematic-inset);
}

.schematic-credit-burndown__today {
  stroke: var(--schematic-border);
  stroke-dasharray: 2 3;
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

.schematic-credit-burndown__line {
  fill: none;
  stroke: var(--schematic-accent);
  stroke-linejoin: round;
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}

.schematic-credit-burndown__forecast {
  fill: none;
  stroke: var(--schematic-accent);
  stroke-dasharray: 3 4;
  stroke-linecap: round;
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}

.schematic-credit-burndown__limit {
  stroke: var(--schematic-muted);
  stroke-dasharray: 4 4;
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

.schematic-credit-burndown__limit--reached {
  stroke: var(--schematic-warning);
}

.schematic-credit-burndown__bar {
  stroke: var(--schematic-background);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

.schematic-credit-burndown__bar--a,
.schematic-credit-burndown__swatch--a {
  background: var(--schematic-series-a);
  fill: var(--schematic-series-a);
}

.schematic-credit-burndown__bar--b,
.schematic-credit-burndown__swatch--b {
  background: var(--schematic-series-b);
  fill: var(--schematic-series-b);
}

.schematic-credit-burndown__bar--c,
.schematic-credit-burndown__swatch--c {
  background: var(--schematic-series-c);
  fill: var(--schematic-series-c);
}

.schematic-credit-burndown__bar--d,
.schematic-credit-burndown__swatch--d {
  background: var(--schematic-series-d);
  fill: var(--schematic-series-d);
}

.schematic-credit-burndown__bar--e,
.schematic-credit-burndown__swatch--e {
  background: var(--schematic-series-e);
  fill: var(--schematic-series-e);
}

.schematic-credit-burndown__bar--other,
.schematic-credit-burndown__swatch--other {
  background: var(--schematic-muted);
  fill: var(--schematic-muted);
}

.schematic-credit-burndown__tooltip {
  background: var(--schematic-background);
  border: 1px solid var(--schematic-border);
  border-radius: calc(var(--schematic-radius) / 2);
  box-shadow: var(--schematic-shadow);
  display: flex;
  flex-direction: column;
  font-size: 0.875rem;
  gap: 0.125rem;
  padding: 0.5rem 0.75rem;
  pointer-events: none;
  position: absolute;
  top: 0;
  transform: translateX(0.75rem);
  white-space: nowrap;
  z-index: 1;
}

.schematic-credit-burndown__tooltip--start {
  transform: translateX(calc(-100% - 0.75rem));
}

.schematic-credit-burndown__tooltip-date {
  font-weight: 600;
}

.schematic-credit-burndown__tooltip-line {
  align-items: center;
  display: flex;
  gap: 0.5rem;
  white-space: nowrap;
}

.schematic-credit-burndown__tooltip-value {
  font-variant-numeric: tabular-nums;
  margin-inline-start: auto;
  padding-inline-start: var(--schematic-space);
}

.schematic-credit-burndown__axis {
  display: flex;
  justify-content: space-between;
  position: relative;
}

.schematic-credit-burndown__axis-today {
  color: var(--schematic-muted);
  position: absolute;
  transform: translateX(-50%);
}

.schematic-credit-burndown__legend {
  display: flex;
  flex-wrap: wrap;
  font-size: 0.875rem;
  gap: 0.25rem var(--schematic-space);
  list-style: none;
  margin: calc(var(--schematic-space) / 2) 0 0;
  padding: 0;
}

.schematic-credit-burndown__legend-item {
  align-items: center;
  display: inline-flex;
  gap: 0.375rem;
}

.schematic-credit-burndown__swatch {
  border-radius: 2px;
  display: inline-block;
  flex: none;
  height: 0.625rem;
  width: 0.625rem;
}

.schematic-credit-burndown__caption {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: calc(var(--schematic-space) / 2) 0 0;
}

.schematic-credit-burndown__caption--warning .schematic-credit-burndown__forecast-text {
  color: var(--schematic-warning);
}

.schematic-credit-burndown__forecast-text,
.schematic-credit-burndown__note {
  margin: 0;
}

.schematic-credit-burndown__add {
  font-size: inherit;
  margin-inline-start: 0.5rem;
}

.schematic-credit-burndown__skeleton-plot {
  height: 7.5rem;
  margin-bottom: calc(var(--schematic-space) / 2);
  width: 100%;
}

.schematic-credit-burndown__skeleton-bars {
  height: 4rem;
  width: 100%;
}
`;
