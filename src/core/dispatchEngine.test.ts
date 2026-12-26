import assert from 'node:assert/strict';
import test from 'node:test';
import {
  issueChallanFromInvoice,
  issueDeliveryChallan,
  issueGatePass,
  updateChallanStatus,
  updateGatePassStatus,
} from './dispatchEngine';
import { addGodown, issueTaxInvoice, verifyAuditChain } from './irdEngine';
import { createInitialKoshState } from '../test-fixtures/seedData';

test('Sequential DC/GP numbering, invoice back-linking, delivery lifecycle, and audit chain integrity', () => {
  let state = createInitialKoshState();

  const gdRes = addGodown(state, {
    name: 'Patan Depot',
    code: 'PTN-01',
    kind: 'BRANCH_DEPOT',
    location: 'Lagankhel, Lalitpur',
    managerName: 'Sita Shrestha',
    phone: '9841000011',
  });
  state = gdRes.state;
  assert.equal(gdRes.godown.code, 'PTN-01');
  assert.equal(gdRes.godown.kind, 'BRANCH_DEPOT');
  assert.equal(gdRes.godown.managerName, 'Sita Shrestha');

  const invRes = issueTaxInvoice(state, {
    dateAd: '2026-12-17',
    partyId: state.parties.find((p) => p.role !== 'SUPPLIER')!.id,
    paymentMode: 'CASH',
    isAbbreviatedTaxInvoice: true,
    dispatchGodownId: gdRes.godown.id,
    deliveryInfo: {
      vehicleNo: 'BA 2 CHA 4455',
      driverName: 'Ram Bahadur',
      packageCount: 3,
    },
    lines: [
      {
        itemCode: 'SKU-T1',
        description: 'Thermal Paper Roll',
        unit: 'Pcs',
        quantity: 2,
        unitPrice: 500,
        discountAmount: 0,
        isVatExempt: false,
      },
    ],
  });
  state = invRes.state;
  assert.equal(invRes.invoice.isAbbreviatedTaxInvoice, true);
  assert.equal(invRes.invoice.dispatchGodownId, gdRes.godown.id);
  assert.equal(invRes.invoice.deliveryInfo?.vehicleNo, 'BA 2 CHA 4455');

  const dc1 = issueChallanFromInvoice(state, invRes.invoice);
  state = dc1.state;
  assert.match(dc1.challan.challanNo, /^DC-\d{4}\/\d{2}-0001$/);
  assert.equal(dc1.challan.linkedBillNo, invRes.invoice.billNo);
  assert.equal(state.invoices.find((i) => i.id === invRes.invoice.id)?.challanNo, dc1.challan.challanNo);

  const dc2 = issueDeliveryChallan(state, {
    dateAd: '2026-12-17',
    purpose: 'STOCK_TRANSFER',
    partyName: 'Patan Depot',
    fromGodownId: 'MAIN',
    toGodownId: gdRes.godown.id,
    lines: [{ itemCode: 'SKU-T1', description: 'Thermal Paper Roll', unit: 'Pcs', quantity: 5 }],
  });
  state = dc2.state;
  assert.match(dc2.challan.challanNo, /^DC-\d{4}\/\d{2}-0002$/);

  const delivered = updateChallanStatus(state, {
    challanId: dc1.challan.id,
    status: 'DELIVERED',
    receivedByName: 'Hari Maya',
    receivedNote: 'Received in good condition',
  });
  state = delivered.state;
  assert.equal(delivered.challan.status, 'DELIVERED');
  assert.equal(delivered.challan.receivedByName, 'Hari Maya');
  assert.equal(
    state.invoices.find((i) => i.id === invRes.invoice.id)?.deliveryInfo?.status,
    'DELIVERED'
  );

  const gp = issueGatePass(state, {
    dateAd: '2026-12-17',
    purpose: 'SALES_DISPATCH',
    returnable: false,
    linkedChallanId: dc1.challan.id,
    partyName: invRes.invoice.customerName,
    destination: 'Kathmandu',
    vehicleNo: 'BA 2 CHA 4455',
    lines: [{ itemCode: 'SKU-T1', description: 'Thermal Paper Roll', unit: 'Pcs', quantity: 2 }],
  });
  state = gp.state;
  assert.match(gp.gatePass.gatePassNo, /^GP-\d{4}\/\d{2}-0001$/);
  assert.equal(gp.gatePass.linkedBillNo, invRes.invoice.billNo);
  assert.equal(state.challans?.find((c) => c.id === dc1.challan.id)?.gatePassNo, gp.gatePass.gatePassNo);
  assert.equal(state.invoices.find((i) => i.id === invRes.invoice.id)?.gatePassNo, gp.gatePass.gatePassNo);

  const exited = updateGatePassStatus(state, {
    gatePassId: gp.gatePass.id,
    status: 'EXITED',
    securityRemark: 'Checked at main gate',
  });
  state = exited.state;
  assert.equal(exited.gatePass.status, 'EXITED');

  assert.equal(verifyAuditChain(state.auditLogs).valid, true);
});
