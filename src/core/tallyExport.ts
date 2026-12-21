import { roundPaisa } from './doubleEntry';
import type { Account, JournalEntry, KoshLedgerState } from './types';

function escapeXml(raw: string | number | undefined | null): string {
  const s = String(raw ?? '');
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toTallyDate(dateAd: string): string {
  return dateAd.replace(/-/g, '').slice(0, 8);
}

function mapAccountToTallyParent(account: Account): string {
  if (account.code === '1010') return 'Cash-in-Hand';
  if (account.code === '1020') return 'Bank Accounts';
  if (account.code === '1100' || account.code === '1150') return 'Sundry Debtors';
  if (account.code === '2010' || account.code === '2160') return 'Sundry Creditors';
  if (account.code === '1200') return 'Stock-in-Hand';
  if (account.code.startsWith('13') || account.code === '1500') return 'Fixed Assets';
  if (account.code === '2100' || account.code === '2200' || account.code === '2210') return 'Duties & Taxes';
  switch (account.type) {
    case 'ASSET':
      return 'Current Assets';
    case 'LIABILITY':
      return 'Current Liabilities';
    case 'EQUITY':
      return 'Capital Account';
    case 'INCOME':
      return 'Sales Accounts';
    case 'EXPENSE':
      return 'Indirect Expenses';
    default:
      return 'Suspense A/c';
  }
}

function mapSourceTypeToVoucherType(sourceType: JournalEntry['sourceType']): string {
  switch (sourceType) {
    case 'TAX_INVOICE':
      return 'Sales';
    case 'CREDIT_NOTE':
      return 'Credit Note';
    case 'PURCHASE_TDS':
      return 'Purchase';
    case 'DEBIT_NOTE':
      return 'Debit Note';
    case 'UDHARO_SETTLEMENT':
      return 'Receipt';
    default:
      return 'Journal';
  }
}

export interface TallyExportOptions {
  fiscalYear?: string;
  includeMasters?: boolean;
}

/**
 * Generates a Tally Prime compatible XML Envelope containing Ledgers (CoA)
 * and balanced Accounting Vouchers. Round-trip parseable by `tallyImport.ts`.
 */
export function buildTallyXmlExport(
  state: KoshLedgerState,
  options?: TallyExportOptions
): { xml: string; voucherCount: number; ledgerCount: number } {
  const includeMasters = options?.includeMasters !== false;
  const fyFilter = options?.fiscalYear && options.fiscalYear !== 'ALL' ? options.fiscalYear : null;
  const accountByCode = new Map(state.accounts.map((a) => [a.code, a]));

  const entries = state.journalEntries.filter((e) =>
    fyFilter ? e.fiscalYear === fyFilter : true
  );

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<ENVELOPE>',
    '  <HEADER>',
    '    <TALLYREQUEST>Import Data</TALLYREQUEST>',
    '  </HEADER>',
    '  <BODY>',
    '    <IMPORTDATA>',
    '      <REQUESTDESC>',
    '        <REPORTNAME>Vouchers</REPORTNAME>',
    '        <STATICVARIABLES>',
    `          <SVCURRENTCOMPANY>${escapeXml(state.company.legalName)}</SVCURRENTCOMPANY>`,
    '        </STATICVARIABLES>',
    '      </REQUESTDESC>',
    '      <REQUESTDATA>',
  ];

  let ledgerCount = 0;
  if (includeMasters) {
    for (const acc of state.accounts) {
      ledgerCount += 1;
      lines.push(
        '        <TALLYMESSAGE xmlns:UDF="TallyUDF">',
        `          <LEDGER NAME="${escapeXml(acc.name)}" ACTION="Create">`,
        `            <NAME>${escapeXml(acc.name)}</NAME>`,
        `            <PARENT>${escapeXml(mapAccountToTallyParent(acc))}</PARENT>`,
        '          </LEDGER>',
        '        </TALLYMESSAGE>'
      );
    }
  }

  for (const je of entries) {
    const vchType = mapSourceTypeToVoucherType(je.sourceType);
    const tallyDate = toTallyDate(je.dateAd);
    lines.push(
      '        <TALLYMESSAGE xmlns:UDF="TallyUDF">',
      `          <VOUCHER VCHTYPE="${escapeXml(vchType)}" ACTION="Create">`,
      `            <DATE>${escapeXml(tallyDate)}</DATE>`,
      `            <VOUCHERTYPENAME>${escapeXml(vchType)}</VOUCHERTYPENAME>`,
      `            <VOUCHERNUMBER>${escapeXml(je.voucherNo)}</VOUCHERNUMBER>`,
      `            <REFERENCE>${escapeXml(je.referenceNo || je.voucherNo)}</REFERENCE>`,
      `            <NARRATION>${escapeXml(`${je.narration} [BS ${je.dateBs}]`)}</NARRATION>`
    );

    for (const line of je.lines) {
      const acc = accountByCode.get(line.accountCode);
      const ledgerName = acc?.name ?? `Account ${line.accountCode}`;
      const dr = roundPaisa(line.debit);
      const cr = roundPaisa(line.credit);
      if (dr > 0) {
        // In Tally XML, Debit entries are ISDEEMEDPOSITIVE=Yes with negative AMOUNT
        lines.push(
          '            <ALLLEDGERENTRIES.LIST>',
          `              <LEDGERNAME>${escapeXml(ledgerName)}</LEDGERNAME>`,
          '              <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>',
          `              <AMOUNT>-${dr.toFixed(2)}</AMOUNT>`,
          '            </ALLLEDGERENTRIES.LIST>'
        );
      }
      if (cr > 0) {
        lines.push(
          '            <ALLLEDGERENTRIES.LIST>',
          `              <LEDGERNAME>${escapeXml(ledgerName)}</LEDGERNAME>`,
          '              <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>',
          `              <AMOUNT>${cr.toFixed(2)}</AMOUNT>`,
          '            </ALLLEDGERENTRIES.LIST>'
        );
      }
    }

    lines.push('          </VOUCHER>', '        </TALLYMESSAGE>');
  }

  lines.push(
    '      </REQUESTDATA>',
    '    </IMPORTDATA>',
    '  </BODY>',
    '</ENVELOPE>'
  );

  return {
    xml: lines.join('\n'),
    voucherCount: entries.length,
    ledgerCount,
  };
}
