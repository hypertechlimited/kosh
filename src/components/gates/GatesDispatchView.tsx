import React, { useMemo, useState } from 'react';
import {
  Camera,
  FilePlus2,
  Plus,
  QrCode,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import {
  formatVctsCopyPayload,
  type CreateChallanInput,
  type CreateGatePassInput,
  type LogVehicleEntryInput,
} from '../../core/dispatchEngine';
import { tx } from '../../core/i18n';
import { getGodownList } from '../../core/ird/inventoryOps';
import type { OcrScanResult } from '../../core/ocrEngine';
import {
  canPerformAction,
  type RolePermissionMatrix,
  type StaffRole,
} from '../../core/security';
import type {
  ChallanLine,
  ChallanPurpose,
  DeliveryChallan,
  GatePass,
  KoshLedgerState,
  Language,
  TaxInvoice,
  VctsDocumentType,
  VctsMeta,
  VctsStatus,
  VehicleDirection,
  VehicleEntry,
} from '../../core/types';
import { ScanModal } from '../ScanModal';
import { ChallanCreateModal } from './ChallanCreateModal';
import { GatePassCreateModal } from './GatePassCreateModal';
import { GatePassPrintModal } from './GatePassPrintModal';
import { VctsEditModal } from './VctsEditModal';
import { VehicleEntryModal, VehicleExitModal } from './VehicleEntryModal';
import {
  buildChallanColumns,
  buildGatePassColumns,
  buildVctsColumns,
  buildVehicleColumns,
} from './gatesColumns';
import {
  buildChallanLineDraft,
  findGatePassByCode,
  getActiveDate,
  parseOptionalPositiveNumber,
  resolveGatePassLines,
  validateChallanQtyAndValue,
} from './gatesDispatchHelpers';
import {
  Button,
  DataTable,
  EmptyState,
  SegmentedTabs,
} from '../ui';

type GatesTab = 'vehicles' | 'gatepasses' | 'challans' | 'vcts';

export interface GatesDispatchViewProps {
  state: KoshLedgerState;
  language: Language;
  activeStaffRole?: StaffRole | null;
  roleMatrix?: RolePermissionMatrix;
  onLogVehicleEntry: (input: Omit<LogVehicleEntryInput, 'actor' | 'timestampIso'>) => VehicleEntry;
  onMarkVehicleExit: (input: {
    vehicleEntryId: string;
    grossWeightKg?: number;
    tareWeightKg?: number;
    remarks?: string;
  }) => void;
  onIssueGatePass: (input: Omit<CreateGatePassInput, 'actor' | 'timestampIso'>) => GatePass;
  onUpdateGatePassStatus: (input: {
    gatePassId: string;
    status: GatePass['status'];
    securityRemark?: string;
    receivedBackBy?: string;
  }) => void;
  onIssueChallan: (input: Omit<CreateChallanInput, 'actor' | 'timestampIso'>) => DeliveryChallan;
  onUpdateChallanStatus: (input: {
    challanId: string;
    status: DeliveryChallan['status'];
    receivedByName?: string;
    receivedNote?: string;
  }) => void;
  onUpdateChallanVcts: (input: {
    challanId: string;
    vcts: Partial<VctsMeta>;
    vehicleNo?: string;
    driverName?: string;
    driverPhone?: string;
    transporterName?: string;
  }) => void;
  onConvertChallanToInvoice: (input: {
    challanId: string;
    paymentMode?: TaxInvoice['paymentMode'];
  }) => TaxInvoice;
}

export const GatesDispatchView: React.FC<GatesDispatchViewProps> = ({
  state,
  language,
  activeStaffRole,
  roleMatrix,
  onLogVehicleEntry,
  onMarkVehicleExit,
  onIssueGatePass,
  onUpdateGatePassStatus,
  onIssueChallan,
  onUpdateChallanStatus,
  onUpdateChallanVcts,
  onConvertChallanToInvoice,
}) => {
  const canLogVehicle = canPerformAction(activeStaffRole, 'GATES_LOG', roleMatrix);
  const canManageGatePass = canPerformAction(activeStaffRole, 'GATEPASS_MANAGE', roleMatrix);
  const canManageChallan = canPerformAction(activeStaffRole, 'CHALLAN_MANAGE', roleMatrix);
  const canManageVcts = canPerformAction(activeStaffRole, 'VCTS_MANAGE', roleMatrix);
  const canConvertChallan = canPerformAction(activeStaffRole, 'CONVERT_CHALLAN', roleMatrix);

  const defaultTab: GatesTab = canLogVehicle
    ? 'vehicles'
    : canManageGatePass
      ? 'gatepasses'
      : canManageChallan
        ? 'challans'
        : 'vcts';

  const [tab, setTab] = useState<GatesTab>(defaultTab);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [vehicleScanOpen, setVehicleScanOpen] = useState(false);
  const [gpVerifyScanOpen, setGpVerifyScanOpen] = useState(false);
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [exitModalEntry, setExitModalEntry] = useState<VehicleEntry | null>(null);
  const [gpModalOpen, setGpModalOpen] = useState(false);
  const [printGatePass, setPrintGatePass] = useState<GatePass | null>(null);
  const [challanModalOpen, setChallanModalOpen] = useState(false);
  const [vctsEditChallan, setVctsEditChallan] = useState<DeliveryChallan | null>(null);

  const activeDateAd = getActiveDate(state);
  const godowns = useMemo(() => getGodownList(state), [state]);
  const vehicleEntries = state.vehicleEntries ?? [];
  const gatePasses = state.gatePasses ?? [];
  const challans = state.challans ?? [];
  const vehiclesInsideCount = vehicleEntries.filter((v) => v.status === 'INSIDE').length;
  const openGatePassesCount = gatePasses.filter((g) => g.status === 'ISSUED' || g.status === 'EXITED').length;
  const unbilledChallansCount = challans.filter((c) => !c.linkedInvoiceId && c.status !== 'CANCELLED').length;
  const vctsReadyCount = challans.filter((c) => c.vcts && (c.vcts.status === 'VCTS_READY' || c.vcts.status === 'IN_TRANSIT')).length;

  const [veDateAd, setVeDateAd] = useState(activeDateAd);
  const [veDirection, setVeDirection] = useState<VehicleDirection>('INWARD');
  const [vePlate, setVePlate] = useState('');
  const [veType, setVeType] = useState('Truck');
  const [vePartyName, setVePartyName] = useState('');
  const [vePurpose, setVePurpose] = useState('Raw material delivery');
  const [veDriverName, setVeDriverName] = useState('');
  const [veDriverPhone, setVeDriverPhone] = useState('');
  const [veDriverLicense, setVeDriverLicense] = useState('');
  const [veTransporter, setVeTransporter] = useState('');
  const [veTransporterPan, setVeTransporterPan] = useState('');
  const [veGrossKg, setVeGrossKg] = useState('');
  const [veTareKg, setVeTareKg] = useState('');
  const [vePackages, setVePackages] = useState('');
  const [veRefNo, setVeRefNo] = useState('');
  const [veRemarks, setVeRemarks] = useState('');

  const [exitGrossKg, setExitGrossKg] = useState('');
  const [exitTareKg, setExitTareKg] = useState('');
  const [exitRemarks, setExitRemarks] = useState('');

  const [gpDateAd, setGpDateAd] = useState(activeDateAd);
  const [gpPurpose, setGpPurpose] = useState<ChallanPurpose>('SALES_DISPATCH');
  const [gpReturnable, setGpReturnable] = useState(false);
  const [gpPartyName, setGpPartyName] = useState('');
  const [gpDestination, setGpDestination] = useState('');
  const [gpVehicleEntryId, setGpVehicleEntryId] = useState('');
  const [gpChallanId, setGpChallanId] = useState('');
  const [gpVehicleNo, setGpVehicleNo] = useState('');
  const [gpDriverName, setGpDriverName] = useState('');
  const [gpDriverPhone, setGpDriverPhone] = useState('');
  const [gpItemDesc, setGpItemDesc] = useState('');
  const [gpItemQty, setGpItemQty] = useState('1');
  const [gpItemUnit, setGpItemUnit] = useState('Pcs');
  const [gpRemark, setGpRemark] = useState('');

  const [dcDateAd, setDcDateAd] = useState(activeDateAd);
  const [dcPurpose, setDcPurpose] = useState<ChallanPurpose>('SALES_DISPATCH');
  const [dcPartyId, setDcPartyId] = useState('');
  const [dcPartyName, setDcPartyName] = useState('');
  const [dcPartyPan, setDcPartyPan] = useState('');
  const [dcPartyAddress, setDcPartyAddress] = useState('');
  const [dcFromGodownId, setDcFromGodownId] = useState(godowns[0]?.id ?? '');
  const [dcVehicleEntryId, setDcVehicleEntryId] = useState('');
  const [dcVehicleNo, setDcVehicleNo] = useState('');
  const [dcDriverName, setDcDriverName] = useState('');
  const [dcDriverPhone, setDcDriverPhone] = useState('');
  const [dcDriverLicense, setDcDriverLicense] = useState('');
  const [dcItemId, setDcItemId] = useState('');
  const [dcItemDesc, setDcItemDesc] = useState('');
  const [dcItemQty, setDcItemQty] = useState('1');
  const [dcItemUnit, setDcItemUnit] = useState('Pcs');
  const [dcItemValue, setDcItemValue] = useState('0');
  const [dcDraftLines, setDcDraftLines] = useState<Array<Omit<ChallanLine, 'id'>>>([]);

  const [vctsDocType, setVctsDocType] = useState<VctsDocumentType>('DELIVERY_CHALLAN');
  const [vctsStatus, setVctsStatus] = useState<VctsStatus>('DRAFT');
  const [vctsTrackingCode, setVctsTrackingCode] = useState('');
  const [vctsOrigin, setVctsOrigin] = useState('');
  const [vctsDestinationsText, setVctsDestinationsText] = useState('');
  const [vctsVehicleNo, setVctsVehicleNo] = useState('');
  const [vctsVehicleType, setVctsVehicleType] = useState('Truck');
  const [vctsDriverName, setVctsDriverName] = useState('');
  const [vctsDriverPhone, setVctsDriverPhone] = useState('');
  const [vctsDriverLicense, setVctsDriverLicense] = useState('');
  const [vctsTransporterName, setVctsTransporterName] = useState('');
  const [vctsTransporterPan, setVctsTransporterPan] = useState('');
  const [vctsCustomsRef, setVctsCustomsRef] = useState('');

  const clearFeedback = () => {
    setErrorMsg('');
    setInfoMsg('');
  };

  const handleVehicleOcr = (result: OcrScanResult) => {
    if (result.vehicle?.vehicleNo) setVePlate(result.vehicle.vehicleNo);
    if (result.vehicle?.driverName) setVeDriverName(result.vehicle.driverName);
    if (result.vehicle?.driverPhone) setVeDriverPhone(result.vehicle.driverPhone);
    if (result.vehicle?.driverLicenseNo) setVeDriverLicense(result.vehicle.driverLicenseNo);
    setVehicleModalOpen(true);
  };

  const handleSubmitVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    try {
      const entry = onLogVehicleEntry({
        dateAd: veDateAd, direction: veDirection, vehicleNo: vePlate, vehicleType: veType,
        partyName: vePartyName, purpose: vePurpose, driverName: veDriverName,
        driverPhone: veDriverPhone, driverLicenseNo: veDriverLicense, transporterName: veTransporter,
        transporterPan: veTransporterPan,
        grossWeightKg: parseOptionalPositiveNumber(veGrossKg, 'gross weight', 'कुल तौल', language),
        tareWeightKg: parseOptionalPositiveNumber(veTareKg, 'tare weight', 'खाली तौल', language),
        packageCount: parseOptionalPositiveNumber(vePackages, 'package count', 'प्याकेज संख्या', language),
        linkedPoNo: veDirection === 'INWARD' && veRefNo ? veRefNo : undefined,
        linkedBillNo: veDirection === 'OUTWARD' && veRefNo ? veRefNo : undefined,
        remarks: veRemarks,
      });
      setInfoMsg(tx(language, `Logged ${entry.entryNo} (${entry.vehicleNo})`, `${entry.entryNo} दर्ता भयो`));
      setVehicleModalOpen(false);
      setVePlate(''); setVePartyName(''); setVeDriverName(''); setVeDriverPhone('');
      setVeDriverLicense(''); setVeGrossKg(''); setVeTareKg(''); setVePackages('');
      setVeRefNo(''); setVeRemarks('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not log vehicle.');
    }
  };

  const handleSubmitExit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!exitModalEntry) return;
    clearFeedback();
    try {
      onMarkVehicleExit({
        vehicleEntryId: exitModalEntry.id,
        grossWeightKg: parseOptionalPositiveNumber(exitGrossKg, 'gross weight', 'कुल तौल', language),
        tareWeightKg: parseOptionalPositiveNumber(exitTareKg, 'tare weight', 'खाली तौल', language),
        remarks: exitRemarks,
      });
      setInfoMsg(tx(language, `Marked ${exitModalEntry.vehicleNo} exited.`, `${exitModalEntry.vehicleNo} बाहिरियो।`));
      setExitModalEntry(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not mark exit.');
    }
  };

  const handleSubmitGatePass = (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    try {
      const sel = challans.find((c) => c.id === gpChallanId);
      const res = resolveGatePassLines(language, sel, gpItemDesc, gpItemQty, gpItemUnit);
      if (!res.ok) { setErrorMsg(res.error); return; }
      const gp = onIssueGatePass({
        dateAd: gpDateAd, purpose: gpPurpose, returnable: gpReturnable,
        linkedChallanId: gpChallanId || undefined, vehicleEntryId: gpVehicleEntryId || undefined,
        partyName: gpPartyName || sel?.partyName || '',
        destination: gpDestination || sel?.deliveryInfo.destinationAddress || '',
        vehicleNo: gpVehicleNo || sel?.deliveryInfo.vehicleNo,
        driverName: gpDriverName || sel?.deliveryInfo.driverName,
        driverPhone: gpDriverPhone || sel?.deliveryInfo.driverPhone,
        lines: res.lines, securityRemark: gpRemark,
      });
      setInfoMsg(tx(language, `Issued Gate Pass ${gp.gatePassNo}`, `गेटपास ${gp.gatePassNo} जारी भयो`));
      setGpModalOpen(false);
      setGpPartyName(''); setGpDestination(''); setGpVehicleEntryId('');
      setGpChallanId(''); setGpItemDesc(''); setGpRemark('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not issue gate pass.');
    }
  };

  const handleAddChallanLine = () => {
    clearFeedback();
    const res = buildChallanLineDraft(
      language, state.inventory, dcItemId, dcItemDesc, dcItemQty, dcItemUnit, dcItemValue, dcDraftLines.length
    );
    if (!res.ok) { setErrorMsg(res.error); return; }
    if (!res.line) return;
    const line = res.line;
    setDcDraftLines((prev) => [...prev, line]);
    setDcItemId(''); setDcItemDesc(''); setDcItemQty('1'); setDcItemValue('0');
  };

  const handleSubmitChallan = (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    try {
      const party = state.parties.find((p) => p.id === dcPartyId);
      let lines = dcDraftLines;
      if (lines.length === 0 && dcItemDesc.trim()) {
        const v = validateChallanQtyAndValue(language, dcItemQty, dcItemValue);
        if (!v.ok) { setErrorMsg(v.error); return; }
        lines = [{ itemCode: 'DC-1', description: dcItemDesc.trim(), unit: dcItemUnit.trim() || 'Pcs', quantity: v.qty, estimatedValue: v.val }];
      }
      const challan = onIssueChallan({
        dateAd: dcDateAd, purpose: dcPurpose, partyId: party?.id,
        partyName: dcPartyName || party?.name || '',
        partyPan: dcPartyPan || party?.panVatNo,
        partyAddress: dcPartyAddress || party?.address,
        fromGodownId: dcFromGodownId || undefined,
        vehicleEntryId: dcVehicleEntryId || undefined,
        deliveryInfo: {
          vehicleNo: dcVehicleNo || undefined, driverName: dcDriverName || undefined,
          driverPhone: dcDriverPhone || undefined,
          destinationAddress: dcPartyAddress || party?.address || undefined,
        },
        vcts: { driverLicenseNo: dcDriverLicense || undefined },
        lines,
      });
      setInfoMsg(tx(language, `Issued Challan ${challan.challanNo}`, `चलानी ${challan.challanNo} जारी भयो`));
      setChallanModalOpen(false);
      setDcDraftLines([]); setDcPartyName(''); setDcPartyPan(''); setDcPartyAddress('');
      setDcVehicleNo(''); setDcDriverName(''); setDcDriverPhone(''); setDcDriverLicense('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not issue challan.');
    }
  };

  const openVctsEditor = (ch: DeliveryChallan) => {
    const v = ch.vcts;
    setVctsEditChallan(ch);
    setVctsDocType(v?.docType ?? (ch.purpose === 'STOCK_TRANSFER' ? 'STOCK_TRANSFER' : 'DELIVERY_CHALLAN'));
    setVctsStatus(v?.status ?? 'DRAFT');
    setVctsTrackingCode(v?.trackingCode ?? '');
    setVctsOrigin(v?.originAddress ?? ch.fromGodownName ?? state.company.address);
    setVctsDestinationsText((v?.destinations?.length ? v.destinations : [ch.deliveryInfo.destinationAddress ?? '']).filter(Boolean).join('\n'));
    setVctsVehicleNo(ch.deliveryInfo.vehicleNo ?? '');
    setVctsVehicleType(v?.vehicleType ?? 'Truck');
    setVctsDriverName(ch.deliveryInfo.driverName ?? '');
    setVctsDriverPhone(ch.deliveryInfo.driverPhone ?? '');
    setVctsDriverLicense(v?.driverLicenseNo ?? '');
    setVctsTransporterName(v?.transporterName ?? ch.deliveryInfo.transporterName ?? '');
    setVctsTransporterPan(v?.transporterPan ?? '');
    setVctsCustomsRef(v?.customsRefNo ?? '');
  };

  const handleSaveVcts = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vctsEditChallan) return;
    clearFeedback();
    try {
      const destinations = vctsDestinationsText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      onUpdateChallanVcts({
        challanId: vctsEditChallan.id, vehicleNo: vctsVehicleNo, driverName: vctsDriverName,
        driverPhone: vctsDriverPhone, transporterName: vctsTransporterName,
        vcts: {
          docType: vctsDocType, status: vctsStatus,
          trackingCode: vctsTrackingCode.trim() || undefined,
          originAddress: vctsOrigin.trim() || undefined, destinations,
          vehicleType: vctsVehicleType.trim() || undefined,
          driverLicenseNo: vctsDriverLicense.trim() || undefined,
          transporterName: vctsTransporterName.trim() || undefined,
          transporterPan: vctsTransporterPan.trim() || undefined,
          customsRefNo: vctsCustomsRef.trim() || undefined,
        },
      });
      setInfoMsg(tx(language, `Saved VCTS details for ${vctsEditChallan.challanNo}`, `${vctsEditChallan.challanNo} VCTS सेभ भयो`));
      setVctsEditChallan(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update VCTS.');
    }
  };

  const handleCopyVcts = async (ch: DeliveryChallan) => {
    try {
      await navigator.clipboard.writeText(formatVctsCopyPayload(state, ch));
      setInfoMsg(tx(language, `Copied VCTS summary for ${ch.challanNo}.`, `${ch.challanNo} को VCTS विवरण कपी भयो।`));
    } catch {
      setErrorMsg(tx(language, 'Clipboard unavailable on this device.', 'क्लिपबोर्ड उपलब्ध छैन।'));
    }
  };

  const handleGatePassScanVerify = (raw: string): boolean => {
    const match = findGatePassByCode(gatePasses, raw);
    if (!match) {
      setErrorMsg(tx(language, `No Gate Pass found matching "${raw}".`, `"${raw}" मिल्ने गेटपास भेटिएन।`));
      return false;
    }
    setPrintGatePass(match);
    setInfoMsg(tx(language, `Verified Gate Pass ${match.gatePassNo} (${match.status})`, `गेटपास ${match.gatePassNo} प्रमाणित भयो`));
    return true;
  };

  // --- DataTable Columns ---
  const vehicleColumns = buildVehicleColumns({
    language,
    canLogVehicle,
    onMarkExitClick: (v) => {
      setExitModalEntry(v);
      setExitGrossKg(v.grossWeightKg !== undefined ? String(v.grossWeightKg) : '');
      setExitTareKg(v.tareWeightKg !== undefined ? String(v.tareWeightKg) : '');
      setExitRemarks('');
    },
  });

  const gatePassColumns = buildGatePassColumns({
    language,
    canManageGatePass,
    onUpdateGatePassStatus,
    onPrintGatePass: setPrintGatePass,
  });

  const challanColumns = buildChallanColumns({
    language,
    canManageChallan,
    canConvertChallan,
    onUpdateChallanStatus,
    onConvertToInvoice: (c, paymentMode) => {
      clearFeedback();
      try {
        const inv = onConvertChallanToInvoice({ challanId: c.id, paymentMode });
        setInfoMsg(tx(language, `Created Tax Invoice ${inv.billNo} from ${c.challanNo}`, `${inv.billNo} जारी भयो`));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Conversion failed.');
      }
    },
  });

  const vctsColumns = buildVctsColumns({
    language,
    sellerPan: state.company.panVatNo,
    canManageVcts,
    onCopyVcts: (c) => void handleCopyVcts(c),
    onOpenVctsEditor: openVctsEditor,
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink-primary flex items-center gap-2">
            <Truck className="w-5 h-5 text-ink-muted" aria-hidden="true" />
            {tx(language, 'Gates, Challan & VCTS', 'गेट, चलानी र VCTS')}
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {tx(
              language,
              'Track inward/outward vehicles, gate passes, delivery challans, invoice handoff, and Nepal DRI VCTS compliance.',
              'भित्री/बाहिरी सवारी, गेटपास, चलानी, बिलिङ हस्तान्तरण र VCTS अनुपालन व्यवस्थापन।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'vehicles' && canLogVehicle && (
            <>
              <Button type="button" size="sm" variant="secondary" onClick={() => setVehicleScanOpen(true)}>
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Scan Plate OCR', 'प्लेट OCR')}
              </Button>
              <Button type="button" size="sm" variant="primary" onClick={() => setVehicleModalOpen(true)}>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Log Vehicle', 'सवारी दर्ता')}
              </Button>
            </>
          )}
          {tab === 'gatepasses' && (
            <>
              <Button type="button" size="sm" variant="secondary" onClick={() => setGpVerifyScanOpen(true)}>
                <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Verify Pass', 'पास जाँच')}
              </Button>
              {canManageGatePass && (
                <Button type="button" size="sm" variant="primary" onClick={() => setGpModalOpen(true)}>
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Issue Gate Pass', 'गेटपास जारी')}
                </Button>
              )}
            </>
          )}
          {tab === 'challans' && canManageChallan && (
            <Button type="button" size="sm" variant="primary" onClick={() => setChallanModalOpen(true)}>
              <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'New Challan', 'नयाँ चलानी')}
            </Button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-panel">
          <p className="text-xs text-ink-muted">{tx(language, 'Vehicles Inside', 'भित्र रहेका सवारी')}</p>
          <p className="text-xl font-bold font-mono tabular-nums text-ink-primary mt-0.5">{vehiclesInsideCount}</p>
        </div>
        <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-panel">
          <p className="text-xs text-ink-muted">{tx(language, 'Active Gate Passes', 'सक्रिय गेटपास')}</p>
          <p className="text-xl font-bold font-mono tabular-nums text-ink-primary mt-0.5">{openGatePassesCount}</p>
        </div>
        <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-panel">
          <p className="text-xs text-ink-muted">{tx(language, 'Unbilled Challans', 'बिल बाँकी चलानी')}</p>
          <p className="text-xl font-bold font-mono tabular-nums text-ink-primary mt-0.5">{unbilledChallansCount}</p>
        </div>
        <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-panel">
          <p className="text-xs text-ink-muted">{tx(language, 'VCTS Ready / Transit', 'VCTS तयार / मार्गमा')}</p>
          <p className="text-xl font-bold font-mono tabular-nums text-ink-primary mt-0.5">{vctsReadyCount}</p>
        </div>
      </div>

      {errorMsg && (
        <p role="alert" className="p-2.5 rounded-md border border-status-critical-border bg-status-critical-soft text-xs text-status-critical">
          {errorMsg}
        </p>
      )}
      {infoMsg && (
        <p role="status" className="p-2.5 rounded-md border border-status-positive-border bg-status-positive-soft text-xs text-status-positive">
          {infoMsg}
        </p>
      )}

      {/* Tabs */}
      <SegmentedTabs<GatesTab>
        ariaLabel={tx(language, 'Gates and dispatch views', 'गेट र डिस्प्याच खण्ड')}
        value={tab}
        onChange={setTab}
        items={[
          { id: 'vehicles', label: tx(language, `Vehicle Log (${vehicleEntries.length})`, `सवारी लग (${vehicleEntries.length})`) },
          { id: 'gatepasses', label: tx(language, `Gate Passes (${gatePasses.length})`, `गेटपास (${gatePasses.length})`) },
          { id: 'challans', label: tx(language, `Challans (${challans.length})`, `चलानी (${challans.length})`) },
          { id: 'vcts', label: tx(language, 'VCTS Queue', 'VCTS कतार') },
        ]}
      />

      {/* Tab Content */}
      <div className="bg-surface-panel border border-border-hairline rounded-lg overflow-hidden">
        {tab === 'vehicles' &&
          (vehicleEntries.length === 0 ? (
            <EmptyState
              icon={Truck}
              title={tx(language, 'No vehicle entries yet', 'कुनै सवारी दर्ता छैन')}
              description={tx(
                language,
                'Record inward supplier trucks or outward dispatch vehicles with weighbridge readings and plate OCR.',
                'भित्री वा बाहिरी सवारी तौल र नम्बर प्लेट OCR सहित दर्ता गर्नुहोस्।'
              )}
            />
          ) : (
            <DataTable
              rows={vehicleEntries}
              columns={vehicleColumns}
              rowKey={(v) => v.id}
              caption={tx(language, 'Vehicle entry and exit log', 'सवारी भित्र/बाहिर लग')}
            />
          ))}

        {tab === 'gatepasses' &&
          (gatePasses.length === 0 ? (
            <EmptyState
              icon={QrCode}
              title={tx(language, 'No gate passes issued', 'कुनै गेटपास जारी भएको छैन')}
              description={tx(
                language,
                'Issue returnable or one-way gate passes linked to challans and verify them at the gate.',
                'चलानीसँग जोडिएको गेटपास जारी गरी गेटमा जाँच गर्नुहोस्।'
              )}
            />
          ) : (
            <DataTable
              rows={gatePasses}
              columns={gatePassColumns}
              rowKey={(g) => g.id}
              caption={tx(language, 'Gate passes', 'गेटपास सूची')}
            />
          ))}

        {tab === 'challans' &&
          (challans.length === 0 ? (
            <EmptyState
              icon={FilePlus2}
              title={tx(language, 'No delivery challans yet', 'कुनै चलानी छैन')}
              description={tx(
                language,
                'Create dispatch challans from godowns and convert them directly into balanced Tax Invoices.',
                'गोदामबाट चलानी जारी गरी सीधै कर बीजकमा रूपान्तरण गर्नुहोस्।'
              )}
            />
          ) : (
            <DataTable
              rows={challans}
              columns={challanColumns}
              rowKey={(c) => c.id}
              caption={tx(language, 'Delivery challans', 'चलानी सूची')}
            />
          ))}

        {tab === 'vcts' &&
          (challans.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title={tx(language, 'No consignments for VCTS', 'VCTS को लागि चलानी छैन')}
              description={tx(
                language,
                'Create a Delivery Challan first to complete DRI VCTS fields and copy the submission summary.',
                'पहिले चलानी बनाउनुहोस् र VCTS विवरण पूरा गरी कपी गर्नुहोस्।'
              )}
            />
          ) : (
            <DataTable
              rows={challans}
              columns={vctsColumns}
              rowKey={(c) => c.id}
              caption={tx(language, 'DRI VCTS queue', 'VCTS अनुपालन कतार')}
            />
          ))}
      </div>

      <VehicleEntryModal
        open={vehicleModalOpen}
        language={language}
        veDateAd={veDateAd}
        setVeDateAd={setVeDateAd}
        veDirection={veDirection}
        setVeDirection={setVeDirection}
        vePlate={vePlate}
        setVePlate={setVePlate}
        veType={veType}
        setVeType={setVeType}
        vePartyName={vePartyName}
        setVePartyName={setVePartyName}
        vePurpose={vePurpose}
        setVePurpose={setVePurpose}
        veDriverName={veDriverName}
        setVeDriverName={setVeDriverName}
        veDriverPhone={veDriverPhone}
        setVeDriverPhone={setVeDriverPhone}
        veDriverLicense={veDriverLicense}
        setVeDriverLicense={setVeDriverLicense}
        veTransporter={veTransporter}
        setVeTransporter={setVeTransporter}
        veTransporterPan={veTransporterPan}
        setVeTransporterPan={setVeTransporterPan}
        veRefNo={veRefNo}
        setVeRefNo={setVeRefNo}
        veGrossKg={veGrossKg}
        setVeGrossKg={setVeGrossKg}
        veTareKg={veTareKg}
        setVeTareKg={setVeTareKg}
        vePackages={vePackages}
        setVePackages={setVePackages}
        veRemarks={veRemarks}
        setVeRemarks={setVeRemarks}
        onClose={() => setVehicleModalOpen(false)}
        onSubmit={handleSubmitVehicle}
      />

      <VehicleExitModal
        entry={exitModalEntry}
        language={language}
        exitGrossKg={exitGrossKg}
        setExitGrossKg={setExitGrossKg}
        exitTareKg={exitTareKg}
        setExitTareKg={setExitTareKg}
        exitRemarks={exitRemarks}
        setExitRemarks={setExitRemarks}
        onClose={() => setExitModalEntry(null)}
        onSubmit={handleSubmitExit}
      />

      <GatePassCreateModal
        open={gpModalOpen}
        language={language}
        challans={challans}
        vehicleEntries={vehicleEntries}
        gpDateAd={gpDateAd}
        setGpDateAd={setGpDateAd}
        gpPurpose={gpPurpose}
        setGpPurpose={setGpPurpose}
        gpChallanId={gpChallanId}
        setGpChallanId={setGpChallanId}
        gpVehicleEntryId={gpVehicleEntryId}
        setGpVehicleEntryId={setGpVehicleEntryId}
        gpPartyName={gpPartyName}
        setGpPartyName={setGpPartyName}
        gpDestination={gpDestination}
        setGpDestination={setGpDestination}
        gpVehicleNo={gpVehicleNo}
        setGpVehicleNo={setGpVehicleNo}
        setGpDriverName={setGpDriverName}
        setGpDriverPhone={setGpDriverPhone}
        gpReturnable={gpReturnable}
        setGpReturnable={setGpReturnable}
        gpItemDesc={gpItemDesc}
        setGpItemDesc={setGpItemDesc}
        gpItemQty={gpItemQty}
        setGpItemQty={setGpItemQty}
        gpItemUnit={gpItemUnit}
        setGpItemUnit={setGpItemUnit}
        gpRemark={gpRemark}
        setGpRemark={setGpRemark}
        onClose={() => setGpModalOpen(false)}
        onSubmit={handleSubmitGatePass}
      />

      <GatePassPrintModal
        gatePass={printGatePass}
        company={state.company}
        language={language}
        onClose={() => setPrintGatePass(null)}
      />

      <ChallanCreateModal
        open={challanModalOpen}
        language={language}
        parties={state.parties}
        inventory={state.inventory}
        godowns={godowns}
        vehicleEntries={vehicleEntries}
        dcDateAd={dcDateAd}
        setDcDateAd={setDcDateAd}
        dcPurpose={dcPurpose}
        setDcPurpose={setDcPurpose}
        dcPartyId={dcPartyId}
        setDcPartyId={setDcPartyId}
        dcPartyName={dcPartyName}
        setDcPartyName={setDcPartyName}
        dcPartyPan={dcPartyPan}
        setDcPartyPan={setDcPartyPan}
        dcPartyAddress={dcPartyAddress}
        setDcPartyAddress={setDcPartyAddress}
        dcFromGodownId={dcFromGodownId}
        setDcFromGodownId={setDcFromGodownId}
        dcVehicleEntryId={dcVehicleEntryId}
        setDcVehicleEntryId={setDcVehicleEntryId}
        dcVehicleNo={dcVehicleNo}
        setDcVehicleNo={setDcVehicleNo}
        dcDriverName={dcDriverName}
        setDcDriverName={setDcDriverName}
        setDcDriverPhone={setDcDriverPhone}
        setDcDriverLicense={setDcDriverLicense}
        dcItemId={dcItemId}
        setDcItemId={setDcItemId}
        dcItemDesc={dcItemDesc}
        setDcItemDesc={setDcItemDesc}
        setDcItemUnit={setDcItemUnit}
        dcItemQty={dcItemQty}
        setDcItemQty={setDcItemQty}
        setDcItemValue={setDcItemValue}
        dcDraftLines={dcDraftLines}
        setDcDraftLines={setDcDraftLines}
        onAddLine={handleAddChallanLine}
        onClose={() => setChallanModalOpen(false)}
        onSubmit={handleSubmitChallan}
      />

      {/* DRI VCTS Compliance Editor Modal */}
      <VctsEditModal
        challan={vctsEditChallan}
        sellerPan={state.company.panVatNo}
        language={language}
        vctsDocType={vctsDocType}
        setVctsDocType={setVctsDocType}
        vctsStatus={vctsStatus}
        setVctsStatus={setVctsStatus}
        vctsTrackingCode={vctsTrackingCode}
        setVctsTrackingCode={setVctsTrackingCode}
        vctsOrigin={vctsOrigin}
        setVctsOrigin={setVctsOrigin}
        vctsVehicleNo={vctsVehicleNo}
        setVctsVehicleNo={setVctsVehicleNo}
        vctsVehicleType={vctsVehicleType}
        setVctsVehicleType={setVctsVehicleType}
        vctsDriverName={vctsDriverName}
        setVctsDriverName={setVctsDriverName}
        vctsDriverPhone={vctsDriverPhone}
        setVctsDriverPhone={setVctsDriverPhone}
        vctsDriverLicense={vctsDriverLicense}
        setVctsDriverLicense={setVctsDriverLicense}
        vctsTransporterName={vctsTransporterName}
        setVctsTransporterName={setVctsTransporterName}
        vctsTransporterPan={vctsTransporterPan}
        setVctsTransporterPan={setVctsTransporterPan}
        vctsCustomsRef={vctsCustomsRef}
        setVctsCustomsRef={setVctsCustomsRef}
        vctsDestinationsText={vctsDestinationsText}
        setVctsDestinationsText={setVctsDestinationsText}
        onClose={() => setVctsEditChallan(null)}
        onSubmit={handleSaveVcts}
      />

      {/* Vehicle Plate OCR Scanner */}
      <ScanModal
        open={vehicleScanOpen}
        onClose={() => setVehicleScanOpen(false)}
        language={language}
        title={tx(language, 'Scan Vehicle Plate (Offline OCR)', 'सवारी प्लेट स्क्यान (अफलाइन OCR)')}
        hint={tx(
          language,
          'Take a clear photo of the number plate or weighbridge slip. Runs 100% locally in your browser.',
          'नम्बर प्लेट वा तौल पर्चीको सफा फोटो खिच्नुहोस्। सबै प्रक्रिया यही ब्राउजरमा हुन्छ।'
        )}
        enableOcr
        ocrMode="VEHICLE"
        initialTab="OCR"
        onDetected={(raw) => {
          setVePlate(raw.toUpperCase());
          setVehicleModalOpen(true);
        }}
        onOcrParsed={handleVehicleOcr}
      />

      {/* Gate Pass Verification Scanner */}
      <ScanModal
        open={gpVerifyScanOpen}
        onClose={() => setGpVerifyScanOpen(false)}
        language={language}
        title={tx(language, 'Verify Gate Pass', 'गेटपास प्रमाणित गर्नुहोस्')}
        hint={tx(
          language,
          'Scan or enter Gate Pass number (e.g. GP-2083/84-0001).',
          'गेटपास नम्बर स्क्यान वा टाइप गर्नुहोस्।'
        )}
        onDetected={handleGatePassScanVerify}
      />
    </div>
  );
};
