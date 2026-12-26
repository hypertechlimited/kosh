import assert from 'node:assert/strict';
import test from 'node:test';
import {
  closeDaybook,
  computeDaybookSummary,
  computeNextDueDate,
  computeReorderDrafts,
  createRecurringTemplate,
  getExpiryActionQueue,
  getPeriodKey,
  postDueRecurringBatch,
  postRecurringTemplate,
  writeOffExpiredBatch,
} from './automationEngine';
import {
  matchStatementRowsToLedger,
  parseBankStatementCsv,
  parseCsvMatrix,
  postMatchedBankReconBatch,
} from './bankCsvImport';
import {
  buildExcelWorkbookXml,
  buildIrdFilingPackWorkbook,
  escapeCsvCell,
  UTF8_BOM,
  withUtf8Bom,
} from './excelExport';
import { createInitialKoshState } from '../test-fixtures/seedData';
import {
  addSnapshotToVault,
  DEFAULT_WORKSPACE_ID,
  LocalBackupSnapshot,
  upsertWorkspaceMeta,
  workspaceStorageKeys,
} from '../storage/koshStore';

test('getPeriodKey produces deterministic monthly, quarterly, and weekly keys', () => {
  assert.equal(getPeriodKey('2083-09-02', 'MONTHLY'), '2083-09');
  assert.equal(getPeriodKey('2083-09-02', 'QUARTERLY'), '2083-Q3');
  assert.equal(getPeriodKey('2083-04-01', 'QUARTERLY'), '2083-Q2');
  assert.equal(getPeriodKey('2083-09-08', 'WEEKLY'), '2083-09-W2');
});

test('computeNextDueDate advances monthly BS schedule safely', () => {
  const next = computeNextDueDate('2026-12-17', '2083-09-02', 'MONTHLY', 5);
  assert.ok(next.dateBs.startsWith('2083-10-05'));
  assert.ok(next.dateAd > '2026-12-17');

  const wrap = computeNextDueDate('2027-03-20', '2083-12-06', 'MONTHLY', 5);
  assert.ok(wrap.dateBs.startsWith('2084-01-05'));
});

test('recurring purchase template posts once per period and skips duplicate runs', () => {
  const initial = createInitialKoshState();
  const supplier = initial.parties.find((p) => p.role === 'SUPPLIER') ?? initial.parties[0];
  const created = createRecurringTemplate(initial, {
    name: 'Kathmandu Office Rent',
    kind: 'PURCHASE_TDS',
    cadence: 'MONTHLY',
    enabled: true,
    autoRemind: true,
    dayOfMonth: 1,
    nextDueDateAd: initial.company.activeDateAd ?? '2026-12-17',
    partyId: supplier.id,
    expenseAccountCode: '5030',
    baseAmount: 25000,
    vatApplicable: false,
    tdsCategory: 'RENT_10',
    paymentStatus: 'PAYABLE',
  });

  const run1 = postRecurringTemplate(created.state, created.template.id, {
    asOfDateAd: initial.company.activeDateAd ?? '2026-12-17',
    timestampIso: '2026-12-17T08:00:00.000Z',
  });
  assert.ok(!run1.skipped);
  assert.equal(run1.state.purchases.length, initial.purchases.length + 1);
  assert.equal(run1.state.auditLogs.at(-1)?.action, 'POST_RECURRING');

  // Force the same BS period key back onto the template to assert idempotency guard
  const tampered = {
    ...run1.state,
    recurringTemplates: (run1.state.recurringTemplates ?? []).map((t) => ({
      ...t,
      nextDueDateBs: created.template.nextDueDateBs,
      lastPostedPeriodKey: getPeriodKey(created.template.nextDueDateBs, 'MONTHLY'),
    })),
  };
  const run2 = postRecurringTemplate(tampered, created.template.id);
  assert.equal(run2.skipped, true);
  assert.equal(run2.state.purchases.length, run1.state.purchases.length);
});

