* chore: replace explicit test file list with glob discovery
* docs: regenerate Canvas metrics + qualify zero-server claim + add verify/design commands
* chore: add bun.lock and sync-data ignores; remove bun.lock
* test: add barcode and IRD pre-filing tests and harden security checks
* feat(navigation): add account settings and help drawer integrations
* feat(sync,theme): add server sync endpoint and dark mode support
* fix(ci): sync package-lock.json with @fontsource-variable offline font packages
* chore: update test suite, design rules, and build configuration
* feat(design): enforce offline fonts and design-system validation rules
* chore(ci): restore original CI & Pages workflows and README after diagnosis
* fix(a11y): drop autoFocus on inline operator editor to satisfy jsx-a11y/no-autofocus
* fix(lint): drop useless escape in branding data-URL regex; scope no-autofocus exception for inline operator editor
* fix(core): repair stray leading artifact in types.ts and irdEngine.ts
* chore(ci): TEMPORARY diagnostic - publish failing test TAP logs to ci-diagnostic branch
* chore(ci): TEMPORARY diagnostic - pause Pages push trigger during test diagnosis
* chore: TEMPORARY ci trigger (will be reverted with the diagnostic cleanup)
* chore(ci): TEMPORARY diagnostic - include indented subtest failures in TAP dump
* chore(ci): TEMPORARY diagnostic - engine.test failure dump
* fix(core): stamp tax invoice journals with referenceNo=billNo for ledger traceability
* chore(ci): TEMPORARY diagnostic - robust TAP failure annotations (grep-based)
* chore(ci): TEMPORARY diagnostic - TAP failure dump in Pages test step
* chore(ci): TEMPORARY diagnostic - dump features.test.ts TAP failures as annotations
* chore(ci): TEMPORARY diagnostic - per-file test steps + annotation probe
* chore: TEMPORARY ci diagnostic trigger (reverted with the diagnostic workflow)
* chore(ci): TEMPORARY diagnostic - write gate failures to ci-diagnostic.log on side branch
* feat(core): complete split-payment feature, add CommandPalette, align view props
* chore(ci): TEMPORARY diagnostic - post npm test output to a transient issue
* chore(ci): TEMPORARY diagnostic - surface npm test failures as run annotations
* fix(core): add missing shareTemplates module; add CompanyProfile.bankDetailsText
* fix(ci): sync package-lock.json with package.json (drop @google/genai)
