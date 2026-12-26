import { parseCsv } from '../csvParser';
import { computeInventoryValuation } from '../inventoryEngine';
import { fromPaisa, parseStrictAmount, toPaisa } from '../money';
import type { KoshPluginDefinition, ParsedBankLineCandidate } from './types';

function parseNepalQrSettlementCsv(csvText: string): ParsedBankLineCandidate[] {
  const matrix = parseCsv(csvText);
  if (matrix.length < 2) return [];
  const headers = matrix[0].map((h) => h.toLowerCase());
  const dateIdx = headers.findIndex((h) => h.includes('date'));
  const refIdx = headers.findIndex((h) => h.includes('prn') || h.includes('ref') || h.includes('txn'));
  const amtIdx = headers.findIndex((h) => h.includes('amount') || h.includes('credit') || h.includes('net'));
  const chanIdx = headers.findIndex((h) => h.includes('channel') || h.includes('wallet') || h.includes('gateway'));
  if (dateIdx === -1 || refIdx === -1 || amtIdx === -1) return [];

  const rows: ParsedBankLineCandidate[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const cols = matrix[i];
    const cleanedAmt = (cols[amtIdx] ?? '').replace(/^(?:NPR|Rs\.?)\s*/i, '').trim();
    const parsed = parseStrictAmount(cleanedAmt, { label: 'Settlement amount', allowEmpty: false, allowZero: false });
    if (!parsed.ok) continue;
    const chanRaw = (cols[chanIdx] ?? '').toUpperCase();
    const channelHint = chanRaw.includes('ESEWA')
      ? 'ESEWA'
      : chanRaw.includes('KHALTI')
        ? 'KHALTI'
        : chanRaw.includes('CONNECT')
          ? 'CONNECTIPS'
          : 'FONEPAY_QR';
    rows.push({
      dateAd: (cols[dateIdx] ?? '').slice(0, 10),
      referenceId: cols[refIdx] ?? `QR-${i}`,
      description: `${channelHint} settlement ${cols[refIdx] ?? ''}`.trim(),
      creditAmount: fromPaisa(toPaisa(parsed.value)),
      debitAmount: 0,
      channelHint,
    });
  }
  return rows;
}

