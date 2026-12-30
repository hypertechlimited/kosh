import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialKoshState } from '../test-fixtures/seedData';
import { KEYBOARD_SHORTCUTS } from './appConfig';
import {
  buildGeneralLedgerReport,
  computeAccountLedger,
  computeTrialBalance,
  roundPaisa,
} from './doubleEntry';
import {
  buildGeneralLedgerCsv,
  buildGeneralLedgerXlsx,
  buildTrialBalanceCsv,
  buildTrialBalanceXlsx,
  UTF8_BOM,
} from './excelExport';
import { computeCashierShiftSummary } from './shiftReport';
import { buildXlsxWorkbookBytes, crc32 } from './xlsxWriter';
import { filterShortcuts } from '../components/shell/ShortcutsModal';
import { resolveAltNumberNav, resolveChordNav } from '../hooks/useGlobalShortcuts';

test('xlsxWriter emits a CRC32-valid OOXML ZIP archive with Devanagari & formula neutralization', () => {
  const bytes = buildXlsxWorkbookBytes([
    {
      name: 'Trial Balance',
      headers: ['Code', 'Name', 'Debit'],
      rows: [
        ['1010', 'नगद खाता', 1500.5],
        ['4010', '=CMD|"/C calc"!A0', 250],
      ],
    },
    {
      name: 'Report Info',
      headers: ['Field', 'Value'],
      rows: [['Scope', 'FY 2081/82']],
    },
  ]);

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // ZIP local file header magic: PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034b50);

  // Verify end-of-central-directory signature at tail
  const eocdOffset = bytes.byteLength - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  assert.equal(totalEntries, 7); // Content_Types, root rels, workbook, workbook rels, styles, 2 sheets

  const text = new TextDecoder().decode(bytes);
  assert.ok(text.includes('[Content_Types].xml'));
  assert.ok(text.includes('xl/workbook.xml'));
  assert.ok(text.includes('xl/styles.xml'));
  assert.ok(text.includes('xl/worksheets/sheet1.xml'));
  assert.ok(text.includes('xl/worksheets/sheet2.xml'));
  assert.ok(text.includes('नगद खाता'));
  // Formula-injection cell must be neutralized with leading apostrophe (XML-escaped as &apos;)
  assert.ok(text.includes('&apos;=CMD'));
  assert.equal(text.includes('<t>=CMD'), false);

  // Known IEEE CRC32 test vector for "123456789"
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('date-ranged trial balance and general ledger preserve opening, running, and closing invariants', () => {
  const state = createInitialKoshState();
  const dates = Array.from(new Set(state.journalEntries.map((j) => j.dateAd))).sort();
  assert.ok(dates.length >= 2, 'Expected seed data to span multiple dates');

  const midDate = dates[Math.floor(dates.length / 2)];

  const rangedTb = computeTrialBalance(state.accounts, state.journalEntries, {
    fromDateAd: midDate,
  });
  assert.equal(rangedTb.isBalanced, true, 'Date-ranged trial balance must remain balanced');

  const fullGl = buildGeneralLedgerReport(state.accounts, state.journalEntries);
  assert.ok(fullGl.sections.length > 0);
  assert.equal(roundPaisa(fullGl.totalDebit), roundPaisa(fullGl.totalCredit));

  const rangedGl = buildGeneralLedgerReport(state.accounts, state.journalEntries, {
    fromDateAd: midDate,
  });
  for (const section of rangedGl.sections) {
    const ledger = computeAccountLedger(section.account.code, state.accounts, state.journalEntries, {
      fromDateAd: midDate,
    });
    assert.equal(
      roundPaisa(section.openingBalance + section.totalDebit - section.totalCredit),
      roundPaisa(section.closingBalance),
      `Closing balance invariant failed for GL ${section.account.code}`
    );
    assert.equal(section.openingBalance, ledger.openingBalance);
    assert.equal(section.closingBalance, ledger.closingBalance);
    if (section.rows.length > 0) {
      assert.ok(section.rows.every((r) => r.dateAd >= midDate));
    }
  }
});

test('Trial Balance and General Ledger CSV/XLSX exports include UTF-8 BOM, BS/AD dates, and valid archives', () => {
  const state = createInitialKoshState();
  const firstDate = state.journalEntries.map((j) => j.dateAd).sort()[0];
  const lastDate = state.journalEntries.map((j) => j.dateAd).sort().slice(-1)[0];
  const period = { fiscalYear: 'ALL', fromDateAd: firstDate, toDateAd: lastDate };

  const tbCsv = buildTrialBalanceCsv(state, period);
  assert.ok(tbCsv.startsWith(UTF8_BOM));
  assert.ok(tbCsv.includes('Account Name (NE)'));
  assert.ok(tbCsv.includes('Balanced (Dr = Cr)'));

  const glCsv = buildGeneralLedgerCsv(state, period);
  assert.ok(glCsv.startsWith(UTF8_BOM));
  assert.ok(glCsv.includes('Date (BS)'));
  assert.ok(glCsv.includes('Date (AD)'));
  assert.ok(glCsv.includes('Running Balance (NPR)'));
  assert.ok(glCsv.includes('GRAND TOTAL'));

  const tbXlsx = buildTrialBalanceXlsx(state, period);
  const glXlsx = buildGeneralLedgerXlsx(state, period);
  assert.equal(new DataView(tbXlsx.buffer, tbXlsx.byteOffset, 4).getUint32(0, true), 0x04034b50);
  assert.equal(new DataView(glXlsx.buffer, glXlsx.byteOffset, 4).getUint32(0, true), 0x04034b50);
  assert.ok(new TextDecoder().decode(glXlsx).includes('Account Summary'));
});

test('computeCashierShiftSummary includes taxable, non-taxable, VAT collected, and returns breakdown', () => {
  const state = createInitialKoshState();
  const activeInv = state.invoices[0];
  assert.ok(activeInv, 'Seed state should contain at least one invoice');

  const summary = computeCashierShiftSummary(state, activeInv.dateAd, 'Cashier Test');
  assert.ok(summary.invoiceCount >= 1);
  assert.equal(
    roundPaisa(summary.taxableSales + summary.nonTaxableSales + summary.vatCollected),
    roundPaisa(summary.grossSales)
  );
  assert.equal(roundPaisa(summary.grossSales - summary.returnsTotal), roundPaisa(summary.netSales));
  assert.equal(
    roundPaisa(summary.cashCollected + summary.digitalCollected + summary.creditSales),
    roundPaisa(summary.grossSales)
  );
});

test('keyboard shortcuts cover all accounting tabs, chords, Alt+1..9, and category/search filtering', () => {
  assert.ok(KEYBOARD_SHORTCUTS.length >= 16);
  const categories = new Set(KEYBOARD_SHORTCUTS.map((s) => s.category));
  assert.ok(categories.has('navigation'));
  assert.ok(categories.has('actions'));
  assert.ok(categories.has('system'));

  assert.equal(resolveChordNav('o'), 'overview');
  assert.equal(resolveChordNav('R'), 'reports');
  assert.equal(resolveChordNav('c'), 'compliance');
  assert.equal(resolveChordNav('s'), 'settings');
  assert.equal(resolveChordNav('z'), null);

  assert.equal(resolveAltNumberNav('1'), 'overview');
  assert.equal(resolveAltNumberNav('7'), 'reports');
  assert.equal(resolveAltNumberNav('9'), 'advisor');
  assert.equal(resolveAltNumberNav('0'), null);

  const navOnly = filterShortcuts(KEYBOARD_SHORTCUTS, 'navigation', '');
  assert.ok(navOnly.length >= 10);
  assert.ok(navOnly.every((s) => s.category === 'navigation'));

  const thermalHits = filterShortcuts(KEYBOARD_SHORTCUTS, 'all', 'thermal');
  assert.equal(thermalHits.length, 1);
  assert.equal(thermalHits[0].key, 'D');

  const nepaliHits = filterShortcuts(KEYBOARD_SHORTCUTS, 'all', 'रिपोर्ट');
  assert.ok(nepaliHits.some((s) => s.key === 'G R'));
});
