import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUSINESS_MODE_PRESETS,
  checkCashierInvoiceGuardrails,
  DEFAULT_INVOICE_DESIGN,
  getBusinessModeProfile,
  getCustomFieldsForEntity,
  getInvoiceAccentTokens,
  interpolateShareTemplate,
  resolveInvoiceDesign,
  resolveItemPriceForParty,
  sanitizeCustomFieldDefinitions,
  sanitizeCustomFieldValues,
  shouldHideCostFromRole,
} from './customization';
import { issueTaxInvoice } from './ird/salesInvoicing';
import { canAccessNav, canPerformAction, getStaffRoleLabel, isReadOnlyRole } from './security';
import { createInitialKoshState } from '../test-fixtures/seedData';
import { buildInvoiceShareMessage, buildUdharoReminderMessage } from './shareTemplates';

test('AUDITOR role is strictly read-only across permissions and navigation', () => {
  assert.equal(isReadOnlyRole('AUDITOR'), true);
  assert.equal(isReadOnlyRole('OWNER'), false);
  assert.equal(isReadOnlyRole('ACCOUNTANT'), false);
  assert.equal(isReadOnlyRole('CASHIER'), false);

  assert.equal(canPerformAction('AUDITOR', 'REPORTS_VIEW'), true);
  assert.equal(canPerformAction('AUDITOR', 'EXPORT_BACKUP'), true);
  assert.equal(canPerformAction('AUDITOR', 'POS_BILLING'), false);
  assert.equal(canPerformAction('AUDITOR', 'EDIT_COMPANY'), false);
  assert.equal(canPerformAction('AUDITOR', 'RESTORE_BACKUP'), false);
  assert.equal(canPerformAction('AUDITOR', 'START_FRESH'), false);
  assert.equal(canPerformAction('AUDITOR', 'PURCHASES_TDS'), false);

  assert.equal(canAccessNav('AUDITOR', 'reports'), true);
  assert.equal(canAccessNav('AUDITOR', 'compliance'), true);
  assert.equal(canAccessNav('AUDITOR', 'pos'), false);
  assert.match(getStaffRoleLabel('AUDITOR', 'en'), /Auditor/i);
});

test('resolveItemPriceForParty resolves multi-tier pricing and alternate unit conversion', () => {
  const item = {
    sellingPrice: 120,
    tierPrices: {
      MRP: 135,
      RETAIL: 120,
      WHOLESALE: 105,
      DEALER: 98,
      VIP: 92,
    },
    unit: 'Pcs',
    altUnit: 'Box',
    conversionFactor: 12,
  };

  assert.equal(resolveItemPriceForParty(item, null), 120);
  assert.equal(resolveItemPriceForParty(item, { priceTier: 'RETAIL' }), 120);
  assert.equal(resolveItemPriceForParty(item, { priceTier: 'WHOLESALE' }), 105);
  assert.equal(resolveItemPriceForParty(item, { priceTier: 'DEALER' }, 'Box'), 1176);
  assert.equal(resolveItemPriceForParty(item, { priceTier: 'VIP' }, 'box'), 1104);
  assert.equal(resolveItemPriceForParty({ sellingPrice: 50, unit: 'Kg' }, { priceTier: 'DEALER' }), 50);
});

test('Cashier guardrails enforce discount cap, backdate block, and cost masking', () => {
  const guardrails = {
    maxCashierDiscountPercent: 5,
    hideCostAndMarginFromCashier: true,
    blockCashierBackdate: true,
  };

  // Discount above cap blocked for CASHIER, allowed for OWNER
  const overDisc = checkCashierInvoiceGuardrails({
    role: 'CASHIER',
    guardrails,
    activeDateAd: '2026-12-17',
    invoiceDateAd: '2026-12-17',
    grossAmount: 1000,
    discountAmount: 100,
  });
  assert.equal(overDisc.ok, false);

  const withinDisc = checkCashierInvoiceGuardrails({
    role: 'CASHIER',
    guardrails,
    activeDateAd: '2026-12-17',
    invoiceDateAd: '2026-12-17',
    grossAmount: 1000,
    discountAmount: 50,
  });
  assert.equal(withinDisc.ok, true);

  const backdated = checkCashierInvoiceGuardrails({
    role: 'CASHIER',
    guardrails,
    activeDateAd: '2026-12-17',
    invoiceDateAd: '2026-12-16',
    grossAmount: 1000,
    discountAmount: 0,
  });
  assert.equal(backdated.ok, false);

  const ownerAllowed = checkCashierInvoiceGuardrails({
    role: 'OWNER',
    guardrails,
    activeDateAd: '2026-12-17',
    invoiceDateAd: '2026-12-10',
    grossAmount: 1000,
    discountAmount: 500,
  });
  assert.equal(ownerAllowed.ok, true);

  assert.equal(shouldHideCostFromRole('CASHIER', guardrails), true);
  assert.equal(shouldHideCostFromRole('ACCOUNTANT', guardrails), false);
});

