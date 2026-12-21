import { ReorderSupplierDraft } from './automationEngine';
import {
  buildAnnex13Summary,
  computeFinancialSummary,
  computeTrialBalance,
  NEPAL_TDS_RULES,
} from './doubleEntry';
import { KoshLedgerState } from './types';
import { neutralizeFormulaCell } from './security';

export const UTF8_BOM = '\uFEFF';

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : neutralizeFormulaCell(String(value ?? ''));
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function withUtf8Bom(csv: string): string {
  return csv.startsWith(UTF8_BOM) ? csv : `${UTF8_BOM}${csv}`;
}

export interface ExcelCell {
  value: string | number;
  type?: 'String' | 'Number';
  styleId?: 'Header' | 'Bold' | 'Currency' | 'Default';
}

export interface ExcelSheet {
  name: string;
  headers: string[];
  rows: Array<Array<string | number | ExcelCell>>;
}

function escapeXml(raw: string): string {
  // Strip XML 1.0 illegal control characters while preserving tab, LF, CR.
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSheetName(raw: string): string {
  // Excel restricts sheet names to <=31 chars and forbids \ / ? * [ ] :
  const cleaned = raw.replace(/[\\/?*[\]:]/g, ' ').trim();
  return (cleaned || 'Sheet').slice(0, 31);
}

/**
 * Generates a UTF-8 Excel 2003 SpreadsheetML (.xls) multi-sheet workbook with
 * zero runtime dependencies. Opens cleanly in Microsoft Excel, LibreOffice Calc,
 * and Google Sheets while preserving Nepali Devanagari text.
 */
export function buildExcelWorkbookXml(sheets: ExcelSheet[]): string {
  const sheetXml = sheets
    .map((sheet) => {
      const name = escapeXml(sanitizeSheetName(sheet.name));
      const headerCells = sheet.headers
        .map(
          (h) =>
            `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`
        )
        .join('');
      const bodyRows = sheet.rows
        .map((row) => {
          const cells = row
            .map((raw) => {
              const cell: ExcelCell =
                typeof raw === 'object' && raw !== null ? raw : { value: raw };
              const isNum =
                cell.type === 'Number' ||
                (cell.type === undefined &&
                  typeof cell.value === 'number' &&
                  Number.isFinite(cell.value));
              const typeAttr = isNum ? 'Number' : 'String';
              const styleAttr = cell.styleId ? ` ss:StyleID="${cell.styleId}"` : isNum ? ' ss:StyleID="Currency"' : '';
              const content = isNum
                ? String(Number(cell.value))
                : escapeXml(neutralizeFormulaCell(String(cell.value ?? '')));
              return `<Cell${styleAttr}><Data ss:Type="${typeAttr}">${content}</Data></Cell>`;
            })
            .join('');
          return `<Row>${cells}</Row>`;
        })
        .join('\n      ');

      return `  <Worksheet ss:Name="${name}">
    <Table>
      <Row>${headerCells}</Row>
      ${bodyRows}
    </Table>
  </Worksheet>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal">
      <Font ss:FontName="Calibri" ss:Size="10"/>
    </Style>
    <Style ss:ID="Header">
      <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#0F172A"/>
      <Interior ss:Color="#E2E8F0" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="Bold">
      <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1"/>
    </Style>
    <Style ss:ID="Currency">
      <NumberFormat ss:Format="#,##0.00"/>
    </Style>
  </Styles>
${sheetXml}
</Workbook>`;
}

export function buildIrdFilingPackWorkbook(
  state: KoshLedgerState,
  bsYearMonthFilter?: string
): string {
  const filterMatch = (dateBs: string) =>
    !bsYearMonthFilter || bsYearMonthFilter === 'ALL' || dateBs.startsWith(bsYearMonthFilter);

  const invoices = state.invoices.filter((i) => filterMatch(i.dateBs));
  const creditNotes = state.creditNotes.filter((c) => filterMatch(c.dateBs));
  const purchases = state.purchases.filter((p) => filterMatch(p.dateBs));
  const debitNotes = (state.debitNotes ?? []).filter((d) => filterMatch(d.dateBs));

  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  const summary = computeFinancialSummary(state.accounts, state.journalEntries, state.purchases);
  const annex13 = buildAnnex13Summary(invoices, creditNotes, purchases, debitNotes);

  const outputVat =
    invoices.reduce((s, i) => s + i.vatAmount, 0) -
    creditNotes.reduce((s, c) => s + c.vatAmount, 0);
  const inputVat =
    purchases.reduce((s, p) => s + p.vatAmount, 0) -
    debitNotes.reduce((s, d) => s + d.vatAmount, 0);
  const netVat = outputVat - inputVat;

  const sheets: ExcelSheet[] = [
    {
      name: 'Summary & Maskebari',
      headers: ['Metric', 'Value'],
      rows: [
        ['Legal Name', state.company.legalName],
        ['Branch', state.company.branchName || 'Main'],
        ['PAN / VAT No', state.company.panVatNo],
        ['Fiscal Year', state.company.fiscalYear],
        ['Period Filter (BS)', bsYearMonthFilter && bsYearMonthFilter !== 'ALL' ? bsYearMonthFilter : 'Full Fiscal Year'],
        ['Total Sales Invoices', invoices.length],
        ['Total Credit Notes', creditNotes.length],
        ['Total Purchase Bills', purchases.length],
        ['Output VAT (Bikri Khata)', Number(outputVat.toFixed(2))],
        ['Input VAT Credit (Kharid Khata)', Number(inputVat.toFixed(2))],
        [{ value: 'Net VAT Payable / (Credit)', styleId: 'Bold' }, { value: Number(netVat.toFixed(2)), styleId: 'Currency' }],
        ['Trial Balance Balanced', tb.isBalanced ? 'YES' : 'NO'],
        ['Pending TDS Liability (GL 2200)', Number(summary.tdsPayable.toFixed(2))],
        ['Pending SSF Liability (GL 2300)', Number(summary.ssfPayable.toFixed(2))],
      ],
    },
    {
      name: 'Sales Book (Bikri)',
      headers: ['Date BS', 'Date AD', 'Type', 'Bill / CN No', 'Customer', 'PAN', 'Total (NPR)', 'Exempt', 'Taxable', '13% VAT', 'Ref / Status'],
      rows: [
        ...invoices.map((i) => [
          i.dateBs,
          i.dateAd,
          'TAX_INVOICE',
          i.billNo,
          i.customerName,
          i.customerPan || '',
          Number(i.totalAmount.toFixed(2)),
          Number(i.nonTaxableAmount.toFixed(2)),
          Number(i.taxableAmount.toFixed(2)),
          Number(i.vatAmount.toFixed(2)),
          i.status,
        ]),
        ...creditNotes.map((c) => [
          c.dateBs,
          c.dateAd,
          'CREDIT_NOTE',
          c.creditNoteNo,
          c.customerName,
          c.customerPan || '',
          Number((-c.totalAmount).toFixed(2)),
          Number((-c.nonTaxableAmount).toFixed(2)),
          Number((-c.taxableAmount).toFixed(2)),
          Number((-c.vatAmount).toFixed(2)),
          c.originalBillNo,
        ]),
      ],
    },
    {
      name: 'Purchase Book (Kharid)',
      headers: ['Date BS', 'Date AD', 'Type', 'Ref No', 'Supplier Inv', 'Supplier', 'PAN', 'Total (NPR)', 'Taxable Base', '13% VAT', 'TDS', 'Original Ref'],
      rows: [
        ...purchases.map((p) => [
          p.dateBs,
          p.dateAd,
          'PURCHASE',
          p.billRefNo,
          p.supplierInvoiceNo,
          p.supplierName,
          p.supplierPan || '',
          Number(p.grossAmount.toFixed(2)),
          Number(p.baseAmount.toFixed(2)),
          Number(p.vatAmount.toFixed(2)),
          Number((p.tdsAmount - (p.tdsReversedAmount ?? 0)).toFixed(2)),
          p.tdsDeposited ? 'TDS Deposited' : `Due ${p.tdsDueDateBs}`,
        ]),
        ...debitNotes.map((d) => [
          d.dateBs,
          d.dateAd,
          'DEBIT_NOTE',
          d.debitNoteNo,
          '',
          d.supplierName,
          d.supplierPan || '',
          Number((-d.totalAmount).toFixed(2)),
          Number((-d.baseAmount).toFixed(2)),
          Number((-d.vatAmount).toFixed(2)),
          Number((-(d.reversedTdsAmount ?? 0)).toFixed(2)),
          d.originalBillRefNo,
        ]),
      ],
    },
    {
      name: 'Annex 13',
      headers: ['PAN / VAT', 'Party Name', 'Role', 'Taxable', 'Exempt', 'VAT 13%', 'Net Total', 'Above 1 Lakh'],
      rows: annex13.map((r) => [
        r.panVatNo,
        r.partyName,
        r.type,
        Number(r.taxableSalesOrPurchase.toFixed(2)),
        Number(r.exemptAmount.toFixed(2)),
        Number(r.vatAmount.toFixed(2)),
        Number(r.totalAmount.toFixed(2)),
        r.totalAmount >= 100000 ? 'YES' : 'NO',
      ]),
    },
    {
      name: 'TDS Schedule',
      headers: ['Ref No', 'Date BS', 'Party / Employee', 'PAN', 'Category / Heading', 'TDS Net (NPR)', 'Due Date BS', 'Status'],
      rows: [
        ...purchases
          .filter((p) => p.tdsAmount > 0)
          .map((p) => [
            p.billRefNo,
            p.dateBs,
            p.supplierName,
            p.supplierPan,
            p.tdsCategory !== 'NONE' ? `${p.tdsCategory} [${NEPAL_TDS_RULES[p.tdsCategory].headingCode}]` : 'NONE',
            Number((p.tdsAmount - (p.tdsReversedAmount ?? 0)).toFixed(2)),
            p.tdsDueDateBs,
            p.tdsDeposited ? 'DEPOSITED' : 'PENDING',
          ]),
        ...(state.payrollRecords ?? [])
          .filter((r) => filterMatch(r.dateBs) && r.monthlySalaryTds > 0)
          .map((r) => [
            r.payrollNo,
            r.dateBs,
            r.employeeName,
            r.panNo,
            'SALARY_TDS [11112]',
            Number(r.monthlySalaryTds.toFixed(2)),
            r.tdsDepositedDateBs || 'Next 25th BS',
            r.tdsDeposited ? 'DEPOSITED' : 'PENDING',
          ]),
      ],
    },
    {
      name: 'Trial Balance',
      headers: ['Code', 'Account Name', 'Type', 'Debit (NPR)', 'Credit (NPR)'],
      rows: [
        ...tb.rows.map((r) => [
          r.accountCode,
          r.accountName,
          r.accountType,
          Number(r.netDebit.toFixed(2)),
          Number(r.netCredit.toFixed(2)),
        ]),
        [
          { value: 'TOTAL', styleId: 'Bold' },
          '',
          tb.isBalanced ? 'BALANCED' : 'UNBALANCED',
          Number(tb.totalDebit.toFixed(2)),
          Number(tb.totalCredit.toFixed(2)),
        ],
      ],
    },
    {
      name: 'Profit & Loss',
      headers: ['Line Item', 'Amount (NPR)'],
      rows: [
        ['Gross Sales Revenue', Number(summary.totalRevenue.toFixed(2))],
        ['Less: Sales Returns (Credit Notes)', Number((-summary.salesReturns).toFixed(2))],
        ['Net Sales Revenue', Number(summary.netSales.toFixed(2))],
        ['Total Operating Expenses & COGS', Number(summary.totalExpenses.toFixed(2))],
        [{ value: 'Net Profit / (Loss)', styleId: 'Bold' }, Number(summary.netProfit.toFixed(2))],
      ],
    },
  ];

  return buildExcelWorkbookXml(sheets);
}

export function buildReorderDraftCsv(drafts: ReorderSupplierDraft[]): string {
  const header = 'Supplier,PAN,SKU,Item Name,Unit,Current Qty,Reorder Level,Suggested Order Qty,Est. Unit Cost (NPR),Est. Total (NPR)';
  const lines = [header];
  for (const draft of drafts) {
    for (const line of draft.items) {
      lines.push(
        [
          escapeCsvCell(draft.supplierName),
          escapeCsvCell(draft.supplierPan),
          escapeCsvCell(line.item.sku),
          escapeCsvCell(line.item.name),
          escapeCsvCell(line.item.unit),
          line.currentQty,
          line.reorderLevel,
          line.suggestedOrderQty,
          line.estimatedUnitCost.toFixed(2),
          line.estimatedLineCost.toFixed(2),
        ].join(',')
      );
    }
  }
  return withUtf8Bom(lines.join('\n'));
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