test('postDueRecurringBatch handles mixed templates and reports posted count', () => {
  const initial = createInitialKoshState();
  const t1 = createRecurringTemplate(initial, {
    name: 'Monthly Internet Journal',
    kind: 'MANUAL_JOURNAL',
    cadence: 'MONTHLY',
    enabled: true,
    autoRemind: true,
    dayOfMonth: 2,
    nextDueDateAd: initial.company.activeDateAd ?? '2026-12-17',
    journalNarration: 'ISP Monthly Fee',
    journalLines: [
      { accountCode: '5050', debit: 2000, credit: 0 },
      { accountCode: '1020', debit: 0, credit: 2000 },
    ],
  });
  const batch = postDueRecurringBatch(t1.state, [t1.template.id]);
  assert.equal(batch.posted.length, 1);
  assert.equal(batch.errors.length, 0);
  assert.equal(batch.state.journalEntries.length, initial.journalEntries.length + 1);
});

test('computeDaybookSummary and closeDaybook record variance and snapshot link', () => {
  const initial = createInitialKoshState();
  const dateAd = initial.company.activeDateAd ?? '2026-12-17';
  const summary = computeDaybookSummary(initial, dateAd);
  assert.ok(summary.fiscalYear.includes('/'));

  const counted = Math.max(0, summary.glCashBalance - 150);
  const closed = closeDaybook(initial, {
    dateAd,
    countedDrawerCash: counted,
    note: 'End-of-day drawer count',
    snapshotId: 'snap_test_1',
    timestampIso: '2026-12-17T18:00:00.000Z',
  });
  assert.equal(closed.closing.snapshotId, 'snap_test_1');
  assert.equal(closed.closing.variance, -150);
  assert.ok(closed.closing.varianceVoucherNo);
  assert.equal(closed.state.daybookClosings?.length, 1);
  assert.equal(closed.state.auditLogs.at(-1)?.action, 'CLOSE_DAYBOOK');
});

test('computeReorderDrafts groups low-stock items and writeOffExpiredBatch deducts stock', () => {
  const initial = createInitialKoshState();
  const supplier = initial.parties.find((p) => p.role === 'SUPPLIER') ?? initial.parties[0];
  const baseItem = initial.inventory[0];
  const stateWithLowAndExpiry = {
    ...initial,
    inventory: initial.inventory.map((item, idx) =>
      idx === 0
        ? {
            ...item,
            stockQty: 2,
            reorderLevel: 10,
            preferredSupplierId: supplier.id,
            batches: [
              {
                id: 'b_exp_01',
                batchNo: 'EXP-01',
                expiryDateAd: '2026-12-01',
                qty: 2,
                unitCost: item.weightedAvgCost || 100,
              },
            ],
          }
        : item
    ),
  };

  const drafts = computeReorderDrafts(stateWithLowAndExpiry);
  assert.ok(drafts.length >= 1);
  assert.ok(drafts.some((d) => d.supplierId === supplier.id));

  const expiryQueue = getExpiryActionQueue(stateWithLowAndExpiry, '2026-12-17', 30);
  const expiredEntry = expiryQueue.find((e) => e.batch.batchNo === 'EXP-01');
  assert.ok(expiredEntry);
  assert.equal(expiredEntry.status, 'EXPIRED');

  const writeOff = writeOffExpiredBatch(stateWithLowAndExpiry, {
    itemId: baseItem.id,
    batchNo: 'EXP-01',
    qty: 2,
    dateAd: '2026-12-17',
    timestampIso: '2026-12-17T10:00:00.000Z',
  });
  const after = writeOff.state.inventory.find((i) => i.id === baseItem.id);
  assert.equal(after?.stockQty, 0);
  assert.equal(writeOff.state.auditLogs.at(-1)?.action, 'EXPIRY_WRITEOFF');
});

