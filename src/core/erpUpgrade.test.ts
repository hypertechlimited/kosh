import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bsToAd,
  getFiscalYearRuleNote,
  getNepalFiscalYearFromAdSafe,
  getNepalFiscalYearFromBs,
  inferTaxSlabSchemeForFy,
  isValidFiscalYearFormat,
  resolveEffectiveFiscalYear,
} from './bikramSambat';
import {
  convertChallanToInvoice,
  formatVctsCopyPayload,
  issueDeliveryChallan,
  issueGatePass,
  logVehicleEntry,
  markVehicleExit,
  updateChallanVcts,
  validateVctsReadiness,
} from './dispatchEngine';
import { computeTrialBalance } from './doubleEntry';
import { updateCompanyProfile } from './ird/auditAndSeq';
import { verifyAuditChain } from './irdEngine';
import { parseProductLabelText, parseVehiclePlateText } from './ocrEngine';
import {
  ALL_STAFF_ROLES,
  canAccessNav,
  canPerformAction,
  getEffectiveRoleHomeNav,
  NON_OWNER_ROLES,
  type RolePermissionMatrix,
} from './security';
import { createInitialKoshState } from '../test-fixtures/seedData';

test('Nepal BS to Fiscal Year detection handles Baisakh/Ashadh vs Shrawan boundary accurately', () => {
  assert.equal(getNepalFiscalYearFromBs('2085-01-23'), '2084/85');
  assert.equal(getNepalFiscalYearFromBs('2085-03-31'), '2084/85');
  assert.equal(getNepalFiscalYearFromBs('2085-04-01'), '2085/86');

  const adBaisakh23 = bsToAd('2085-01-23');
  const safeRes = getNepalFiscalYearFromAdSafe(adBaisakh23);
  assert.equal(safeRes.fiscalYear, '2084/85');
  assert.ok(safeRes.bs, 'Expected valid BS parts for Baisakh 23, 2085');
  assert.equal(safeRes.bs.formatted, '2085-01-23');

  const ruleNoteEn = getFiscalYearRuleNote(safeRes.bs, safeRes.fiscalYear, 'en');
  assert.match(ruleNoteEn, /2084\/85/);
  assert.match(ruleNoteEn, /Shrawan/i);

  assert.equal(isValidFiscalYearFormat('2084/85'), true);
  assert.equal(isValidFiscalYearFormat('2084/86'), false);
  assert.equal(isValidFiscalYearFormat('2084-85'), false);
  assert.equal(isValidFiscalYearFormat('84/85'), false);

  const autoResolved = resolveEffectiveFiscalYear({
    activeDateAd: adBaisakh23,
    fiscalYearMode: 'AUTO',
  });
  assert.equal(autoResolved.fiscalYear, '2084/85');
  assert.equal(autoResolved.mode, 'AUTO');

  const manualResolved = resolveEffectiveFiscalYear({
    activeDateAd: adBaisakh23,
    fiscalYearMode: 'MANUAL',
    manualFiscalYear: '2083/84',
  });
  assert.equal(manualResolved.fiscalYear, '2083/84');
  assert.equal(manualResolved.detectedFiscalYear, '2084/85');
  assert.equal(manualResolved.mode, 'MANUAL');
  assert.equal(inferTaxSlabSchemeForFy('2084/85'), 'FY_2083_84_UNIFIED');
  assert.equal(inferTaxSlabSchemeForFy('2082/83'), 'FY_2082_83_CLASSIC');
});

test('updateCompanyProfile respects AUTO and MANUAL fiscal year modes, initializes FY sequence buckets, and logs override audit', () => {
  let state = createInitialKoshState();
  const adBaisakh23 = bsToAd('2085-01-23');

  state = updateCompanyProfile(state, {
    activeDateAd: adBaisakh23,
    fiscalYearMode: 'AUTO',
  });
  assert.equal(state.company.fiscalYear, '2084/85');
  assert.equal(state.nextInvoiceSeqByFy['2084/85'], 1);
  assert.equal(state.nextVehicleEntrySeqByFy?.['2084/85'], 1);

  state = updateCompanyProfile(state, {
    fiscalYearMode: 'MANUAL',
    manualFiscalYear: '2083/84',
  });
  assert.equal(state.company.fiscalYearMode, 'MANUAL');
  assert.equal(state.company.manualFiscalYear, '2083/84');
  assert.equal(state.company.fiscalYear, '2083/84');
  assert.ok(
    state.auditLogs.some((log) => log.action === 'OVERRIDE_FISCAL_YEAR'),
    'Expected OVERRIDE_FISCAL_YEAR audit entry'
  );

  assert.throws(() => {
    updateCompanyProfile(state, {
      fiscalYearMode: 'MANUAL',
      manualFiscalYear: 'invalid',
    });
  }, /YYYY\/YY/);

  assert.equal(verifyAuditChain(state.auditLogs).valid, true);
});