export const BUILT_IN_KOSH_PLUGINS: readonly KoshPluginDefinition[] = [
  {
    manifest: {
      id: 'plug-nepal-qr-settlements',
      name: 'Nepal QR & Wallet Settlement Parser',
      nameNe: 'नेपाल QR र वालेट सेटलमेन्ट पार्सर',
      version: '1.1.0',
      slot: 'BANK_PARSER',
      capabilities: ['parse:bank-statement'],
      description:
        'Parses Fonepay, eSewa, Khalti, and ConnectIPS settlement CSV rows into bank reconciliation candidates.',
      descriptionNe:
        'फोनपे, इसेवा, खल्ती र कनेक्टआइपिएस सेटलमेन्ट CSV लाई बैंक मिलानमा रूपान्तरण गर्छ।',
      sandboxed: true,
    },
    parseBankCsv: parseNepalQrSettlementCsv,
  },
  {
    manifest: {
      id: 'plug-pharmacy-fefo-guard',
      name: 'Pharmacy FEFO & 5% HST Pack',
      nameNe: 'फार्मेसी FEFO र ५% HST प्याक',
      version: '1.1.0',
      slot: 'INDUSTRY_PACK',
      capabilities: ['read:ledger', 'verify:audit', 'propose:draft'],
      description:
        'Checks expired/30-day expiring batches and proposes 5% HST or VAT-exempt medical defaults.',
      descriptionNe:
        'म्याद नाघ्न लागेका ब्याच जाँच गर्छ र ५% HST वा भ्याट छुट मेडिकल सुझाव दिन्छ।',
      sandboxed: true,
      businessModes: ['PHARMACY'],
    },
    runAuditCheck: (snapshot, projection) => {
      const val = computeInventoryValuation(
        projection.inventory.map((i) => ({
          id: i.id,
          sku: i.sku,
          name: i.name,
          unit: i.unit,
          weightedAvgCost: i.weightedAvgCost,
          sellingPrice: i.sellingPrice,
          stockQty: i.stockQty,
          reorderLevel: i.reorderLevel,
          isVatExempt: i.isVatExempt,
          batches: i.batches ? i.batches.map((b) => ({ ...b })) : undefined,
        })),
        snapshot.activeDateAd
      );
      const findings: Array<{ code: string; severity: 'PASS' | 'WARN' | 'FAIL'; title: string; detail: string }> = [];
      if (val.expiredBatches.length > 0) {
        findings.push({
          code: 'PHARM-EXP-01',
          severity: 'FAIL',
          title: 'Expired stock batches present',
          detail: `${val.expiredBatches.length} batch(es) expired as of ${snapshot.activeDateAd}. Write off via Stock Adjustment.`,
        });
      } else if (val.expiringSoonBatches.length > 0) {
        findings.push({
          code: 'PHARM-EXP-30',
          severity: 'WARN',
          title: 'Batches expiring within 30 days',
          detail: `${val.expiringSoonBatches.length} batch(es) approaching expiry. Prioritize FEFO dispatch.`,
        });
      } else {
        findings.push({
          code: 'PHARM-EXP-OK',
          severity: 'PASS',
          title: 'FEFO batch hygiene verified',
          detail: 'No expired or soon-expiring stock lots detected.',
        });
      }
      return findings;
    },
  },
  {
    manifest: {
      id: 'plug-wholesale-godown-audit',
      name: 'Wholesale Godown & Credit Exposure Guard',
      nameNe: 'होलसेल गोदाम र उधारो सीमा जाँच',
      version: '1.1.0',
      slot: 'AUDIT_CHECK',
      capabilities: ['read:ledger', 'verify:audit'],
      description:
        'Audits per-godown physical stock reconciliation against total SKU quantity and flags parties above 85% credit limit.',
      descriptionNe:
        'सबै गोदामको भौतिक मौज्दात र ८५% भन्दा बढी उधारो सीमा पुगेका ग्राहक जाँच गर्छ।',
      sandboxed: true,
      businessModes: ['WHOLESALE_HARDWARE'],
    },
    runAuditCheck: (_snapshot, projection) => {
      let mismatchCount = 0;
      for (const item of projection.inventory) {
        if (!item.stockByGodown) continue;
        const sumPaisa = Object.values(item.stockByGodown).reduce((a, b) => a + toPaisa(b), 0);
        if (Math.abs(sumPaisa - toPaisa(item.stockQty)) > 1) {
          mismatchCount++;
        }
      }
      const nearLimit = projection.creditExposure.filter(
        (b) => b.creditLimitNpr > 0 && b.receivableBalance >= b.creditLimitNpr * 0.85
      );
      return [
        mismatchCount > 0
          ? {
              code: 'GD-QTY-ERR',
              severity: 'FAIL' as const,
              title: 'Godown stock sum mismatch',
              detail: `${mismatchCount} SKU(s) have stockByGodown total != stockQty (${projection.godowns.length} godowns).`,
            }
          : {
              code: 'GD-QTY-OK',
              severity: 'PASS' as const,
              title: 'Multi-godown matrix reconciled',
              detail: `All ${projection.inventory.length} SKU(s) reconcile across ${projection.godowns.length} godown(s).`,
            },
        nearLimit.length > 0
          ? {
              code: 'CR-LIM-WARN',
              severity: 'WARN' as const,
              title: 'High credit-limit exposure',
              detail: `${nearLimit.map((x) => x.partyName).join(', ')} at >=85% of credit limit.`,
            }
          : {
              code: 'CR-LIM-OK',
              severity: 'PASS' as const,
              title: 'Credit limits nominal',
              detail: 'No customer exceeds 85% credit limit threshold.',
            },
      ];
    },
  },
  {
    manifest: {
      id: 'plug-customs-export-footer',
      name: 'Nepal Customs & Export 0% Print Footer',
      nameNe: 'भन्सार र ०% निर्यात बिल फुटर',
      version: '1.1.0',
      slot: 'PRINT_TEMPLATE',
      capabilities: ['read:ledger', 'render:print-footer'],
      description:
        'Appends standardized Nepal VAT Schedule zero-rated export & dispatch declaration text on invoice print sheets.',
      descriptionNe:
        'बिल प्रिन्टमा ०% निर्यात कर घोषणा र प्रेषण विवरण थप्छ।',
      sandboxed: true,
    },
    getPrintFooterLines: (snapshot) => [
      `Zero-Rated Export / Statutory Dispatch Declaration — ${snapshot.legalName} (PAN ${snapshot.panVatNo})`,
      'Goods/services verified against IRD Nepal VAT Act Schedule 2 & Customs Declaration.',
    ],
  },
  {
    manifest: {
      id: 'plug-fy2083-salary-guard',
      name: 'FY Budget Tax Rule Pack Synchronizer',
      nameNe: 'आ.व. कर नियम प्याक जाँचक',
      version: '1.1.0',
      slot: 'RULE_PACK',
      capabilities: ['read:ledger', 'verify:audit'],
      description:
        'Verifies active Payroll Tax Rule Pack effective FY matches the workspace active Bikram Sambat fiscal year and flags unverified custom packs.',
      descriptionNe:
        'सक्रिय कर नियम प्याक, चालू आर्थिक वर्ष र प्रमाणित स्थिति जाँच गर्छ।',
      sandboxed: true,
    },
    runAuditCheck: (snapshot, projection) => {
      const meta = projection.taxRulePackMeta;
      const matchesFy = meta.effectiveFy === snapshot.fiscalYear;
      const findings: Array<{ code: string; severity: 'PASS' | 'WARN' | 'FAIL'; title: string; detail: string }> = [
        matchesFy
          ? {
              code: 'RULE-FY-OK',
              severity: 'PASS',
              title: `Tax Rule Pack aligned to FY ${snapshot.fiscalYear}`,
              detail: `${meta.title} (${meta.packId}) active.`,
            }
          : {
              code: 'RULE-FY-WARN',
              severity: 'WARN',
              title: 'Tax Rule Pack FY mismatch',
              detail: `Active pack "${meta.packId}" targets FY ${meta.effectiveFy}, while ledger is in FY ${snapshot.fiscalYear}.`,
            },
      ];
      if (meta.trustLevel === 'CUSTOM_UNVERIFIED') {
        findings.push({
          code: 'RULE-TRUST-CUSTOM',
          severity: 'WARN',
          title: 'Custom unverified tax rule pack active',
          detail: `Pack "${meta.packId}" was imported locally. Verify slabs and TDS rates against the published Nepal Finance Act before filing.`,
        });
      }
      return findings;
    },
  },
  {
    manifest: {
      id: 'plug-ird-forensic-checks',
      name: 'IRD Forensic & Pre-Issue Invoice Guard',
      nameNe: 'IRD फरेन्सिक र पूर्व-बीजक जाँचक',
      version: '1.0.0',
      slot: 'INVOICE_VALIDATOR',
      capabilities: ['read:ledger', 'verify:audit', 'verify:pre-issue'],
      description:
        'Flags duplicate supplier bills, high-value cash invoices (>= NPR 100,000), and tax invoices above NPR 10,000 missing a buyer PAN.',
      descriptionNe:
        'दोहोरिएको खरिद बिल, रु १,००,००० माथिको नगद बिल र रु १०,००० माथिको कर बीजकमा पान नम्बर अभाव जाँच गर्छ।',
      sandboxed: true,
    },
    trustTier: 'VERIFIED_BUILTIN',
    runAuditCheck: (_snapshot, projection) => {
      const seenSupplierBills = new Set<string>();
      const duplicates: string[] = [];
      for (const p of projection.purchaseHeaders) {
        const key = `${p.partyId}::${p.supplierInvoiceNo.trim().toLowerCase()}`;
        if (p.supplierInvoiceNo.trim() && seenSupplierBills.has(key)) {
          duplicates.push(`${p.billRefNo} (${p.supplierInvoiceNo})`);
        }
        seenSupplierBills.add(key);
      }

      const highCashBills = projection.invoiceSummaries.filter(
        (inv) => inv.status !== 'REVERSED' && inv.paymentMode === 'CASH' && inv.totalAmount >= 100_000
      );

      const findings: Array<{ code: string; severity: 'PASS' | 'WARN' | 'FAIL'; title: string; detail: string }> = [
        duplicates.length > 0
          ? {
              code: 'IRD-DUP-BILL',
              severity: 'FAIL',
              title: 'Duplicate supplier invoice numbers detected',
              detail: `${duplicates.length} duplicate bill(s): ${duplicates.slice(0, 4).join(', ')}.`,
            }
          : {
              code: 'IRD-DUP-OK',
              severity: 'PASS',
              title: 'No duplicate supplier invoice numbers',
              detail: `Checked ${projection.purchaseHeaders.length} purchase bill header(s).`,
            },
        highCashBills.length > 0
          ? {
              code: 'IRD-CASH-100K',
              severity: 'WARN',
              title: 'High-value cash invoices recorded',
              detail: `${highCashBills.length} active cash invoice(s) >= NPR 100,000. Verify banking trail and buyer PAN.`,
            }
          : {
              code: 'IRD-CASH-OK',
              severity: 'PASS',
              title: 'Cash invoice thresholds nominal',
              detail: 'No active cash invoice meets or exceeds NPR 100,000.',
            },
      ];
      return findings;
    },
    validateInvoiceDraft: (_snapshot, draft) => {
      const findings: Array<{ code: string; severity: 'INFO' | 'WARN' | 'BLOCK'; title: string; detail: string }> = [];
      if (draft.vatAmount > 0 && draft.totalAmount > 10_000 && !draft.buyerPan.trim()) {
        findings.push({
          code: 'PRE-PAN-REQ',
          severity: 'BLOCK',
          title: 'Buyer PAN required above NPR 10,000',
          detail: 'Tax invoices exceeding NPR 10,000 require buyer PAN/VAT entry before issuance.',
        });
      }
      if (draft.paymentMode === 'CASH' && draft.totalAmount >= 100_000) {
        findings.push({
          code: 'PRE-CASH-LIM',
          severity: 'WARN',
          title: 'High-value cash transaction',
          detail: 'Cash settlement >= NPR 100,000 is flagged for statutory review; prefer bank/QR.',
        });
      }
      if (draft.hasBatchExpiryMissing) {
        findings.push({
          code: 'PRE-BATCH-EXP',
          severity: 'WARN',
          title: 'Batch expiry date missing',
          detail: 'Verify lot expiry dates for FEFO compliance before issuing.',
        });
      }
      return findings;
    },
  },
  {
    manifest: {
      id: 'plug-management-ratios',
      name: 'Management KPI & VAT Ratio Pack',
      nameNe: 'व्यवस्थापन अनुपात र भ्याट विश्लेषण',
      version: '1.0.0',
      slot: 'REPORT_EXTENSION',
      capabilities: ['read:ledger', 'read:gl-summary'],
      description:
        'Computes read-only effective VAT ratio, cash-invoice share, and average bill value using integer-paisa arithmetic.',
      descriptionNe:
        'अन्तरिम भ्याट अनुपात, नगद बिल हिस्सा र औसत बिल रकम सुरक्षित रूपमा गणना गर्छ।',
      sandboxed: true,
    },
    trustTier: 'VERIFIED_BUILTIN',
    computeReportMetrics: (_snapshot, projection) => {
      const active = projection.invoiceSummaries.filter((i) => i.status !== 'REVERSED');
      if (active.length === 0) {
        return [
          {
            id: 'effective-vat-ratio',
            label: 'Effective VAT Ratio',
            value: 0,
            formattedValue: '0.0%',
            unit: 'PERCENT',
            tone: 'neutral',
          },
          {
            id: 'cash-invoice-share',
            label: 'Cash Invoice Share',
            value: 0,
            formattedValue: '0.0%',
            unit: 'PERCENT',
            tone: 'neutral',
          },
          {
            id: 'avg-bill-value',
            label: 'Average Bill Value',
            value: 0,
            formattedValue: 'NPR 0.00',
            unit: 'NPR',
            tone: 'neutral',
          },
        ];
      }
      let totalPaisa = 0;
      let vatPaisa = 0;
      let taxableBasePaisa = 0;
      let cashPaisa = 0;
      for (const inv of active) {
        const invPaisa = toPaisa(inv.totalAmount);
        totalPaisa += invPaisa;
        vatPaisa += toPaisa(inv.vatAmount);
        taxableBasePaisa += toPaisa(inv.taxableAmount) + toPaisa(inv.nonTaxableAmount);
        if (inv.paymentMode === 'CASH') {
          cashPaisa += invPaisa;
        }
      }
      const vatRatio = taxableBasePaisa > 0 ? Math.round((vatPaisa / taxableBasePaisa) * 1000) / 10 : 0;
      const cashShare = totalPaisa > 0 ? Math.round((cashPaisa / totalPaisa) * 1000) / 10 : 0;
      const avgBill = fromPaisa(Math.round(totalPaisa / active.length));
      return [
        {
          id: 'effective-vat-ratio',
          label: 'Effective VAT Ratio',
          value: vatRatio,
          formattedValue: `${vatRatio.toFixed(1)}%`,
          unit: 'PERCENT',
          tone: 'positive',
        },
        {
          id: 'cash-invoice-share',
          label: 'Cash Invoice Share',
          value: cashShare,
          formattedValue: `${cashShare.toFixed(1)}%`,
          unit: 'PERCENT',
          tone: cashShare >= 50 ? 'caution' : 'neutral',
        },
        {
          id: 'avg-bill-value',
          label: 'Average Bill Value',
          value: avgBill,
          formattedValue: `NPR ${avgBill.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          unit: 'NPR',
          tone: 'neutral',
        },
      ];
    },
  },
];