test('excelExport preserves UTF-8 BOM, escapes CSV & XML, and creates 7-sheet IRD pack', () => {
  assert.ok(withUtf8Bom('a,b').startsWith(UTF8_BOM));
  assert.equal(escapeCsvCell('Hello, "Nepal"'), '"Hello, ""Nepal"""');

  const xml = buildExcelWorkbookXml([
    {
      name: 'Sales/VAT:Book*Test?ExtraLongNameBeyond31Chars',
      headers: ['Party & Name', 'Amount'],
      rows: [['हिमालय ट्रेडर्स <Ltd>', 12500.5]],
    },
  ]);
  assert.ok(xml.includes('Party &amp; Name'));
  assert.ok(xml.includes('हिमालय ट्रेडर्स &lt;Ltd&gt;'));
  assert.ok(!xml.includes('Sales/VAT:Book*Test'));

  const pack = buildIrdFilingPackWorkbook(createInitialKoshState(), 'ALL');
  const worksheetCount = (pack.match(/<Worksheet /g) ?? []).length;
  assert.equal(worksheetCount, 7);
});

test('bankCsvImport parses quoted CSV, matches invoices, flags duplicates, and posts batch', () => {
  const matrix = parseCsvMatrix('Date,Ref,Desc,Amount\n2026-12-17,REF1,"Shop, ""Kathmandu""",1000');
  assert.equal(matrix[1][2], 'Shop, "Kathmandu"');

  const state = createInitialKoshState();
  const inv = state.invoices.find((i) => i.status !== 'REVERSED' && i.paymentMode !== 'CASH') ?? state.invoices[0];
  const mdr = 10;
  const csv = [
    'Date,Reference,Description,Gross,MDR,Net',
    `${inv.dateAd},FP-9001,"Payment for ${inv.billNo}",${inv.totalAmount.toFixed(2)},${mdr.toFixed(2)},${(inv.totalAmount - mdr).toFixed(2)}`,
    `${inv.dateAd},FP-9002,"Standalone deposit",500.00,0,500.00`,
  ].join('\n');

  const parsed = parseBankStatementCsv(csv, 'FONEPAY', inv.dateAd);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.rows.length, 2);

  const matched = matchStatementRowsToLedger(parsed.rows, state);
  assert.equal(matched[0].status, 'AUTO_MATCHED');
  assert.equal(matched[0].matchedDocNo, inv.billNo);

  const posted = postMatchedBankReconBatch(state, [
    {
      dateAd: inv.dateAd,
      channel: 'FONEPAY_QR',
      referenceId: 'FP-9001',
      grossSettlement: inv.totalAmount,
      mdrFee: mdr,
      linkedDocNo: inv.billNo,
    },
  ]);
  assert.equal(posted.postedCount, 1);

  const reMatched = matchStatementRowsToLedger(parsed.rows, posted.state);
  assert.equal(reMatched[0].status, 'DUPLICATE');
});

test('koshStore multi-workspace keys keep default legacy keys and rotate backup vault', () => {
  const defKeys = workspaceStorageKeys(DEFAULT_WORKSPACE_ID);
  assert.equal(defKeys.legacyKey, 'primary_ledger_v3');
  const branchKeys = workspaceStorageKeys('ws_pokhara');
  assert.equal(branchKeys.legacyKey, null);
  assert.ok(branchKeys.envelopeKey.includes('ws_pokhara'));

  const state = createInitialKoshState();
  const registry = upsertWorkspaceMeta([], 'ws_1', state, '2026-12-17T00:00:00.000Z');
  assert.equal(registry.length, 1);
  assert.equal(registry[0].label, state.company.legalName);

  const mkSnap = (i: number): LocalBackupSnapshot => ({
    id: `s${i}`,
    workspaceId: 'ws_1',
    label: `Snap ${i}`,
    trigger: 'MANUAL',
    savedAtIso: `2026-12-${String(i).padStart(2, '0')}T00:00:00.000Z`,
    checksum: `c${i}`,
    sizeBytes: 100,
    invoiceCount: 1,
    voucherCount: 1,
    state,
  });

  let vault: LocalBackupSnapshot[] = [];
  for (let i = 1; i <= 5; i += 1) {
    vault = addSnapshotToVault(vault, mkSnap(i), 3);
  }
  assert.equal(vault.length, 3);
  assert.equal(vault[0].id, 's5');
  assert.equal(vault[2].id, 's3');
});
