export const balanceBadgeCss = `
.schematic-balance-badge {
  display: inline-block;
  max-width: 100%;
  vertical-align: middle;
}

.schematic-balance-badge .schematic-tooltip {
  max-width: 100%;
}

.schematic-balance-badge__pill,
.schematic-balance-badge__pill:hover:not(:disabled) {
  background: var(--schematic-background);
}

.schematic-balance-badge__pill {
  flex-wrap: wrap;
  gap: 0.25rem 0.5rem;
  justify-content: flex-start;
  line-height: 1.25;
  max-width: 100%;
  text-align: start;
}

.schematic-balance-badge__pill--static {
  cursor: default;
}

.schematic-balance-badge__pill--static:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--schematic-text) 20%, transparent);
  box-shadow: none;
}

.schematic-balance-badge[data-tone="warning"] .schematic-balance-badge__amount {
  color: var(--schematic-warning-text);
}

.schematic-balance-badge__amount {
  min-width: 0;
  overflow-wrap: anywhere;
}

.schematic-balance-badge__reset {
  white-space: nowrap;
}

.schematic-balance-badge__meter {
  background: color-mix(in srgb, var(--schematic-text) 12%, transparent);
  flex: none;
  width: 3rem;
}

.schematic-balance-badge__meter .schematic-meter__fill {
  display: block;
}

.schematic-balance-badge .schematic-skeleton__cell[data-column="badge"] {
  background: color-mix(in srgb, var(--schematic-muted) 25%, transparent);
  border-radius: 999px;
  height: 0.5rem;
  width: 8rem;
}
`;
