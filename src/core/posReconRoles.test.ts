import assert from 'node:assert/strict';
import test from 'node:test';
import {
  matchStatementRowsToLedger,
  parseBankStatementCsv,
  postMatchedBankReconBatch,
  STATEMENT_PRESET_META,
} from './bankCsvImport';
import { issueTaxInvoice, verifyAuditChain } from './irdEngine';
import {
  canPerformAction,
  createPinLockConfig,
  removeStaffPinUser,
  upsertStaffPinUser,
  verifyPinAttempt,
} from './security';
import { createInitialKoshState } from '../test-fixtures/seedData';

test('bankCsvImport supports Khalti, IME Pay, Nabil, NIC Asia, and Global IME presets', () => {
  const codes = new Set(STATEMENT_PRESET_META.map((p) => p.code));
  for (const required of ['KHALTI', 'IME_PAY', 'NABIL', 'NIC_ASIA', 'GLOBAL_IME'] as const) {
    assert.ok(codes.has(required), `Missing preset ${required}`);
  }

  const khaltiCsv = [
    'Date,PIDX,Particular,Amount,Fee',
    '2026-12-17,KH-998877,QR Checkout,1130,11.30',
  ].join('\n');
  const khaltiParsed = parseBankStatementCsv(khaltiCsv, 'KHALTI', '2026-12-17');
  assert.equal(khaltiParsed.error, undefined);
  assert.equal(khaltiParsed.rows.length, 1);
  assert.equal(khaltiParsed.rows[0].channel, 'KHALTI');
  assert.equal(khaltiParsed.rows[0].referenceId, 'KH-998877');
  assert.equal(khaltiParsed.rows[0].grossAmount, 1130);
  assert.equal(khaltiParsed.rows[0].mdrFee, 11.3);

  const imeCsv = [
    'Date,Tran ID,Description,Credit Amount',
    '2026-12-17,IME-12345,POS Sale,2260',
  ].join('\n');
  const imeParsed = parseBankStatementCsv(imeCsv, 'IME_PAY', '2026-12-17');
  assert.equal(imeParsed.rows[0].channel, 'IME_PAY');
  assert.equal(imeParsed.rows[0].referenceId, 'IME-12345');

  const nabilCsv = [
    'Txn Date,Cheque/Ref,Particular,Deposit Amt',
    '2026-12-17,NBL-5544,NEFT Transfer,5000',
  ].join('\n');
  assert.equal(parseBankStatementCsv(nabilCsv, 'NABIL', '2026-12-17').rows[0].channel, 'BANK_TRANSFER');

  const nicCsv = [
    'Date,Ref ID,Narration,Credit Amount',
    '2026-12-17,NIC-7711,Customer Transfer,4500',
  ].join('\n');
  assert.equal(parseBankStatementCsv(nicCsv, 'NIC_ASIA', '2026-12-17').rows[0].channel, 'BANK_TRANSFER');

  const gimeCsv = [
    'Date,Ref ID,Particular,Deposit Amt',
    '2026-12-17,GIME-8822,QR Settlement,3200',
  ].join('\n');
  assert.equal(parseBankStatementCsv(gimeCsv, 'GLOBAL_IME', '2026-12-17').rows[0].channel, 'BANK_TRANSFER');
});

test('PRN exact match flips invoice to STATEMENT_MATCHED with valid audit chain', () => {
  const base = createInitialKoshState();
  const customerId = base.parties.find((p) => p.role !== 'SUPPLIER')!.id;

  const issued = issueTaxInvoice(base, {
    dateAd: '2026-12-17',
    partyId: customerId,
    paymentMode: 'BANK_QR',
    paymentChannel: 'FONEPAY_QR',
    paymentReferenceId: 'PRN-2083-ABC9',
    isOnline: false,
    lines: [
      {
        itemCode: 'TEST-QR',
        description: 'Rice Bag 25kg',
        unit: 'Bag',
        quantity: 1,
        unitPrice: 1000,
        discountAmount: 0,
        isVatExempt: false,
      },
    ],
  });

  assert.equal(issued.invoice.paymentVerificationStatus, 'CAPTURED_LOCAL');

  const csv = [
    'Date,PRN,Description,Amount,Fee',
    '2026-12-17,PRN-2083-ABC9,Fonepay settlement,1130,0',
  ].join('\n');
  const parsed = parseBankStatementCsv(csv, 'FONEPAY', '2026-12-17');
  const matches = matchStatementRowsToLedger(parsed.rows, issued.state);

  assert.equal(matches[0].status, 'AUTO_MATCHED');
  assert.equal(matches[0].prnExactMatch, true);
  assert.equal(matches[0].matchedDocNo, issued.invoice.billNo);

  const batch = postMatchedBankReconBatch(issued.state, [
    {
      dateAd: matches[0].row.dateAd,
      channel: matches[0].row.channel,
      referenceId: matches[0].row.referenceId,
      grossSettlement: matches[0].row.grossAmount,
      mdrFee: matches[0].suggestedMdrFee,
      linkedDocNo: matches[0].matchedDocNo,
    },
  ]);

  assert.equal(batch.postedCount, 1);
  assert.equal(batch.verifiedInvoiceCount, 1);

  const updatedInv = batch.state.invoices.find((i) => i.billNo === issued.invoice.billNo)!;
  assert.equal(updatedInv.paymentVerificationStatus, 'STATEMENT_MATCHED');

  const audit = verifyAuditChain(batch.state.auditLogs);
  assert.equal(audit.valid, true);
});

