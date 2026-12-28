import React from 'react';
import { validateVctsReadiness } from '../../core/dispatchEngine';
import { tx } from '../../core/i18n';
import type {
  DeliveryChallan,
  Language,
  VctsDocumentType,
  VctsStatus,
} from '../../core/types';
import { Button, Modal, SelectField, TextareaField, TextField } from '../ui';

export interface VctsEditModalProps {
  challan: DeliveryChallan | null;
  sellerPan: string;
  language: Language;
  vctsDocType: VctsDocumentType;
  setVctsDocType: (v: VctsDocumentType) => void;
  vctsStatus: VctsStatus;
  setVctsStatus: (v: VctsStatus) => void;
  vctsTrackingCode: string;
  setVctsTrackingCode: (v: string) => void;
  vctsOrigin: string;
  setVctsOrigin: (v: string) => void;
  vctsVehicleNo: string;
  setVctsVehicleNo: (v: string) => void;
  vctsVehicleType: string;
  setVctsVehicleType: (v: string) => void;
  vctsDriverName: string;
  setVctsDriverName: (v: string) => void;
  vctsDriverPhone: string;
  setVctsDriverPhone: (v: string) => void;
  vctsDriverLicense: string;
  setVctsDriverLicense: (v: string) => void;
  vctsTransporterName: string;
  setVctsTransporterName: (v: string) => void;
  vctsTransporterPan: string;
  setVctsTransporterPan: (v: string) => void;
  vctsCustomsRef: string;
  setVctsCustomsRef: (v: string) => void;
  vctsDestinationsText: string;
  setVctsDestinationsText: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const VctsEditModal: React.FC<VctsEditModalProps> = ({
  challan,
  sellerPan,
  language,
  vctsDocType,
  setVctsDocType,
  vctsStatus,
  setVctsStatus,
  vctsTrackingCode,
  setVctsTrackingCode,
  vctsOrigin,
  setVctsOrigin,
  vctsVehicleNo,
  setVctsVehicleNo,
  vctsVehicleType,
  setVctsVehicleType,
  vctsDriverName,
  setVctsDriverName,
  vctsDriverPhone,
  setVctsDriverPhone,
  vctsDriverLicense,
  setVctsDriverLicense,
  vctsTransporterName,
  setVctsTransporterName,
  vctsTransporterPan,
  setVctsTransporterPan,
  vctsCustomsRef,
  setVctsCustomsRef,
  vctsDestinationsText,
  setVctsDestinationsText,
  onClose,
  onSubmit,
}) => (
  <Modal
    open={Boolean(challan)}
    onClose={onClose}
    labelledBy="vcts-modal-title"
    title={challan ? `DRI VCTS · ${challan.challanNo}` : 'DRI VCTS'}
  >
    {challan && (
      <form onSubmit={onSubmit} className="space-y-3 text-xs">
        {(() => {
          const check = validateVctsReadiness(challan, sellerPan);
          return (
            <div
              className={`p-2.5 rounded-md border text-xs ${
                check.ready
                  ? 'bg-status-positive-soft border-status-positive-border text-status-positive'
                  : 'bg-status-caution-soft border-status-caution-border text-status-caution'
              }`}
            >
              {check.ready
                ? tx(language, 'All mandatory DRI VCTS fields complete.', 'सबै अनिवार्य VCTS विवरण पूरा छन्।')
                : tx(
                    language,
                    `Missing: ${check.missing.join(', ')}`,
                    `बाँकी विवरण: ${check.missing.join(', ')}`
                  )}
            </div>
          );
        })()}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <SelectField
            id="vcts-doc"
            label={tx(language, 'Document Type', 'कागजात प्रकार')}
            value={vctsDocType}
            onChange={(e) => setVctsDocType(e.target.value as VctsDocumentType)}
          >
            <option value="TAX_INVOICE">Tax Invoice</option>
            <option value="DELIVERY_CHALLAN">Delivery Challan</option>
            <option value="STOCK_TRANSFER">Stock Transfer</option>
            <option value="CUSTOMS_DECLARATION">Customs Declaration</option>
          </SelectField>
          <SelectField
            id="vcts-status"
            label={tx(language, 'VCTS Lifecycle Status', 'VCTS स्थिति')}
            value={vctsStatus}
            onChange={(e) => setVctsStatus(e.target.value as VctsStatus)}
          >
            <option value="DRAFT">DRAFT</option>
            <option value="VCTS_READY">VCTS_READY</option>
            <option value="IN_TRANSIT">IN_TRANSIT</option>
            <option value="DELIVERED">DELIVERED</option>
            <option value="CLOSED">CLOSED</option>
          </SelectField>
          <TextField
            id="vcts-code"
            label={tx(language, 'DRI VCTS Tracking Code', 'VCTS ट्र्याकिङ कोड')}
            value={vctsTrackingCode}
            onChange={(e) => setVctsTrackingCode(e.target.value)}
            className="font-mono"
          />
          <TextField
            id="vcts-origin"
            label={tx(language, 'Origin Godown / Address', 'उत्पत्ति ठेगाना')}
            value={vctsOrigin}
            onChange={(e) => setVctsOrigin(e.target.value)}
          />
          <TextField
            id="vcts-veh"
            label={tx(language, 'Vehicle Registration Plate', 'सवारी नम्बर प्लेट')}
            value={vctsVehicleNo}
            onChange={(e) => setVctsVehicleNo(e.target.value.toUpperCase())}
            className="font-mono"
          />
          <TextField
            id="vcts-vtype"
            label={tx(language, 'Vehicle Type', 'सवारी प्रकार')}
            value={vctsVehicleType}
            onChange={(e) => setVctsVehicleType(e.target.value)}
          />
          <TextField
            id="vcts-drv"
            label={tx(language, 'Driver Name', 'चालक नाम')}
            value={vctsDriverName}
            onChange={(e) => setVctsDriverName(e.target.value)}
          />
          <TextField
            id="vcts-dphone"
            label={tx(language, 'Driver Mobile', 'चालक फोन')}
            value={vctsDriverPhone}
            onChange={(e) => setVctsDriverPhone(e.target.value)}
            className="font-mono"
          />
          <TextField
            id="vcts-dlic"
            label={tx(language, 'Driver License No', 'लाइसेन्स नम्बर')}
            value={vctsDriverLicense}
            onChange={(e) => setVctsDriverLicense(e.target.value)}
            className="font-mono"
          />
          <TextField
            id="vcts-tname"
            label={tx(language, 'Transporter Enterprise', 'ढुवानी कम्पनी')}
            value={vctsTransporterName}
            onChange={(e) => setVctsTransporterName(e.target.value)}
          />
          <TextField
            id="vcts-tpan"
            label={tx(language, 'Transporter PAN', 'ढुवानी PAN')}
            value={vctsTransporterPan}
            onChange={(e) => setVctsTransporterPan(e.target.value)}
            className="font-mono"
          />
          <TextField
            id="vcts-customs"
            label={tx(language, 'Customs Ref (if import/export)', 'भन्सार नम्बर (ऐच्छिक)')}
            value={vctsCustomsRef}
            onChange={(e) => setVctsCustomsRef(e.target.value)}
            className="font-mono"
          />
        </div>
        <TextareaField
          id="vcts-dests"
          label={tx(
            language,
            'Destinations — one per line (DRI rule: list FINAL destination FIRST)',
            'गन्तव्यहरू — प्रति लाइन एक (DRI नियम: अन्तिम गन्तव्य पहिले)'
          )}
          value={vctsDestinationsText}
          onChange={(e) => setVctsDestinationsText(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            {tx(language, 'Cancel', 'रद्द')}
          </Button>
          <Button type="submit" variant="primary" size="sm">
            {tx(language, 'Save VCTS', 'सेभ गर्नुहोस्')}
          </Button>
        </div>
      </form>
    )}
  </Modal>
);
