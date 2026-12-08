export const overageLimitCss = `
.schematic-overage-limit {
  display: flex;
  flex-direction: column;
  gap: var(--schematic-space);
}

.schematic-overage-limit .schematic-header {
  margin-bottom: 0;
}

.schematic-overage-limit__limit {
  font-family: var(--schematic-font-heading);
  font-size: 1.75rem;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  line-height: var(--schematic-line-height-heading);
}

.schematic-overage-limit__usage {
  display: flex;
  flex-direction: column;
  gap: calc(var(--schematic-space) / 2);
}

.schematic-overage-limit__left {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.schematic-overage-limit__warning {
  color: var(--schematic-warning);
}

.schematic-overage-limit__actions {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: var(--schematic-space);
  justify-content: space-between;
}

.schematic-overage-limit__buttons {
  display: flex;
  gap: calc(var(--schematic-space) / 2);
}

.schematic-overage-limit__form {
  display: flex;
  flex-direction: column;
  gap: var(--schematic-space);
}

.schematic-overage-limit__label {
  font-weight: 500;
}

.schematic-overage-limit__input {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.schematic-overage-limit__input .schematic-input {
  flex: 1 1 8rem;
  font-variant-numeric: tabular-nums;
  min-width: 0;
  width: auto;
}

.schematic-overage-limit .schematic-skeleton__cell[data-column="credit"] {
  width: 6rem;
}

.schematic-overage-limit .schematic-skeleton__cell[data-column="rate"] {
  width: 9rem;
}

.schematic-overage-limit .schematic-skeleton__cell[data-column="limit"] {
  height: 2rem;
  width: 10rem;
}

.schematic-overage-limit .schematic-skeleton__cell[data-column="action"] {
  height: 2.5rem;
  width: 7rem;
}
`;
