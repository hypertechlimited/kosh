# ADR 0001: Zero-AI, Offline-First Accounting Core

- **Status:** Accepted
- **Scope:** Whole application (`src/core/`, `src/components/`, `package.json`)

## Context

Small and medium Nepali businesses need reliable IRD-compliant VAT billing and double-entry books even during power outages, unstable mobile data, or zero-budget deployments without recurring API bills or external data processors.

## Decision

1. Kosh's core accounting, tax, inventory, audit, reconciliation, and export workflows remain **100% deterministic and zero-AI**.
2. No LLM SDKs, chatbots, external API keys, or cloud dependencies may be added to the core application or `package.json` runtime dependencies.
3. All fonts, icons, QR encoding, and Excel/CSV/Tally parsing are bundled or implemented locally so the static `dist/` build works indefinitely offline after first load.

## Consequences

- **Positive:** Zero ongoing operating cost, zero hallucination risk in tax math, complete local data sovereignty, predictable bundle budgets, and straightforward GitHub Pages / static hosting.
- **Trade-off:** Features that benefit from fuzzy matching (bank CSV recon, Tally GL mapping) rely on explicit deterministic rules and operator confirmation instead of opaque suggestions.
