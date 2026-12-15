export const overageLimitCss = `
.schematic-overage-limit {
  display: flex;
  flex-direction: column;
  gap: var(--schematic-space);
}

.schematic-overage-limit .schematic-header {
  align-items: center;
  margin-bottom: 0;
}

.schematic-overage-limit__switch {
  background: var(--schematic-meter-track);
  border: 0;
  border-radius: 999px;
  box-shadow: inset 0 0 0 1px var(--schematic-border);
  cursor: pointer;
  flex: none;
  height: 1.5rem;
  padding: 0.125rem;
  position: relative;
  width: 2.75rem;
}

.schematic-overage-limit__switch::after {
  background: var(--schematic-background);
  border-radius: 50%;
  box-shadow: var(--schematic-shadow);
  content: "";
  display: block;
  height: 1.25rem;
  transition: transform 0.15s ease;
  width: 1.25rem;
}

.schematic-overage-limit__switch[aria-checked="true"] {
  background: var(--schematic-primary);
  box-shadow: none;
}

.schematic-overage-limit__switch[aria-checked="true"]::after {
  transform: translateX(1.25rem);
}

.schematic-overage-limit__switch:focus-visible {
  outline: 2px solid var(--schematic-accent);
  outline-offset: 2px;
}

.schematic-overage-limit__switch:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.schematic-overage-limit__confirm {
  background: var(--schematic-surface);
  border-radius: var(--schematic-radius);
  display: flex;
  flex-direction: column;
  gap: calc(var(--schematic-space) / 2);
  padding: var(--schematic-space);
}

.schematic-overage-limit__confirm-title,
.schematic-overage-limit__off-title {
  font-weight: 600;
}

.schematic-overage-limit__off {
  display: flex;
  flex-direction: column;
  gap: calc(var(--schematic-space) / 2);
}

@media (prefers-reduced-motion: reduce) {
  .schematic-overage-limit__switch::after {
    transition: none;
  }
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
  color: var(--schematic-warning-text);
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
