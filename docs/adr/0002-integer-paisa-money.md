# ADR 0002: Integer-Paisa Money Arithmetic & Strict Input Firewall

- **Status:** Accepted
- **Scope:** `src/core/money.ts`, `src/core/doubleEntry.ts`, all engines and form modals

## Context

Floating-point rounding (`0.1 + 0.2 !== 0.3`) and JavaScript coercion (`NaN <= 0` evaluates to `false`, `Number(x) || 0` silently converts corrupt input to zero) can break Trial Balance parity, poison weighted-average stock cost, and produce invalid IRD/CBMS payloads.

## Decision

1. Represent and sum all monetary calculations in integer paisa via `toPaisa` / `fromPaisa` / `roundNpr` in `src/core/money.ts`.
2. Parse user-entered numeric strings once at the boundary with `parseStrictAmount`. Do not use `Number(val) || 0` or `parseFloat` for money.
3. Reject non-finite values (`NaN`, `Infinity`, `-Infinity`) immediately at engine boundaries via `assertFiniteAmount` (`src/core/ledger/constantsAndGuards.ts`, re-exported by the double-entry barrel).
4. Display amounts with `formatNpr` and CSS `tabular-nums` alignment.

## Consequences

- **Positive:** Exact DR = CR and `total = taxable + vat + exempt` invariants hold across large ledgers, QR verification, and CBMS payload checks.
- **Trade-off:** Form inputs keep string draft values and surface explicit validation errors instead of coercing bad input silently.