test('8 staff roles strictly hide settings and default-hide advisor while supporting Owner roleMatrix overrides', () => {
  assert.equal(ALL_STAFF_ROLES.length, 8);
  assert.equal(NON_OWNER_ROLES.length, 7);

  assert.equal(canAccessNav('OWNER', 'settings'), true);
  assert.equal(canAccessNav('OWNER', 'advisor'), true);

  for (const role of NON_OWNER_ROLES) {
    assert.equal(canAccessNav(role, 'settings'), false, `${role} must not access settings`);
    assert.equal(canAccessNav(role, 'advisor'), false, `${role} must not access advisor by default`);
  }

  // Even if someone injects settings into roleMatrix, it must remain strictly Owner-only.
  const hostileMatrix: RolePermissionMatrix = {
    GATEKEEPER: {
      navSections: ['gates', 'settings', 'advisor'],
      actions: ['GATES_LOG', 'VCTS_MANAGE'],
    },
    ACCOUNTANT: {
      navSections: ['overview', 'reports', 'settings'],
      actions: ['CONVERT_CHALLAN'],
    },
  };

  assert.equal(canAccessNav('GATEKEEPER', 'settings', hostileMatrix), false);
  assert.equal(canAccessNav('ACCOUNTANT', 'settings', hostileMatrix), false);
  assert.equal(canAccessNav('GATEKEEPER', 'advisor', hostileMatrix), true);
  assert.equal(canPerformAction('GATEKEEPER', 'VCTS_MANAGE', hostileMatrix), true);
  assert.equal(canPerformAction('ACCOUNTANT', 'CONVERT_CHALLAN', hostileMatrix), true);

  assert.equal(getEffectiveRoleHomeNav('OWNER'), 'overview');
  assert.equal(getEffectiveRoleHomeNav('GATEKEEPER'), 'gates');
  assert.equal(getEffectiveRoleHomeNav('DISPATCH_MANAGER'), 'gates');
  assert.equal(getEffectiveRoleHomeNav('STOREKEEPER'), 'pos');
  assert.equal(getEffectiveRoleHomeNav('PURCHASE_OFFICER'), 'purchases');
  assert.equal(getEffectiveRoleHomeNav('CASHIER'), 'pos');
  assert.equal(getEffectiveRoleHomeNav('AUDITOR'), 'reports');
});

test('Offline OCR parsers extract structured product label and Nepal vehicle plate fields', () => {
  const productSample = `
    Wai Wai Quick Noodles 75g
    SKU: WW-75G-CK
    EAN: 8901234567890
    HS Code: 1902.30
    MRP Rs. 25.00
    Batch No: B24K9
    EXP: 12/2027
  `;
  const parsedProduct = parseProductLabelText(productSample);
  assert.equal(parsedProduct.name, 'Wai Wai Quick Noodles 75g');
  assert.equal(parsedProduct.sku, 'WW-75G-CK');
  assert.equal(parsedProduct.barcode, '8901234567890');
  assert.equal(parsedProduct.hsCode, '1902.30');
  assert.equal(parsedProduct.mrp, 25);
  assert.equal(parsedProduct.batchNo, 'B24K9');
  assert.equal(parsedProduct.expiryDate, '12/2027');

  const vehicleSample = `
    Bagmati 01-025 Cha 1234
    Driver Name: Ramesh Tamang
    Mobile: +977 9841234567
    License No: 01-06-00123456
  `;
  const parsedVehicle = parseVehiclePlateText(vehicleSample);
  assert.ok(parsedVehicle.vehicleNo?.includes('1234'));
  assert.equal(parsedVehicle.driverName, 'Ramesh Tamang');
  assert.equal(parsedVehicle.driverPhone, '9841234567');
  assert.equal(parsedVehicle.driverLicenseNo, '01-06-00123456');
});