test('Custom field sanitizers, business modes, and invoice design presets behave deterministically', () => {
  const sanitizedDefs = sanitizeCustomFieldDefinitions([
    { id: '', entity: 'INVOICE', label: 'Vehicle No.', showOnPrint: true },
    { id: 'cf_vehicle_no_', entity: 'INVOICE', label: 'Duplicate', showOnPrint: true },
    { id: 'blank', entity: 'PARTY', label: '   ', showOnPrint: false },
    { id: 'route', entity: 'PARTY', label: 'Delivery Route', labelNe: 'रुट', showOnPrint: false },
  ]);
  assert.equal(sanitizedDefs.length, 2);
  assert.equal(sanitizedDefs[0].id, 'cf_vehicle_no_');
  assert.equal(getCustomFieldsForEntity({ customFields: sanitizedDefs }, 'INVOICE').length, 1);

  assert.deepEqual(sanitizeCustomFieldValues({ a: '  hello  ', b: '   ' }), { a: 'hello' });
  assert.equal(sanitizeCustomFieldValues({ a: '   ' }), undefined);

  assert.equal(getBusinessModeProfile('PHARMACY').features.emphasizeGenericSalt, true);
  assert.equal(getBusinessModeProfile(undefined).id, BUSINESS_MODE_PRESETS.ALL.id);

  const design = resolveInvoiceDesign({
    ...createInitialKoshState().company,
    invoiceDesign: { ...DEFAULT_INVOICE_DESIGN, ecoBwMode: true, accentTone: 'indigo' },
  });
  assert.equal(design.ecoBwMode, true);
  assert.equal(design.columns.showQr, true);
  assert.match(getInvoiceAccentTokens('indigo', true).headingText, /slate-900/);
});

test('Editable share templates interpolate variables cleanly in EN and NE', () => {
  const msg = interpolateShareTemplate('Bill {billNo} for {party}: {amount}\n{bank}', {
    billNo: 'INV-2083/84-0001',
    party: 'Sita Stores',
    amount: 'NPR 1,130.00',
    company: 'Kosh Mart',
    pan: '601234567',
    bankLine: '',
  });
  assert.equal(msg, 'Bill INV-2083/84-0001 for Sita Stores: NPR 1,130.00');

  const state = createInitialKoshState();
  state.company.shareTemplates = {
    invoiceEn: 'Custom Bill {billNo} | {party} | {amount}',
    udharoNe: 'बाँकी {party}: {amount}',
  };
  const inv = state.invoices[0];
  const party = state.parties[0];
  assert.match(buildInvoiceShareMessage(state, inv, 'en'), /Custom Bill/);
  assert.match(buildUdharoReminderMessage(state, party, 2500, 'ne'), /बाँकी/);
});

test('issueTaxInvoice preserves hsCode, salesman, area, projectTag, and customFields', () => {
  const state = createInitialKoshState();
  const party = state.parties.find((p) => p.role !== 'SUPPLIER')!;
  const sku = state.inventory[0];

  const issued = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: party.id,
    paymentMode: 'CASH',
    salesman: 'Bikash Thapa',
    area: 'Patan',
    projectTag: 'PROJ-ALPHA',
    customFields: { vehicle_no: 'Ba 2 Kha 1234' },
    lines: [
      {
        itemId: sku.id,
        itemCode: sku.sku,
        hsCode: '1006.30',
        description: sku.name,
        unit: sku.unit,
        quantity: 2,
        unitPrice: 500,
        discountAmount: 0,
      },
    ],
  });

  assert.equal(issued.invoice.salesman, 'Bikash Thapa');
  assert.equal(issued.invoice.area, 'Patan');
  assert.equal(issued.invoice.projectTag, 'PROJ-ALPHA');
  assert.deepEqual(issued.invoice.customFields, { vehicle_no: 'Ba 2 Kha 1234' });
  assert.equal(issued.invoice.lines[0].hsCode, '1006.30');
});
