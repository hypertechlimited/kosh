import React from 'react';
import { Plus } from 'lucide-react';
import { tx } from '../../core/i18n';
import { parseStrictAmount, roundNpr } from '../../core/money';
import type {
  ChallanLine,
  ChallanPurpose,
  GodownDefinition,
  InventoryItem,
  Language,
  Party,
  VehicleEntry,
} from '../../core/types';
import { Button, DualDateField, Modal, SelectField, TextField } from '../ui';

export interface ChallanCreateModalProps {
  open: boolean;
  language: Language;
  parties: Party[];
  inventory: InventoryItem[];
  godowns: GodownDefinition[];
  vehicleEntries: VehicleEntry[];
  dcDateAd: string;
  setDcDateAd: (v: string) => void;
  dcPurpose: ChallanPurpose;
  setDcPurpose: (v: ChallanPurpose) => void;
  dcPartyId: string;
  setDcPartyId: (v: string) => void;
  dcPartyName: string;
  setDcPartyName: (v: string) => void;
  dcPartyPan: string;
  setDcPartyPan: (v: string) => void;
  dcPartyAddress: string;
  setDcPartyAddress: (v: string) => void;
  dcFromGodownId: string;
  setDcFromGodownId: (v: string) => void;
  dcVehicleEntryId: string;
  setDcVehicleEntryId: (v: string) => void;
  dcVehicleNo: string;
  setDcVehicleNo: (v: string) => void;
  dcDriverName: string;
  setDcDriverName: (v: string) => void;
  setDcDriverPhone: (v: string) => void;
  setDcDriverLicense: (v: string) => void;
  dcItemId: string;
  setDcItemId: (v: string) => void;
  dcItemDesc: string;
  setDcItemDesc: (v: string) => void;
  setDcItemUnit: (v: string) => void;
  dcItemQty: string;
  setDcItemQty: (v: string) => void;
  setDcItemValue: (v: string) => void;
  dcDraftLines: Array<Omit<ChallanLine, 'id'>>;
  setDcDraftLines: React.Dispatch<React.SetStateAction<Array<Omit<ChallanLine, 'id'>>>>;
  onAddLine: () => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const ChallanCreateModal: React.FC<ChallanCreateModalProps> = ({
  open,
  language,
  parties,
  inventory,
  godowns,
  vehicleEntries,
  dcDateAd,
  setDcDateAd,
  dcPurpose,
  setDcPurpose,
  dcPartyId,
  setDcPartyId,
  dcPartyName,
  setDcPartyName,
  dcPartyPan,
  setDcPartyPan,
  dcPartyAddress,
  setDcPartyAddress,
  dcFromGodownId,
  setDcFromGodownId,
  dcVehicleEntryId,
  setDcVehicleEntryId,
  dcVehicleNo,
  setDcVehicleNo,
  dcDriverName,
  setDcDriverName,
  setDcDriverPhone,
  setDcDriverLicense,
  dcItemId,
  setDcItemId,
  dcItemDesc,
  setDcItemDesc,
  setDcItemUnit,
  dcItemQty,
  setDcItemQty,
  setDcItemValue,
  dcDraftLines,
  setDcDraftLines,
  onAddLine,
  onClose,
  onSubmit,
}) => (
  <Modal
    open={open}
    onClose={onClose}
    labelledBy="dc-modal-title"
    title={tx(language, 'Create Delivery Challan', 'नयाँ चलानी जारी')}
  >
    <form onSubmit={onSubmit} className="space-y-3 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <DualDateField
          id="dc-date"
          label={tx(language, 'Date', 'मिति')}
          value={dcDateAd}
          onChange={setDcDateAd}
          language={language}
        />
        <SelectField
          id="dc-purpose"
          label={tx(language, 'Purpose', 'उद्देश्य')}
          value={dcPurpose}
          onChange={(e) => setDcPurpose(e.target.value as ChallanPurpose)}
        >
          <option value="SALES_DISPATCH">{tx(language, 'Sales Dispatch', 'बिक्री पठाउने')}</option>
          <option value="STOCK_TRANSFER">{tx(language, 'Stock Transfer', 'गोदाम सरुवा')}</option>
          <option value="RETURNABLE_SAMPLE">{tx(language, 'Returnable Sample', 'नमुना')}</option>
          <option value="JOB_WORK">{tx(language, 'Job Work', 'जब वर्क')}</option>
        </SelectField>
        <SelectField
          id="dc-party-pick"
          label={tx(language, 'Select Party (optional)', 'पार्टी छान्नुहोस्')}
          value={dcPartyId}
          onChange={(e) => {
            const id = e.target.value;
            setDcPartyId(id);
            const found = parties.find((p) => p.id === id);
            if (found) {
              setDcPartyName(found.name);
              setDcPartyPan(found.panVatNo);
              setDcPartyAddress(found.address);
            }
          }}
        >
          <option value="">{tx(language, 'Enter manually', 'नयाँ नाम लेख्नुहोस्')}</option>
          {parties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
        <TextField
          id="dc-party-name"
          label={tx(language, 'Receiver Name *', 'प्राप्तकर्ता नाम *')}
          value={dcPartyName}
          onChange={(e) => setDcPartyName(e.target.value)}
        />
        <TextField
          id="dc-party-pan"
          label={tx(language, 'Buyer PAN (9-digit)', 'क्रेता PAN')}
          value={dcPartyPan}
          onChange={(e) => setDcPartyPan(e.target.value)}
          className="font-mono"
        />
        <TextField
          id="dc-party-addr"
          label={tx(language, 'Destination Address', 'गन्तव्य ठेगाना')}
          value={dcPartyAddress}
          onChange={(e) => setDcPartyAddress(e.target.value)}
        />
        <SelectField
          id="dc-godown"
          label={tx(language, 'Origin Godown', 'स्रोत गोदाम')}
          value={dcFromGodownId}
          onChange={(e) => setDcFromGodownId(e.target.value)}
        >
          {godowns.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="dc-ve-link"
          label={tx(language, 'Link Vehicle Entry', 'सवारी लग जोड्नुहोस्')}
          value={dcVehicleEntryId}
          onChange={(e) => {
            const id = e.target.value;
            setDcVehicleEntryId(id);
            const ve = vehicleEntries.find((v) => v.id === id);
            if (ve) {
              setDcVehicleNo(ve.vehicleNo);
              setDcDriverName(ve.driverName || '');
              setDcDriverPhone(ve.driverPhone || '');
              setDcDriverLicense(ve.driverLicenseNo || '');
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
          id="dc-veh"
          label={tx(language, 'Vehicle Plate', 'सवारी नम्बर')}
          value={dcVehicleNo}
          onChange={(e) => setDcVehicleNo(e.target.value.toUpperCase())}
          className="font-mono"
        />
        <TextField
          id="dc-drv"
          label={tx(language, 'Driver Name', 'चालक नाम')}
          value={dcDriverName}
          onChange={(e) => setDcDriverName(e.target.value)}
        />
      </div>

      <div className="p-3 rounded-lg border border-border-hairline bg-surface-muted/40 space-y-2">
        <p className="font-semibold text-ink-primary">{tx(language, 'Goods Lines', 'सामान विवरण')}</p>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
          <div className="sm:col-span-4">
            <SelectField
              id="dc-sku"
              label={tx(language, 'Inventory SKU', 'सामान छान्नुहोस्')}
              value={dcItemId}
              onChange={(e) => {
                const id = e.target.value;
                setDcItemId(id);
                const sku = inventory.find((i) => i.id === id);
                if (sku) {
                  setDcItemDesc(sku.name);
                  setDcItemUnit(sku.unit);
                  const parsedQty = parseStrictAmount(dcItemQty, { allowZero: false, maxDecimals: 3 });
                  const qty = parsedQty.ok ? parsedQty.value : 1;
                  setDcItemValue(String(roundNpr(sku.sellingPrice * qty)));
                }
              }}
            >
              <option value="">{tx(language, 'Custom item', 'नयाँ सामान')}</option>
              {inventory.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.sku} — {i.name}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="sm:col-span-3">
            <TextField
              id="dc-line-desc"
              label={tx(language, 'Description', 'विवरण')}
              value={dcItemDesc}
              onChange={(e) => setDcItemDesc(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <TextField
              id="dc-line-qty"
              label={tx(language, 'Qty', 'परिमाण')}
              type="number"
              value={dcItemQty}
              onChange={(e) => setDcItemQty(e.target.value)}
              className="font-mono"
            />
          </div>
          <div className="sm:col-span-3">
            <Button type="button" size="sm" variant="secondary" className="w-full h-11" onClick={onAddLine}>
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Add Line', 'थप्नुहोस्')}
            </Button>
          </div>
        </div>
        {dcDraftLines.length > 0 && (
          <div className="divide-y divide-border-hairline pt-1">
            {dcDraftLines.map((l, idx) => (
              <div key={`${l.itemCode}-${idx}`} className="py-1.5 flex items-center justify-between gap-2">
                <span className="truncate text-ink-primary">
                  {l.description} ({l.quantity} {l.unit})
                </span>
                <button
                  type="button"
                  onClick={() => setDcDraftLines((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-xs text-ink-muted hover:text-status-critical"
                >
                  {tx(language, 'Remove', 'हटाउनु')}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
          {tx(language, 'Cancel', 'रद्द')}
        </Button>
        <Button type="submit" variant="primary" size="sm">
          {tx(language, 'Issue Challan', 'चलानी जारी')}
        </Button>
      </div>
    </form>
  </Modal>
);