test('Vehicle log, gatepass, challan, VCTS readiness, and invoice conversion maintain balanced books and valid audit chain', () => {
  let state = createInitialKoshState();
  const customer = state.parties.find((p) => p.role !== 'SUPPLIER')!;
  const dateAd = '2026-12-17';

  // Ensure customer has a valid 9-digit PAN for VCTS readiness check
  state = {
    ...state,
    company: { ...state.company, panVatNo: '601234567' },
    parties: state.parties.map((p) =>
      p.id === customer.id ? { ...p, panVatNo: '609876543', isVatRegistered: true } : p
    ),
  };

  const ve = logVehicleEntry(state, {
    dateAd,
    direction: 'OUTWARD',
    vehicleNo: 'BA 2 KHA 8899',
    vehicleType: 'Truck',
    driverName: 'Bikash Gurung',
    driverPhone: '9841112233',
    driverLicenseNo: '01-05-00998877',
    partyId: customer.id,
    partyName: customer.name,
    purpose: 'Sales Dispatch',
    grossWeightKg: 12450,
    tareWeightKg: 4200,
    packageCount: 15,
  });
  state = ve.state;
  assert.match(ve.entry.entryNo, /^VE-\d{4}\/\d{2}-0001$/);
  assert.equal(ve.entry.netWeightKg, 8250);
  assert.equal(ve.entry.status, 'INSIDE');

  const dc = issueDeliveryChallan(state, {
    dateAd,
    purpose: 'SALES_DISPATCH',
    partyId: customer.id,
    partyName: customer.name,
    partyPan: '609876543',
    fromGodownId: 'MAIN',
    vehicleEntryId: ve.entry.id,
    deliveryInfo: {
      vehicleNo: 'BA 2 KHA 8899',
      driverName: 'Bikash Gurung',
      driverPhone: '9841112233',
      transporterName: 'Himalayan Cargo',
    },
    lines: [
      {
        itemCode: 'SKU-T1',
        description: 'Thermal Paper Roll',
        unit: 'Pcs',
        quantity: 4,
        estimatedValue: 2000,
        hsCode: '4811.41',
      },
    ],
  });
  state = dc.state;
  assert.equal(dc.challan.vehicleEntryId, ve.entry.id);

  // Before VCTS details are completed, readiness should flag missing license/destinations/vehicleType
  const preCheck = validateVctsReadiness(dc.challan, state.company.panVatNo);
  assert.equal(preCheck.ready, false);
  assert.ok(preCheck.missing.length > 0);

  const vctsRes = updateChallanVcts(state, {
    challanId: dc.challan.id,
    vcts: {
      docType: 'DELIVERY_CHALLAN',
      originAddress: 'Balaju Industrial Area, Kathmandu',
      destinations: ['Pokhara Lakeside (Final)', 'Mugling Depot'],
      vehicleType: 'Truck',
      driverLicenseNo: '01-05-00998877',
      transporterName: 'Himalayan Cargo',
      transporterPan: '605554443',
      status: 'VCTS_READY',
      trackingCode: 'VCTS-2083-9901',
    },
  });
  state = vctsRes.state;
  const postCheck = validateVctsReadiness(vctsRes.challan, state.company.panVatNo);
  assert.equal(postCheck.ready, true, `Expected VCTS ready, missing: ${postCheck.missing.join(', ')}`);

  const copyPayload = formatVctsCopyPayload(state, vctsRes.challan);
  assert.match(copyPayload, /601234567/);
  assert.match(copyPayload, /Pokhara Lakeside/);
  assert.match(copyPayload, /BA 2 KHA 8899/);

  const gp = issueGatePass(state, {
    dateAd,
    purpose: 'SALES_DISPATCH',
    returnable: false,
    linkedChallanId: vctsRes.challan.id,
    vehicleEntryId: ve.entry.id,
    partyName: customer.name,
    destination: 'Pokhara Lakeside',
    vehicleNo: 'BA 2 KHA 8899',
    lines: [{ itemCode: 'SKU-T1', description: 'Thermal Paper Roll', unit: 'Pcs', quantity: 4 }],
  });
  state = gp.state;
  assert.equal(gp.gatePass.vehicleEntryId, ve.entry.id);

  const conv = convertChallanToInvoice(state, {
    challanId: vctsRes.challan.id,
    paymentMode: 'UDHARO_CREDIT',
  });
  state = conv.state;
  assert.ok(conv.invoice.billNo);
  assert.equal(conv.challan.linkedInvoiceId, conv.invoice.id);
  assert.equal(
    state.gatePasses?.find((g) => g.id === gp.gatePass.id)?.linkedInvoiceId,
    conv.invoice.id
  );
  assert.equal(
    state.vehicleEntries?.find((v) => v.id === ve.entry.id)?.linkedInvoiceId,
    conv.invoice.id
  );

  const exited = markVehicleExit(state, {
    vehicleEntryId: ve.entry.id,
    remarks: 'Dispatched with signed gatepass',
  });
  state = exited.state;
  assert.equal(exited.entry.status, 'EXITED');
  assert.ok(exited.entry.exitTimeIso);

  const tb = computeTrialBalance(state.accounts, state.journalEntries);
  const diff = Math.abs(tb.totalDebit - tb.totalCredit);
  assert.equal(tb.isBalanced, true, `Trial balance must remain balanced (diff: ${diff})`);
  assert.equal(verifyAuditChain(state.auditLogs).valid, true);
});
