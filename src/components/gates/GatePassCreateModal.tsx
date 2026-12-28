import React from 'react';
import { tx } from '../../core/i18n';
import type { ChallanPurpose, DeliveryChallan, Language, VehicleEntry } from '../../core/types';
import { Button, DualDateField, Modal, SelectField, TextField, TextareaField } from '../ui';

export interface GatePassCreateModalProps {
  open: boolean;
  language: Language;
  challans: DeliveryChallan[];
  vehicleEntries: VehicleEntry[];
  gpDateAd: string;
  setGpDateAd: (v: string) => void;
  gpPurpose: ChallanPurpose;
  setGpPurpose: (v: ChallanPurpose) => void;
  gpChallanId: string;
  setGpChallanId: (v: string) => void;
  gpVehicleEntryId: string;
  setGpVehicleEntryId: (v: string) => void;
  gpPartyName: string;
  setGpPartyName: (v: string) => void;
  gpDestination: string;
  setGpDestination: (v: string) => void;
  gpVehicleNo: string;
  setGpVehicleNo: (v: string) => void;
  setGpDriverName: (v: string) => void;
  setGpDriverPhone: (v: string) => void;
  gpReturnable: boolean;
  setGpReturnable: (v: boolean) => void;
  gpItemDesc: string;
  setGpItemDesc: (v: string) => void;
  gpItemQty: string;
  setGpItemQty: (v: string) => void;
  gpItemUnit: string;
  setGpItemUnit: (v: string) => void;
  gpRemark: string;
  setGpRemark: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const GatePassCreateModal: React.FC<GatePassCreateModalProps> = ({
  open,
  language,
  challans,
  vehicleEntries,
  gpDateAd,
  setGpDateAd,
  gpPurpose,
  setGpPurpose,
  gpChallanId,
  setGpChallanId,
  gpVehicleEntryId,
  setGpVehicleEntryId,
  gpPartyName,
  setGpPartyName,
  gpDestination,
  setGpDestination,
  gpVehicleNo,
  setGpVehicleNo,
  setGpDriverName,
  setGpDriverPhone,
  gpReturnable,
  setGpReturnable,
  gpItemDesc,
  setGpItemDesc,
  gpItemQty,
  setGpItemQty,
  gpItemUnit,
  setGpItemUnit,
  gpRemark,
  setGpRemark,
  onClose,
  onSubmit,
}) => (
  <Modal
    open={open}
    onClose={onClose}
    labelledBy="gp-modal-title"
    title={tx(language, 'Issue Gate Pass', 'गेटपास जारी गर्नुहोस्')}
  >
    <form onSubmit={onSubmit} className="space-y-3 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <DualDateField
          id="gp-date"
          label={tx(language, 'Date', 'मिति')}
          value={gpDateAd}
          onChange={setGpDateAd}
          language={language}
        />
        <SelectField
          id="gp-purpose"
          label={tx(language, 'Purpose', 'उद्देश्य')}
          value={gpPurpose}
          onChange={(e) => setGpPurpose(e.target.value as ChallanPurpose)}
        >
          <option value="SALES_DISPATCH">{tx(language, 'Sales Dispatch', 'बिक्री पठाउने')}</option>
          <option value="STOCK_TRANSFER">{tx(language, 'Stock Transfer', 'गोदाम सरुवा')}</option>
          <option value="RETURNABLE_SAMPLE">{tx(language, 'Returnable Sample', 'फिर्ता हुने नमुना')}</option>
          <option value="JOB_WORK">{tx(language, 'Job Work / Repair', 'मर्मत / काम')}</option>
        </SelectField>
        <SelectField
          id="gp-challan"
          label={tx(language, 'Link Delivery Challan (optional)', 'चलानी जोड्नुहोस् (ऐच्छिक)')}
          value={gpChallanId}
          onChange={(e) => {
            const id = e.target.value;
            setGpChallanId(id);
            const found = challans.find((c) => c.id === id);
            if (found) {
              setGpPartyName(found.partyName);
              setGpDestination(found.deliveryInfo.destinationAddress || found.partyAddress || '');
              setGpVehicleNo(found.deliveryInfo.vehicleNo || '');
              setGpDriverName(found.deliveryInfo.driverName || '');
              setGpDriverPhone(found.deliveryInfo.driverPhone || '');
            }
          }}
        >
          <option value="">{tx(language, 'Standalone pass', 'स्वतन्त्र पास')}</option>
          {challans.map((c) => (
            <option key={c.id} value={c.id}>
              {c.challanNo} — {c.partyName}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="gp-vehicle-ref"
          label={tx(language, 'Link Vehicle Entry (optional)', 'सवारी लग जोड्नुहोस्')}
          value={gpVehicleEntryId}
          onChange={(e) => {
            const id = e.target.value;
            setGpVehicleEntryId(id);
            const ve = vehicleEntries.find((v) => v.id === id);
            if (ve) {
              setGpVehicleNo(ve.vehicleNo);
              setGpDriverName(ve.driverName || '');
              setGpDriverPhone(ve.driverPhone || '');
            }
          }}
        >
          <option value="">{tx(language, 'None', 'कुनै होइन')}</option>
          {vehicleEntries.map((v) => (
            <option key={v.id} value={v.id}>
              {v.entryNo} — {v.vehicleNo}
            </option>
          ))}
        </SelectField>
        <TextField
          id="gp-party"
          label={tx(language, 'Party / Carrier *', 'पार्टी / वाहक *')}
          value={gpPartyName}
          onChange={(e) => setGpPartyName(e.target.value)}
        />
        <TextField
          id="gp-dest"
          label={tx(language, 'Destination *', 'गन्तव्य *')}
          value={gpDestination}
          onChange={(e) => setGpDestination(e.target.value)}
        />
        <TextField
          id="gp-vehicle"
          label={tx(language, 'Vehicle No', 'सवारी नम्बर')}
          value={gpVehicleNo}
          onChange={(e) => setGpVehicleNo(e.target.value.toUpperCase())}
          className="font-mono"
        />
        <SelectField
          id="gp-ret"
          label={tx(language, 'Pass Type', 'पास प्रकार')}
          value={gpReturnable ? 'YES' : 'NO'}
          onChange={(e) => setGpReturnable(e.target.value === 'YES')}
        >
          <option value="NO">{tx(language, 'Non-Returnable (One-Way)', 'फिर्ता नहुने')}</option>
          <option value="YES">{tx(language, 'Returnable', 'फिर्ता हुने')}</option>
        </SelectField>
      </div>
      {!gpChallanId && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <TextField
            id="gp-desc"
            label={tx(language, 'Item Description', 'सामान विवरण')}
            value={gpItemDesc}
            onChange={(e) => setGpItemDesc(e.target.value)}
          />
          <TextField
            id="gp-qty"
            label={tx(language, 'Quantity', 'परिमाण')}
            type="number"
            value={gpItemQty}
            onChange={(e) => setGpItemQty(e.target.value)}
            className="font-mono"
          />
          <TextField
            id="gp-unit"
            label={tx(language, 'Unit', 'एकाइ')}
            value={gpItemUnit}
            onChange={(e) => setGpItemUnit(e.target.value)}
          />
        </div>
      )}
      <TextareaField
        id="gp-remark"
        label={tx(language, 'Security Remark', 'सुरक्षा कैफियत')}
        value={gpRemark}
        onChange={(e) => setGpRemark(e.target.value)}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
          {tx(language, 'Cancel', 'रद्द')}
        </Button>
        <Button type="submit" variant="primary" size="sm">
          {tx(language, 'Issue Pass', 'जारी गर्नुहोस्')}
        </Button>
      </div>
    </form>
  </Modal>
);