test('bank recon auto-suggests partial matches by amount within +/-3 days', () => {
  const base = createInitialKoshState();
  const customerId = base.parties.find((p) => p.role !== 'SUPPLIER')!.id;

  const issued = issueTaxInvoice(base, {
    dateAd: '2026-12-15',
    partyId: customerId,
    paymentMode: 'BANK_QR',
    paymentChannel: 'ESEWA',
    paymentReferenceId: 'ESW-ORIGINAL-1',
    isOnline: false,
    lines: [
      {
        itemCode: 'TEST-ESW',
        description: 'Cooking Oil 5L',
        unit: 'Jar',
        quantity: 1,
        unitPrice: 2000,
        discountAmount: 0,
        isVatExempt: false,
      },
    ],
  });

  const isolatedState = { ...issued.state, invoices: [issued.invoice] };

  // 2 days later, different PRN/narration, exact amount 2260 -> REVIEW (55 pts)
  const exactCsv = [
    'Date,Ref ID,Description,Amount',
    '2026-12-17,BANK-BATCH-42,Unlabelled Deposit,2260',
  ].join('\n');
  const exactParsed = parseBankStatementCsv(exactCsv, 'NABIL', '2026-12-17');
  const exactMatches = matchStatementRowsToLedger(exactParsed.rows, isolatedState);

  assert.equal(exactMatches[0].status, 'REVIEW');
  assert.equal(exactMatches[0].matchedDocNo, issued.invoice.billNo);
  assert.equal(exactMatches[0].prnExactMatch, undefined);

  // 2 days later, partial amount 1500 (< 2260) -> SUGGESTED (32 pts)
  const partialCsv = [
    'Date,Ref ID,Description,Amount',
    '2026-12-17,BANK-PARTIAL-99,Partial Deposit,1500',
  ].join('\n');
  const partialParsed = parseBankStatementCsv(partialCsv, 'NABIL', '2026-12-17');
  const partialMatches = matchStatementRowsToLedger(partialParsed.rows, isolatedState);

  assert.equal(partialMatches[0].status, 'SUGGESTED');
  assert.equal(partialMatches[0].matchedDocNo, issued.invoice.billNo);
  assert.equal(partialMatches[0].prnExactMatch, undefined);
});

test('multi-user PIN roles enforce unique PINs, last-owner guard, and RBAC matrix', async () => {
  let cfg = await createPinLockConfig('1111', 10, 'Sita Owner');
  assert.equal(cfg.staffUsers?.length, 1);

  cfg = await upsertStaffPinUser(cfg, { name: 'Ram Accountant', role: 'ACCOUNTANT', pin: '2222' });
  cfg = await upsertStaffPinUser(cfg, { name: 'Gita Cashier', role: 'CASHIER', pin: '3333' });
  assert.equal(cfg.staffUsers?.length, 3);

  await assert.rejects(
    () => upsertStaffPinUser(cfg, { name: 'Duplicate Staff', role: 'CASHIER', pin: '2222' }),
    /already assigned/i
  );

  const ownerCheck = await verifyPinAttempt(cfg, '1111');
  assert.equal(ownerCheck.ok, true);
  assert.equal(ownerCheck.matchedUser?.role, 'OWNER');

  const acctCheck = await verifyPinAttempt(cfg, '2222');
  assert.equal(acctCheck.ok, true);
  assert.equal(acctCheck.matchedUser?.role, 'ACCOUNTANT');

  const cashCheck = await verifyPinAttempt(cfg, '3333');
  assert.equal(cashCheck.ok, true);
  assert.equal(cashCheck.matchedUser?.role, 'CASHIER');

  // Cannot remove last Owner
  assert.throws(
    () => removeStaffPinUser(cfg, 'owner_primary'),
    /at least one owner/i
  );

  // Removing cashier succeeds
  const cashierId = cfg.staffUsers!.find((u) => u.role === 'CASHIER')!.id;
  const afterRemove = removeStaffPinUser(cfg, cashierId);
  assert.equal(afterRemove.staffUsers?.length, 2);

  // RBAC matrix checks
  assert.equal(canPerformAction('OWNER', 'MANAGE_USERS'), true);
  assert.equal(canPerformAction('OWNER', 'START_FRESH'), true);
  assert.equal(canPerformAction('ACCOUNTANT', 'BANK_RECON'), true);
  assert.equal(canPerformAction('ACCOUNTANT', 'MANAGE_SECURITY'), false);
  assert.equal(canPerformAction('ACCOUNTANT', 'START_FRESH'), false);
  assert.equal(canPerformAction('CASHIER', 'POS_BILLING'), true);
  assert.equal(canPerformAction('CASHIER', 'BANK_RECON'), false);
  assert.equal(canPerformAction('CASHIER', 'RESTORE_BACKUP'), false);
  assert.equal(canPerformAction(null, 'MANAGE_USERS'), true);

  // Legacy single-PIN config (no staffUsers) falls back to OWNER
  const legacyCfg = { ...cfg, staffUsers: undefined };
  const legacyCheck = await verifyPinAttempt(legacyCfg, '1111');
  assert.equal(legacyCheck.ok, true);
  assert.equal(legacyCheck.matchedUser?.role, 'OWNER');
});
