import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { tx } from '../../core/i18n';
import type { Language, VehicleDirection, VehicleEntry } from '../../core/types';
import { Button, DualDateField, Modal, SelectField, TextField, TextareaField } from '../ui';

export interface VehicleEntryModalProps {
  open: boolean;
  language: Language;
  veDateAd: string;
  setVeDateAd: (v: string) => void;
  veDirection: VehicleDirection;
  setVeDirection: (v: VehicleDirection) => void;
  vePlate: string;
  setVePlate: (v: string) => void;
  veType: string;
  setVeType: (v: string) => void;
  vePartyName: string;
  setVePartyName: (v: string) => void;
  vePurpose: string;
  setVePurpose: (v: string) => void;
  veDriverName: string;
  setVeDriverName: (v: string) => void;
  veDriverPhone: string;
  setVeDriverPhone: (v: string) => void;
  veDriverLicense: string;
  setVeDriverLicense: (v: string) => void;
  veTransporter: string;
  setVeTransporter: (v: string) => void;
  veTransporterPan: string;
  setVeTransporterPan: (v: string) => void;
  veRefNo: string;
  setVeRefNo: (v: string) => void;
  veGrossKg: string;
  setVeGrossKg: (v: string) => void;
  veTareKg: string;
  setVeTareKg: (v: string) => void;
  vePackages: string;
  setVePackages: (v: string) => void;
  veRemarks: string;
  setVeRemarks: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const VehicleEntryModal: React.FC<VehicleEntryModalProps> = ({
  open,
  language,
  veDateAd,
  setVeDateAd,
  veDirection,
  setVeDirection,
  vePlate,
  setVePlate,
  veType,
  setVeType,
  vePartyName,
  setVePartyName,
  vePurpose,
  setVePurpose,
  veDriverName,
  setVeDriverName,
  veDriverPhone,
  setVeDriverPhone,
  veDriverLicense,
  setVeDriverLicense,
  veTransporter,
  setVeTransporter,
  veTransporterPan,
  setVeTransporterPan,
  veRefNo,
  setVeRefNo,
  veGrossKg,
  setVeGrossKg,
  veTareKg,
  setVeTareKg,
  vePackages,
  setVePackages,
  veRemarks,
  setVeRemarks,
  onClose,
  onSubmit,
}) => (
  <Modal
    open={open}
    onClose={onClose}
    labelledBy="ve-modal-title"
    title={tx(language, 'Log Vehicle Entry', 'सवारी प्रवेश दर्ता')}
  >
    <form onSubmit={onSubmit} className="space-y-3 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <DualDateField
          id="ve-date"
          label={tx(language, 'Date (BS / AD)', 'मिति')}
          value={veDateAd}
          onChange={setVeDateAd}
          language={language}
        />
        <SelectField
          id="ve-dir"
          label={tx(language, 'Movement Direction', 'प्रवाह प्रकार')}
          value={veDirection}
          onChange={(e) => setVeDirection(e.target.value as VehicleDirection)}
        >
          <option value="INWARD">{tx(language, 'Inward (Supplier / Return)', 'भित्री (आयात / फिर्ता)')}</option>
          <option value="OUTWARD">{tx(language, 'Outward (Dispatch)', 'बाहिरी (चलानी)')}</option>
        </SelectField>
        <TextField
          id="ve-plate"
          label={tx(language, 'Vehicle Registration Plate *', 'सवारी नम्बर प्लेट *')}
          value={vePlate}
          onChange={(e) => setVePlate(e.target.value.toUpperCase())}
          placeholder="BA 01-024 CHA 1234"
          className="font-mono"
        />
        <SelectField
          id="ve-type"
          label={tx(language, 'Vehicle Type', 'सवारी प्रकार')}
          value={veType}
          onChange={(e) => setVeType(e.target.value)}
        >
          <option value="Truck">{tx(language, 'Truck / Cargo', 'ट्रक / कार्गो')}</option>
          <option value="Pickup / Bolero">{tx(language, 'Pickup / Bolero', 'पिकअप / बोलेरो')}</option>
          <option value="Van / Tata">{tx(language, 'Van / Mini Truck', 'भ्यान / मिनी ट्रक')}</option>
          <option value="Motorbike">{tx(language, 'Motorbike / Courier', 'मोटरसाइकल / कुरियर')}</option>
          <option value="Tanker">{tx(language, 'Tanker / Container', 'ट्यांकर / कन्टेनर')}</option>
        </SelectField>
        <TextField
          id="ve-party"
          label={tx(language, 'Party / Supplier / Customer *', 'पार्टी / साहु / ग्राहक *')}
          value={vePartyName}
          onChange={(e) => setVePartyName(e.target.value)}
        />
        <TextField
          id="ve-purpose"
          label={tx(language, 'Purpose *', 'उद्देश्य *')}
          value={vePurpose}
          onChange={(e) => setVePurpose(e.target.value)}
        />
        <TextField
          id="ve-driver"
          label={tx(language, 'Driver Name', 'चालकको नाम')}
          value={veDriverName}
          onChange={(e) => setVeDriverName(e.target.value)}
        />
        <TextField
          id="ve-phone"
          label={tx(language, 'Driver Phone', 'चालक फोन')}
          value={veDriverPhone}
          onChange={(e) => setVeDriverPhone(e.target.value)}
          className="font-mono"
        />
        <TextField
          id="ve-license"
          label={tx(language, 'Driver License No', 'लाइसेन्स नम्बर')}
          value={veDriverLicense}
          onChange={(e) => setVeDriverLicense(e.target.value)}
          className="font-mono"
        />
        <TextField
          id="ve-transporter"
          label={tx(language, 'Transporter Name', 'ढुवानी कम्पनी')}
          value={veTransporter}
          onChange={(e) => setVeTransporter(e.target.value)}
        />
        <TextField
          id="ve-trans-pan"
          label={tx(language, 'Transporter PAN (9-digit)', 'ढुवानी PAN')}
          value={veTransporterPan}
          onChange={(e) => setVeTransporterPan(e.target.value)}
          className="font-mono"
        />
        <TextField
          id="ve-ref"
          label={tx(language, 'PO / GRN / Bill Reference', 'PO / GRN / बिल नम्बर')}
          value={veRefNo}
          onChange={(e) => setVeRefNo(e.target.value)}
          className="font-mono"
        />
        <TextField
          id="ve-gross"
          label={tx(language, 'Gross Weight (kg)', 'कुल तौल (केजी)')}
          type="number"
          value={veGrossKg}
          onChange={(e) => setVeGrossKg(e.target.value)}
          className="font-mono tabular-nums"
        />
        <TextField
          id="ve-tare"
          label={tx(language, 'Tare Weight (kg)', 'खाली तौल (केजी)')}
          type="number"
          value={veTareKg}
          onChange={(e) => setVeTareKg(e.target.value)}
          className="font-mono tabular-nums"
        />
        <TextField
          id="ve-pkg"
          label={tx(language, 'Package Count', 'प्याकेज संख्या')}
          type="number"
          value={vePackages}
          onChange={(e) => setVePackages(e.target.value)}
          className="font-mono tabular-nums"
        />
      </div>
      <TextareaField
        id="ve-remarks"
        label={tx(language, 'Gate Remarks', 'कैफियत')}
        value={veRemarks}
        onChange={(e) => setVeRemarks(e.target.value)}
      />
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
          {tx(language, 'Cancel', 'रद्द')}
        </Button>
        <Button type="submit" variant="primary" size="sm">
          {tx(language, 'Save Entry', 'दर्ता गर्नुहोस्')}
        </Button>
      </div>
    </form>
  </Modal>
);

export interface VehicleExitModalProps {
  entry: VehicleEntry | null;
  language: Language;
  exitGrossKg: string;
  setExitGrossKg: (v: string) => void;
  exitTareKg: string;
  setExitTareKg: (v: string) => void;
  exitRemarks: string;
  setExitRemarks: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const VehicleExitModal: React.FC<VehicleExitModalProps> = ({
  entry,
  language,
  exitGrossKg,
  setExitGrossKg,
  exitTareKg,
  setExitTareKg,
  exitRemarks,
  setExitRemarks,
  onClose,
  onSubmit,
}) => (
  <Modal
    open={Boolean(entry)}
    onClose={onClose}
    labelledBy="ve-exit-title"
    title={tx(
      language,
      `Mark Vehicle Exit · ${entry?.vehicleNo ?? ''}`,
      `सवारी बाहिरियो · ${entry?.vehicleNo ?? ''}`
    )}
  >
    <form onSubmit={onSubmit} className="space-y-3 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <TextField
          id="exit-gross"
          label={tx(language, 'Gross Weight (kg)', 'कुल तौल (केजी)')}
          type="number"
          value={exitGrossKg}
          onChange={(e) => setExitGrossKg(e.target.value)}
          className="font-mono tabular-nums"
        />
        <TextField
          id="exit-tare"
          label={tx(language, 'Tare Weight (kg)', 'खाली तौल (केजी)')}
          type="number"
          value={exitTareKg}
          onChange={(e) => setExitTareKg(e.target.value)}
          className="font-mono tabular-nums"
        />
      </div>
      <TextareaField
        id="exit-remarks"
        label={tx(language, 'Security Exit Remark', 'गेट कैफियत')}
        value={exitRemarks}
        onChange={(e) => setExitRemarks(e.target.value)}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
          {tx(language, 'Cancel', 'रद्द')}
        </Button>
        <Button type="submit" variant="primary" size="sm">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Confirm Exit', 'पुष्टि')}
        </Button>
      </div>
    </form>
  </Modal>
);
