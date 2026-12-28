import {
  BS_MAX_YEAR,
  BS_MIN_YEAR,
  PATCHED_BS_REGISTRY,
  runBsPlausibilityAudit,
} from '../bsCalendarData';
import { parseCsv } from '../csvParser';
import { roundNpr } from '../money';
import { validateWebhookTargetUrl } from '../offlineOutbox';
import { IMPORT_LIMITS, safeJsonParse } from '../security';
import type {
  ErpImportPreview,
  KoshPluginDefinition,
  LabelSpec,
  ThermalReceiptLine,
  WebhookEnvelope,
} from './types';

function stripControlChars(raw: string, maxLen = 80): string {
  const src = String(raw ?? '');
  let out = '';
  for (let i = 0; i < src.length; i += 1) {
    const code = src.charCodeAt(i);
    out += code <= 0x1f || code === 0x7f ? ' ' : src[i];
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function padLine(left: string, right: string, width: number): string {
  const l = stripControlChars(left, width);
  const r = stripControlChars(right, width);
  const gap = Math.max(1, width - l.length - r.length);
  return `${l}${' '.repeat(gap)}${r}`.slice(0, width);
}

export const HYBRID_ERP_PLUGINS: readonly KoshPluginDefinition[] = [
  {
    manifest: {
      id: 'plug-bs-calendar-integrity',
      name: 'BS 1975–2100 Calendar Integrity Audit',
      nameNe: 'बि.सं. १९७५–२१०० पात्रो शुद्धता जाँचक',
      version: '1.0.0',
      slot: 'AUDIT_CHECK',
      capabilities: ['read:ledger', 'verify:audit'],
      description:
        'Audits the active 126-year BS calendar registry for continuity breaks, 364/367-day anomalies, and provisional year flags.',
      descriptionNe:
        '१२६ वर्षे बि.सं. पात्रोमा निरन्तरता, दिन संख्या र अस्थायी वर्षहरूको शुद्धता जाँच गर्छ।',
      sandboxed: true,
    },
    trustTier: 'VERIFIED_BUILTIN',
    runAuditCheck: () => {
      const findings = runBsPlausibilityAudit(PATCHED_BS_REGISTRY);
      const hardErrors = findings.filter((f) => f.severity === 'ERROR');
      const provisionalCount = PATCHED_BS_REGISTRY.filter((y) => y.status !== 'CONSENSUS').length;
      if (hardErrors.length > 0) {
        return [
          {
            code: 'BS-CAL-ERR',
            severity: 'FAIL',
            title: 'BS calendar continuity or day-count defect',
            detail: `${hardErrors.length} critical issue(s): ${hardErrors[0].detail}`,
          },
        ];
      }
      return [
        {
          code: 'BS-CAL-OK',
          severity: 'PASS',
          title: `BS ${BS_MIN_YEAR}–${BS_MAX_YEAR} registry verified`,
          detail: `${PATCHED_BS_REGISTRY.length} years checked with zero continuity errors (${provisionalCount} non-consensus/provisional years carry inline notices).`,
        },
      ];
    },
  },
  {
    manifest: {
      id: 'plug-thermal-label-50x25',
      name: 'Barcode & QR Label Spec (50×25mm / 40×30mm)',
      nameNe: 'बारकोड र QR लेबल टेम्प्लेट (50×25 / 40×30 मि.मि.)',
      version: '1.0.0',
      slot: 'LABEL_TEMPLATE',
      capabilities: ['read:ledger', 'render:label'],
      description:
        'Generates control-char-stripped thermal barcode/QR label specs for inventory shelves and retail packs.',
      descriptionNe:
        'सामान र र्याकको लागि सुरक्षित बारकोड तथा QR थर्मल लेबल स्पेक बनाउँछ।',
      sandboxed: true,
    },
    trustTier: 'VERIFIED_BUILTIN',
    renderLabelSpec: (snapshot, input): LabelSpec => {
      const size = input.size === '40x30mm' ? '40x30mm' : '50x25mm';
      const sku = stripControlChars(input.sku || 'SKU-000', 32);
      const barcode = stripControlChars(input.barcode || sku, 40);
      const name = stripControlChars(input.name || 'Item', 42);
      const priceText = Number.isFinite(input.priceNpr)
        ? `NPR ${Math.max(0, input.priceNpr).toFixed(2)}`
        : 'NPR 0.00';
      return {
        size,
        title: stripControlChars(snapshot.legalName, 36),
        subtitle: name,
        sku,
        barcodeValue: barcode,
        priceText,
        lines: [
          stripControlChars(snapshot.legalName, 32),
          name,
          `${sku} · ${priceText}`,
          barcode,
        ],
      };
    },
  },
  {
    manifest: {
      id: 'plug-thermal-receipt-80mm',
      name: 'Thermal Receipt Formatter (58mm / 80mm)',
      nameNe: 'थर्मल रसिद ढाँचा (58mm / 80mm)',
      version: '1.0.0',
      slot: 'THERMAL_PRINT_TEMPLATE',
      capabilities: ['read:ledger', 'render:thermal-receipt'],
      description:
        'Produces clean, ESC/POS-safe plain-text receipt layouts for 58mm and 80mm POS printers without raw HTML injection.',
      descriptionNe:
        '५८ मि.मि. र ८० मि.मि. थर्मल प्रिन्टरको लागि सुरक्षित सादा रसिद ढाँचा तयार गर्छ।',
      sandboxed: true,
    },
    trustTier: 'VERIFIED_BUILTIN',
    renderThermalReceipt: (snapshot, input): ThermalReceiptLine[] => {
      const width = input.width === '58mm' ? 32 : 42;
      const divider = '-'.repeat(width);
      const total = Number.isFinite(input.totalAmount) ? Math.max(0, input.totalAmount).toFixed(2) : '0.00';
      const vat = Number.isFinite(input.vatAmount) ? Math.max(0, input.vatAmount).toFixed(2) : '0.00';
      return [
        { align: 'center', bold: true, text: stripControlChars(snapshot.legalName, width) },
        { align: 'center', text: `PAN/VAT: ${stripControlChars(snapshot.panVatNo, 16)} · FY ${stripControlChars(snapshot.fiscalYear, 9)}` },
        { align: 'left', text: divider },
        { align: 'left', text: padLine(`Bill: ${stripControlChars(input.billNo, 20)}`, stripControlChars(input.dateBs, 12), width) },
        { align: 'left', text: `Buyer: ${stripControlChars(input.buyerName || 'Walk-in', width - 7)}` },
        { align: 'left', text: divider },
        { align: 'left', text: padLine('VAT (13%)', `NPR ${vat}`, width) },
        { align: 'left', bold: true, text: padLine('TOTAL', `NPR ${total}`, width) },
        { align: 'left', text: divider },
        { align: 'center', text: 'Offline-first · Verified Copy' },
      ];
    },
  },
  {
    manifest: {
      id: 'plug-webhook-erp-connector',
      name: 'Signed ERP Webhook Envelope Builder',
      nameNe: 'हस्ताक्षरित ERP वेबहुक कनेक्टर',
      version: '1.0.0',
      slot: 'CONNECTOR_WEBHOOK',
      capabilities: ['read:ledger', 'dispatch:webhook'],
      description:
        'Validates HTTPS targets and constructs secret-free canonical webhook envelopes queued through the global offline outbox.',
      descriptionNe:
        'HTTPS ठेगाना जाँच गरी अफलाइन आउटबक्समार्फत पठाइने सुरक्षित वेबहुक प्याकेट बनाउँछ।',
      sandboxed: true,
    },
    trustTier: 'VERIFIED_BUILTIN',
    buildWebhookEnvelope: (snapshot, input): WebhookEnvelope => {
      const check = validateWebhookTargetUrl(input.targetUrl);
      if (!check.ok) {
        throw new Error(check.error);
      }
      const event = stripControlChars(input.event || 'invoice.issued', 64);
      const refId = stripControlChars(input.entityRef || 'REF', 48);
      return {
        event,
        targetUrl: check.url,
        idempotencyKey: `wh:${snapshot.panVatNo}:${event}:${refId}`,
        headers: {
          'Content-Type': 'application/json',
          'X-Kosh-Event': event,
          'X-Kosh-Signature-Alg': 'HMAC-SHA256',
          'X-Kosh-FY': snapshot.fiscalYear,
        },
        body: {
          schema: 'kosh.webhook.v1',
          event,
          entityRef: refId,
          fiscalYear: snapshot.fiscalYear,
          panVatNo: snapshot.panVatNo,
          timestampIso: input.timestampIso ?? new Date().toISOString(),
          summary: stripControlChars(input.summary ?? '', 140),
        },
      };
    },
  },
  {
    manifest: {
      id: 'plug-erp-canonical-importer',
      name: 'Hybrid ERP Canonical Importer (JSON / CSV)',
      nameNe: 'हाइब्रिड ERP डेटा आयात जाँचक (JSON / CSV)',
      version: '1.0.0',
      slot: 'ERP_IMPORTER',
      capabilities: ['import:erp-data'],
      description:
        'Validates external ERP SKU or Party records from JSON/CSV with prototype-pollution protection before manual review.',
      descriptionNe:
        'बाहिरी ERP बाट आएको JSON वा CSV सामान/पार्टी विवरण सुरक्षित रूपमा जाँच र पूर्वावलोकन गर्छ।',
      sandboxed: true,
    },
    trustTier: 'VERIFIED_BUILTIN',
    parseErpImport: (rawText): ErpImportPreview => {
      const trimmed = String(rawText ?? '').trim();
      if (!trimmed) {
        return { format: 'UNKNOWN', validCount: 0, rejectedCount: 0, records: [], errors: ['Empty input.'] };
      }
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          const parsed = safeJsonParse<unknown>(trimmed, IMPORT_LIMITS.MAX_BACKUP_BYTES);
          const list = Array.isArray(parsed)
            ? parsed
            : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).records)
              ? ((parsed as Record<string, unknown>).records as unknown[])
              : [];
          const records: ErpImportPreview['records'] = [];
          const errors: string[] = [];
          list.slice(0, 200).forEach((entry, idx) => {
            if (!entry || typeof entry !== 'object') {
              errors.push(`Row ${idx + 1}: expected object.`);
              return;
            }
            const rec = entry as Record<string, unknown>;
            const code = stripControlChars(String(rec.sku ?? rec.code ?? rec.pan ?? ''), 32);
            const name = stripControlChars(String(rec.name ?? ''), 80);
            if (!code || !name) {
              errors.push(`Row ${idx + 1}: missing code/sku or name.`);
              return;
            }
            const rawAmount = rec.sellingPrice ?? rec.price ?? rec.openingBalance ?? 0;
            const amount = rawAmount === '' || rawAmount === null ? 0 : Number(rawAmount);
            if (!Number.isFinite(amount) || amount < 0) {
              errors.push(`Row ${idx + 1}: invalid amount "${String(rawAmount)}".`);
              return;
            }
            records.push({
              code,
              name,
              kind: rec.pan || rec.partyType ? 'PARTY' : 'SKU',
              amount: roundNpr(amount),
            });
          });
          return {
            format: 'JSON',
            validCount: records.length,
            rejectedCount: errors.length,
            records,
            errors,
          };
        } catch (err) {
          return {
            format: 'JSON',
            validCount: 0,
            rejectedCount: 1,
            records: [],
            errors: [err instanceof Error ? err.message : 'Invalid JSON payload.'],
          };
        }
      }

      const matrix = parseCsv(trimmed);
      if (matrix.length < 2) {
        return { format: 'CSV', validCount: 0, rejectedCount: 0, records: [], errors: ['CSV requires a header row and at least one record.'] };
      }
      const headers = matrix[0].map((h) => h.trim().toLowerCase());
      const codeIdx = headers.findIndex((h) => h.includes('sku') || h.includes('code') || h.includes('pan'));
      const nameIdx = headers.findIndex((h) => h.includes('name'));
      const amtIdx = headers.findIndex((h) => h.includes('price') || h.includes('rate') || h.includes('balance'));
      if (codeIdx === -1 || nameIdx === -1) {
        return { format: 'CSV', validCount: 0, rejectedCount: matrix.length - 1, records: [], errors: ['CSV headers must include sku/code/pan and name.'] };
      }
      const records: ErpImportPreview['records'] = [];
      const errors: string[] = [];
      for (let i = 1; i < Math.min(matrix.length, 201); i += 1) {
        const row = matrix[i];
        const code = stripControlChars(row[codeIdx] ?? '', 32);
        const name = stripControlChars(row[nameIdx] ?? '', 80);
        if (!code || !name) {
          errors.push(`Row ${i + 1}: missing code or name.`);
          continue;
        }
        const rawCell = amtIdx >= 0 ? (row[amtIdx] ?? '').replace(/,/g, '').trim() : '';
        const amt = rawCell === '' ? 0 : Number(rawCell);
        if (!Number.isFinite(amt) || amt < 0) {
          errors.push(`Row ${i + 1}: invalid amount "${rawCell}".`);
          continue;
        }
        records.push({
          code,
          name,
          kind: headers[codeIdx].includes('pan') ? 'PARTY' : 'SKU',
          amount: roundNpr(amt),
        });
      }
      return {
        format: 'CSV',
        validCount: records.length,
        rejectedCount: errors.length,
        records,
        errors,
      };
    },
  },
];
