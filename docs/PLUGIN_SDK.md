# Kosh Open Plugin SDK Specification (v1)

Kosh separates its **sealed double-entry core** (integer-paisa math, Bikram Sambat dates, sequential IRD billing, SHA-256 audit chains) from **sandboxed extensions** that run without raw ledger mutation, DOM access, or secret exposure.

## 1. Extension Slots & Capabilities

Every plugin manifest declares one `slot` and the minimal subset of `capabilities` it needs:

| Slot | Allowed Capability | Purpose |
| :--- | :--- | :--- |
| `BANK_PARSER` | `parse:bank-statement` | Parses bank/wallet settlement CSV files into reconciliation candidates |
| `INVOICE_VALIDATOR` | `verify:pre-issue` | Evaluates draft invoices before posting (`INFO`, `WARN`, `BLOCK`) |
| `PRINT_TEMPLATE` | `render:print-footer` | Supplies up to 4 sanitized footer lines (`<= 120` chars each) |
| `AUDIT_CHECK` | `read:ledger`, `verify:audit` | Runs read-only statutory or operational audit checks |
| `RULE_PACK` | `read:ledger`, `verify:audit` | Validates effective fiscal-year tax rule pack alignment |
| `INDUSTRY_PACK` | `read:ledger`, `verify:audit`, `propose:draft` | Bundles vertical checks (pharmacy FEFO, wholesale godowns, retail) |
| `REPORT_EXTENSION` | `read:ledger`, `read:gl-summary` | Computes read-only management ratios and KPI cards |

Unknown capabilities (such as network access, storage mutation, or code execution) are rejected before load.

## 2. Trust Tiers & Ed25519 Signing (`KOSH_PLUGIN_PACK` v1)

Declarative packs are distributed as `.koshpack.json` envelopes signed with **native WebCrypto Ed25519** over deterministic canonical JSON (recursively sorted keys, unsafe prototype keys stripped):

- **`VERIFIED_BUILTIN`** — Shipped inside Kosh's audited core registry.
- **`SIGNED_COMMUNITY`** — Valid Ed25519 signature matched against a publisher key **explicitly pinned** by the workspace owner or CA.
- **`CUSTOM_UNVERIFIED`** — Cryptographically valid or local draft pack from an unpinned publisher key. Never auto-trusted.

### Envelope Contract
```json
{
  "format": "KOSH_PLUGIN_PACK",
  "version": 1,
  "algorithm": "Ed25519",
  "publisherKeyId": "nepal-ca-partner",
  "publicKeySpkiBase64": "<base64 SPKI>",
  "signatureBase64": "<base64 signature>",
  "manifest": {
    "id": "firm-cash-policy",
    "name": "Firm Cash Policy",
    "nameNe": "नगद नीति जाँच प्याक",
    "version": "1.0.0",
    "slot": "INVOICE_VALIDATOR",
    "capabilities": ["verify:pre-issue"],
    "rules": [
      {
        "kind": "CASH_LIMIT",
        "code": "CASH-50K",
        "thresholdNpr": 50000,
        "severity": "WARN",
        "title": "Cash invoice exceeds firm policy"
      }
    ]
  },
  "canonicalPayload": "<canonical JSON string of manifest>"
}
```

## 3. Declarative Rule Kinds (`INVOICE_VALIDATOR`)

- `CASH_LIMIT`: flags `paymentMode === 'CASH'` drafts meeting or exceeding `thresholdNpr`.
- `REQUIRE_BUYER_PAN`: flags drafts exceeding `thresholdNpr` (optionally only when `vatAmount > 0`) missing a buyer PAN.
- `REQUIRE_BATCH_EXPIRY`: flags drafts missing batch expiry metadata.
- `MIN_ITEM_COUNT`: flags drafts below `minCount` line items.

## 4. Security & Conformance Guarantees

1. **Frozen, secret-free inputs:** Plugins receive frozen projections only—never `cbmsToken`, `cbmsApiUrl`, PIN hashes, phone numbers, or mutable state arrays.
2. **Fault isolation:** Thrown errors or malformed outputs are caught and reported as isolated `WARN` findings without crashing billing or reporting.
3. **Conformance verification:** Trial Balance (`Dr = Cr`) is verified identical before and after plugin execution.
4. **No built-in ID shadowing:** Installed packs cannot override any built-in plugin manifest ID.
5. **Human review gate:** Plugins never auto-post journal entries; bank rows and audit hints remain operator-reviewed proposals.

## 5. Future Tier 2 Runtime (Out-of-Band QuickJS-Wasm)

Scripted third-party plugins beyond declarative rules are planned as an **opt-in, out-of-band WebAssembly runtime** (QuickJS inside a dedicated Web Worker) enforcing linear memory limits, execution watchdogs, and zero ambient `fetch`/DOM/storage access—keeping Kosh's default offline PWA bundle lean.
