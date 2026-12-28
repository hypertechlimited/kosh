import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardCopy,
  FilePlus2,
  LogOut,
  Plus,
  Printer,
  QrCode,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { getTodayAdIso } from '../../core/bikramSambat';
import {
  formatVctsCopyPayload,
  type CreateChallanInput,
  type CreateGatePassInput,
  type LogVehicleEntryInput,
  validateVctsReadiness,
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
import {
  Button,
  type DataTableColumn,
  DataTable,
  DualDateField,
  EmptyState,
  Modal,
  SegmentedTabs,
  SelectField,
  StatusLabel,
  TextareaField,
  TextField,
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

  // Scanners
  const [vehicleScanOpen, setVehicleScanOpen] = useState(false);
  const [gpVerifyScanOpen, setGpVerifyScanOpen] = useState(false);

  // Modals
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [exitModalEntry, setExitModalEntry] = useState<VehicleEntry | null>(null);
  const [gpModalOpen, setGpModalOpen] = useState(false);
  const [printGatePass, setPrintGatePass] = useState<GatePass | null>(null);
  const [challanModalOpen, setChallanModalOpen] = useState(false);
  const [vctsEditChallan, setVctsEditChallan] = useState<DeliveryChallan | null>(null);

  const activeDateAd = state.company.activeDateAd || getTodayAdIso();
  const godowns = useMemo(() => getGodownList(state), [state]);
  const vehicleEntries = state.vehicleEntries ?? [];
  const gatePasses = state.gatePasses ?? [];
  const challans = state.challans ?? [];

  // Summary KPIs
  const vehiclesInsideCount = vehicleEntries.filter((v) => v.status === 'INSIDE').length;
  const openGatePassesCount = gatePasses.filter((g) => g.status === 'ISSUED' || g.status === 'EXITED').length;
  const unbilledChallansCount = challans.filter((c) => !c.linkedInvoiceId && c.status !== 'CANCELLED').length;
  const vctsReadyCount = challans.filter((c) =>
    c.vcts && (c.vcts.status === 'VCTS_READY' || c.vcts.status === 'IN_TRANSIT')
  ).length;

  // --- Vehicle Entry Form ---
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

  // Exit modal weights
  const [exitGrossKg, setExitGrossKg] = useState('');
  const [exitTareKg, setExitTareKg] = useState('');
  const [exitRemarks, setExitRemarks] = useState('');

  // --- Gate Pass Form ---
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

  // --- Challan Form ---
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

  // --- VCTS Edit Modal State ---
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
        dateAd: veDateAd,
        direction: veDirection,
        vehicleNo: vePlate,
        vehicleType: veType,
        partyName: vePartyName,
        purpose: vePurpose,
        driverName: veDriverName,
        driverPhone: veDriverPhone,
        driverLicenseNo: veDriverLicense,
        transporterName: veTransporter,
        transporterPan: veTransporterPan,
        grossWeightKg: veGrossKg ? Number(veGrossKg) : undefined,
        tareWeightKg: veTareKg ? Number(veTareKg) : undefined,
        packageCount: vePackages ? Number(vePackages) : undefined,
        linkedPoNo: veDirection === 'INWARD' && veRefNo ? veRefNo : undefined,
        linkedBillNo: veDirection === 'OUTWARD' && veRefNo ? veRefNo : undefined,
        remarks: veRemarks,
      });
      setInfoMsg(tx(language, `Logged ${entry.entryNo} (${entry.vehicleNo})`, `${entry.entryNo} दर्ता भयो`));
      setVehicleModalOpen(false);
      setVePlate('');
      setVePartyName('');
      setVeDriverName('');
      setVeDriverPhone('');
      setVeDriverLicense('');
      setVeGrossKg('');
      setVeTareKg('');
      setVePackages('');
      setVeRefNo('');
      setVeRemarks('');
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
        grossWeightKg: exitGrossKg ? Number(exitGrossKg) : undefined,
        tareWeightKg: exitTareKg ? Number(exitTareKg) : undefined,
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
      const selectedChallan = challans.find((c) => c.id === gpChallanId);
      const qty = Number(gpItemQty) || 1;
      const lines: Array<Omit<ChallanLine, 'id'>> = selectedChallan
        ? selectedChallan.lines.map((l) => ({
            itemId: l.itemId,
            itemCode: l.itemCode,
            hsCode: l.hsCode,
            description: l.description,
            unit: l.unit,
            quantity: l.quantity,
            batchNo: l.batchNo,
            estimatedValue: l.estimatedValue,
          }))
        : [
            {
              itemCode: 'GP-ITEM',
              description: gpItemDesc.trim() || 'Dispatched Goods',
              unit: gpItemUnit.trim() || 'Pcs',
              quantity: qty,
            },
          ];

      const gp = onIssueGatePass({
        dateAd: gpDateAd,
        purpose: gpPurpose,
        returnable: gpReturnable,
        linkedChallanId: gpChallanId || undefined,
        vehicleEntryId: gpVehicleEntryId || undefined,
        partyName: gpPartyName || selectedChallan?.partyName || '',
        destination: gpDestination || selectedChallan?.deliveryInfo.destinationAddress || '',
        vehicleNo: gpVehicleNo || selectedChallan?.deliveryInfo.vehicleNo,
        driverName: gpDriverName || selectedChallan?.deliveryInfo.driverName,
        driverPhone: gpDriverPhone || selectedChallan?.deliveryInfo.driverPhone,
        lines,
        securityRemark: gpRemark,
      });
      setInfoMsg(tx(language, `Issued Gate Pass ${gp.gatePassNo}`, `गेटपास ${gp.gatePassNo} जारी भयो`));
      setGpModalOpen(false);
      setGpPartyName('');
      setGpDestination('');
      setGpVehicleEntryId('');
      setGpChallanId('');
      setGpItemDesc('');
      setGpRemark('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not issue gate pass.');
    }
  };

  const handleAddChallanLine = () => {
    const sku = state.inventory.find((i) => i.id === dcItemId);
    const qty = Number(dcItemQty);
    if (!Number.isFinite(qty) || qty <= 0) return;
    const desc = sku?.name || dcItemDesc.trim();
    if (!desc) return;
    setDcDraftLines((prev) => [
      ...prev,
      {
        itemId: sku?.id,
        itemCode: sku?.sku || `ITEM-${prev.length + 1}`,
        hsCode: sku?.hsCode,
        description: desc,
        unit: sku?.unit || dcItemUnit.trim() || 'Pcs',
        quantity: qty,
        estimatedValue: Number(dcItemValue) || (sku ? sku.sellingPrice * qty : 0),
      },
    ]);
    setDcItemId('');
    setDcItemDesc('');
    setDcItemQty('1');
    setDcItemValue('0');
  };

  const handleSubmitChallan = (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    try {
      const party = state.parties.find((p) => p.id === dcPartyId);
      const finalLines =
        dcDraftLines.length > 0
          ? dcDraftLines
          : dcItemDesc.trim()
            ? [
                {
                  itemCode: 'DC-1',
                  description: dcItemDesc.trim(),
                  unit: dcItemUnit.trim() || 'Pcs',
                  quantity: Number(dcItemQty) || 1,
                  estimatedValue: Number(dcItemValue) || 0,
                },
              ]
            : [];
      const challan = onIssueChallan({
        dateAd: dcDateAd,
        purpose: dcPurpose,
        partyId: party?.id,
        partyName: dcPartyName || party?.name || '',
        partyPan: dcPartyPan || party?.panVatNo,
        partyAddress: dcPartyAddress || party?.address,
        fromGodownId: dcFromGodownId || undefined,
        vehicleEntryId: dcVehicleEntryId || undefined,
        deliveryInfo: {
          vehicleNo: dcVehicleNo || undefined,
          driverName: dcDriverName || undefined,
          driverPhone: dcDriverPhone || undefined,
          destinationAddress: dcPartyAddress || party?.address || undefined,
        },
        vcts: {
          driverLicenseNo: dcDriverLicense || undefined,
        },
        lines: finalLines,
      });
      setInfoMsg(tx(language, `Issued Challan ${challan.challanNo}`, `चलानी ${challan.challanNo} जारी भयो`));
      setChallanModalOpen(false);
      setDcDraftLines([]);
      setDcPartyName('');
      setDcPartyPan('');
      setDcPartyAddress('');
      setDcVehicleNo('');
      setDcDriverName('');
      setDcDriverPhone('');
      setDcDriverLicense('');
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
    setVctsDestinationsText(
      (v?.destinations?.length ? v.destinations : [ch.deliveryInfo.destinationAddress ?? ''])
        .filter(Boolean)
        .join('\n')
    );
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
      const destinations = vctsDestinationsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      onUpdateChallanVcts({
        challanId: vctsEditChallan.id,
        vehicleNo: vctsVehicleNo,
        driverName: vctsDriverName,
        driverPhone: vctsDriverPhone,
        transporterName: vctsTransporterName,
        vcts: {
          docType: vctsDocType,
          status: vctsStatus,
          trackingCode: vctsTrackingCode.trim() || undefined,
          originAddress: vctsOrigin.trim() || undefined,
          destinations,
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
    const text = formatVctsCopyPayload(state, ch);
    try {
      await navigator.clipboard.writeText(text);
      setInfoMsg(tx(language, `Copied VCTS summary for ${ch.challanNo}.`, `${ch.challanNo} को VCTS विवरण कपी भयो।`));
    } catch {
      setErrorMsg(tx(language, 'Clipboard unavailable on this device.', 'क्लिपबोर्ड उपलब्ध छैन।'));
    }
  };

  const handleGatePassScanVerify = (raw: string): boolean => {
    const code = raw.trim().toUpperCase();
    const match = gatePasses.find(
      (gp) => gp.gatePassNo.toUpperCase() === code || gp.id.toUpperCase() === code
    );
    if (!match) {
      setErrorMsg(tx(language, `No Gate Pass found matching "${raw}".`, `"${raw}" मिल्ने गेटपास भेटिएन।`));
      return false;
    }
    setPrintGatePass(match);
    setInfoMsg(tx(language, `Verified Gate Pass ${match.gatePassNo} (${match.status})`, `गेटपास ${match.gatePassNo} प्रमाणित भयो`));
    return true;
  };

  // --- DataTable Columns ---
  const vehicleColumns: DataTableColumn<VehicleEntry>[] = [
    {
      key: 'entryNo',
      header: tx(language, 'Entry / Date', 'दर्ता / मिति'),
      cell: (v) => (
        <div>
          <p className="font-mono font-semibold text-ink-primary">{v.entryNo}</p>
          <p className="font-mono text-xs text-ink-muted">{v.dateBs}</p>
        </div>
      ),
    },
    {
      key: 'vehicle',
      header: tx(language, 'Vehicle & Driver', 'सवारी र चालक'),
      cell: (v) => (
        <div>
          <p className="font-mono font-medium text-ink-primary">{v.vehicleNo}</p>
          <p className="text-xs text-ink-muted">
            {v.driverName || '-'} {v.driverPhone ? `· ${v.driverPhone}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'direction',
      header: tx(language, 'Flow', 'प्रकार'),
      cell: (v) => (
        <StatusLabel tone={v.direction === 'INWARD' ? 'positive' : 'neutral'} showIcon={false}>
          {v.direction === 'INWARD' ? tx(language, 'Inward', 'भित्री') : tx(language, 'Outward', 'बाहिरी')}
        </StatusLabel>
      ),
    },
    {
      key: 'party',
      header: tx(language, 'Party & Purpose', 'पार्टी र उद्देश्य'),
      cell: (v) => (
        <div>
          <p className="font-medium text-ink-primary">{v.partyName}</p>
          <p className="text-xs text-ink-muted">{v.purpose}</p>
        </div>
      ),
    },
    {
      key: 'weight',
      header: tx(language, 'Net Wt (kg)', 'नेट तौल'),
      align: 'right',
      cell: (v) => (
        <span className="font-mono tabular-nums text-ink-primary">
          {v.netWeightKg !== undefined ? v.netWeightKg.toFixed(1) : '-'}
        </span>
      ),
    },
    {
      key: 'status',
      header: tx(language, 'Status', 'स्थिति'),
      cell: (v) => (
        <StatusLabel
          tone={v.status === 'INSIDE' ? 'caution' : v.status === 'EXITED' ? 'positive' : 'neutral'}
          showIcon={false}
        >
          {v.status === 'INSIDE'
            ? tx(language, 'Inside', 'भित्र')
            : v.status === 'EXITED'
              ? tx(language, 'Exited', 'बाहिरियो')
              : tx(language, 'Cancelled', 'रद्द')}
        </StatusLabel>
      ),
    },
    {
      key: 'actions',
      header: tx(language, 'Action', 'कार्य'),
      align: 'right',
      cell: (v) =>
        v.status === 'INSIDE' && canLogVehicle ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              setExitModalEntry(v);
              setExitGrossKg(v.grossWeightKg !== undefined ? String(v.grossWeightKg) : '');
              setExitTareKg(v.tareWeightKg !== undefined ? String(v.tareWeightKg) : '');
              setExitRemarks('');
            }}
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Mark Exit', 'बाहिर पठाउनु')}
          </Button>
        ) : (
          <span className="text-xs text-ink-muted">{v.linkedChallanNo || v.linkedBillNo || '-'}</span>
        ),
    },
  ];

  const gatePassColumns: DataTableColumn<GatePass>[] = [
    {
      key: 'no',
      header: tx(language, 'Gate Pass', 'गेटपास'),
      cell: (g) => (
        <div>
          <p className="font-mono font-semibold text-ink-primary">{g.gatePassNo}</p>
          <p className="font-mono text-xs text-ink-muted">{g.dateBs}</p>
        </div>
      ),
    },
    {
      key: 'party',
      header: tx(language, 'Party / Destination', 'पार्टी / गन्तव्य'),
      cell: (g) => (
        <div>
          <p className="font-medium text-ink-primary">{g.partyName}</p>
          <p className="text-xs text-ink-muted">{g.destination}</p>
        </div>
      ),
    },
    {
      key: 'vehicle',
      header: tx(language, 'Vehicle', 'सवारी'),
      cell: (g) => (
        <span className="font-mono text-xs text-ink-secondary">{g.vehicleNo || '-'}</span>
      ),
    },
    {
      key: 'type',
      header: tx(language, 'Returnable', 'फिर्ता हुने'),
      cell: (g) => (
        <StatusLabel tone={g.returnable ? 'caution' : 'neutral'} showIcon={false}>
          {g.returnable ? tx(language, 'Returnable', 'फिर्ता हुने') : tx(language, 'One-way', 'एकतर्फी')}
        </StatusLabel>
      ),
    },
    {
      key: 'status',
      header: tx(language, 'Status', 'स्थिति'),
      cell: (g) => (
        <StatusLabel
          tone={g.status === 'RETURNED' ? 'positive' : g.status === 'EXITED' ? 'neutral' : 'caution'}
          showIcon={false}
        >
          {g.status}
        </StatusLabel>
      ),
    },
    {
      key: 'actions',
      header: tx(language, 'Actions', 'कार्य'),
      align: 'right',
      cell: (g) => (
        <div className="flex items-center justify-end gap-1.5">
          {canManageGatePass && g.status === 'ISSUED' && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onUpdateGatePassStatus({ gatePassId: g.id, status: 'EXITED' })}
            >
              {tx(language, 'Exit', 'बाहिर')}
            </Button>
          )}
          {canManageGatePass && g.returnable && g.status === 'EXITED' && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onUpdateGatePassStatus({ gatePassId: g.id, status: 'RETURNED' })}
            >
              {tx(language, 'Returned', 'फिर्ता')}
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" onClick={() => setPrintGatePass(g)}>
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
          </Button>
        </div>
      ),
    },
  ];

  const challanColumns: DataTableColumn<DeliveryChallan>[] = [
    {
      key: 'no',
      header: tx(language, 'Challan / Date', 'चलानी / मिति'),
      cell: (c) => (
        <div>
          <p className="font-mono font-semibold text-ink-primary">{c.challanNo}</p>
          <p className="font-mono text-xs text-ink-muted">{c.dateBs}</p>
        </div>
      ),
    },
    {
      key: 'party',
      header: tx(language, 'Receiver / Destination', 'प्राप्तकर्ता / गन्तव्य'),
      cell: (c) => (
        <div>
          <p className="font-medium text-ink-primary">{c.partyName}</p>
          <p className="text-xs text-ink-muted">{c.deliveryInfo.destinationAddress || c.partyAddress || '-'}</p>
        </div>
      ),
    },
    {
      key: 'bill',
      header: tx(language, 'Invoice Link', 'बीजक लिङ्क'),
      cell: (c) =>
        c.linkedBillNo ? (
          <span className="font-mono text-xs text-status-positive font-semibold">{c.linkedBillNo}</span>
        ) : (
          <span className="text-xs text-ink-muted">{tx(language, 'Unbilled', 'बिल बाँकी')}</span>
        ),
    },
    {
      key: 'value',
      header: tx(language, 'Est. Value', 'अनुमानित रकम'),
      align: 'right',
      cell: (c) => (
        <span className="font-mono tabular-nums text-ink-primary">
          {c.totalEstimatedValue.toFixed(2)}
        </span>
      ),
    },
    {
      key: 'status',
      header: tx(language, 'Status', 'स्थिति'),
      cell: (c) => (
        <StatusLabel
          tone={c.status === 'DELIVERED' ? 'positive' : c.status === 'IN_TRANSIT' ? 'neutral' : 'caution'}
          showIcon={false}
        >
          {c.status}
        </StatusLabel>
      ),
    },
    {
      key: 'actions',
      header: tx(language, 'Actions', 'कार्य'),
      align: 'right',
      cell: (c) => (
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {canManageChallan && c.status === 'DISPATCHED' && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onUpdateChallanStatus({ challanId: c.id, status: 'IN_TRANSIT' })}
            >
              {tx(language, 'Transit', 'मार्गमा')}
            </Button>
          )}
          {canManageChallan && c.status !== 'DELIVERED' && c.status !== 'CANCELLED' && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onUpdateChallanStatus({ challanId: c.id, status: 'DELIVERED' })}
            >
              {tx(language, 'Delivered', 'पुग्यो')}
            </Button>
          )}
          {canConvertChallan && !c.linkedInvoiceId && c.status !== 'CANCELLED' && (
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => {
                clearFeedback();
                try {
                  const inv = onConvertChallanToInvoice({ challanId: c.id, paymentMode: 'UDHARO_CREDIT' });
                  setInfoMsg(tx(language, `Created Tax Invoice ${inv.billNo} from ${c.challanNo}`, `${inv.billNo} जारी भयो`));
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : 'Conversion failed.');
                }
              }}
            >
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Bill', 'बिल')}
            </Button>
          )}
        </div>
      ),
    },
  ];

  const vctsColumns: DataTableColumn<DeliveryChallan>[] = [
    {
      key: 'doc',
      header: tx(language, 'Document', 'कागजात'),
      cell: (c) => (
        <div>
          <p className="font-mono font-semibold text-ink-primary">{c.linkedBillNo || c.challanNo}</p>
          <p className="text-xs text-ink-muted">{c.vcts?.docType ?? 'DELIVERY_CHALLAN'}</p>
        </div>
      ),
    },
    {
      key: 'route',
      header: tx(language, 'Route (Final Stop First)', 'रुट (अन्तिम गन्तव्य पहिले)'),
      cell: (c) => {
        const dests = c.vcts?.destinations ?? [];
        return (
          <div className="text-xs">
            <p className="font-medium text-ink-primary truncate max-w-56">
              {c.vcts?.originAddress || c.fromGodownName || '-'} → {dests[0] || c.deliveryInfo.destinationAddress || '-'}
            </p>
            {dests.length > 1 && (
              <p className="text-ink-muted">{dests.length} {tx(language, 'stops', 'स्टप')}</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'check',
      header: tx(language, 'DRI Readiness', 'DRI जाँच'),
      cell: (c) => {
        const check = validateVctsReadiness(c, state.company.panVatNo);
        return check.ready ? (
          <StatusLabel tone="positive" showIcon={false}>
            {tx(language, 'Ready', 'तयार')}
          </StatusLabel>
        ) : (
          <StatusLabel tone="caution" showIcon={false}>
            {tx(language, `${check.missing.length} missing`, `${check.missing.length} बाँकी`)}
          </StatusLabel>
        );
      },
    },
    {
      key: 'tracking',
      header: tx(language, 'VCTS Code / Status', 'VCTS कोड / स्थिति'),
      cell: (c) => (
        <div>
          <p className="font-mono text-xs text-ink-primary">{c.vcts?.trackingCode || '-'}</p>
          <p className="text-xs text-ink-muted">{c.vcts?.status ?? 'DRAFT'}</p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: tx(language, 'Actions', 'कार्य'),
      align: 'right',
      cell: (c) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button type="button" size="sm" variant="secondary" onClick={() => void handleCopyVcts(c)}>
            <ClipboardCopy className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Copy', 'कपी')}
          </Button>
          {canManageVcts && (
            <Button type="button" size="sm" variant="primary" onClick={() => openVctsEditor(c)}>
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Edit VCTS', 'VCTS')}
            </Button>
          )}
        </div>
      ),
    },
  ];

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

      {/* Vehicle Entry Modal */}
      <Modal
        open={vehicleModalOpen}
        onClose={() => setVehicleModalOpen(false)}
        labelledBy="ve-modal-title"
        title={tx(language, 'Log Vehicle Entry', 'सवारी प्रवेश दर्ता')}
      >
        <form onSubmit={handleSubmitVehicle} className="space-y-3 text-xs">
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
              <option value="Truck">Truck / Cargo</option>
              <option value="Pickup / Bolero">Pickup / Bolero</option>
              <option value="Van / Tata">Van / Mini Truck</option>
              <option value="Motorbike">Motorbike / Courier</option>
              <option value="Tanker">Tanker / Container</option>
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
            <Button type="button" variant="secondary" size="sm" onClick={() => setVehicleModalOpen(false)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" variant="primary" size="sm">
              {tx(language, 'Save Entry', 'दर्ता गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Vehicle Exit Modal */}
      <Modal
        open={Boolean(exitModalEntry)}
        onClose={() => setExitModalEntry(null)}
        labelledBy="ve-exit-title"
        title={tx(language, `Mark Vehicle Exit · ${exitModalEntry?.vehicleNo ?? ''}`, `सवारी बाहिरियो · ${exitModalEntry?.vehicleNo ?? ''}`)}
      >
        <form onSubmit={handleSubmitExit} className="space-y-3 text-xs">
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
            <Button type="button" variant="secondary" size="sm" onClick={() => setExitModalEntry(null)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" variant="primary" size="sm">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Confirm Exit', 'पुष्टि')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Issue Gate Pass Modal */}
      <Modal
        open={gpModalOpen}
        onClose={() => setGpModalOpen(false)}
        labelledBy="gp-modal-title"
        title={tx(language, 'Issue Gate Pass', 'गेटपास जारी गर्नुहोस्')}
      >
        <form onSubmit={handleSubmitGatePass} className="space-y-3 text-xs">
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
            <Button type="button" variant="secondary" size="sm" onClick={() => setGpModalOpen(false)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" variant="primary" size="sm">
              {tx(language, 'Issue Pass', 'जारी गर्नुहोस्')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Print Gate Pass Slip Modal */}
      <Modal
        open={Boolean(printGatePass)}
        onClose={() => setPrintGatePass(null)}
        labelledBy="gp-print-title"
        title={printGatePass ? `${printGatePass.gatePassNo} · Gate Pass` : 'Gate Pass'}
      >
        {printGatePass && (
          <div className="space-y-3 text-xs">
            <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-muted/40 space-y-1.5 font-mono">
              <p className="font-bold text-ink-primary">{state.company.legalName}</p>
              <p>PAN: {state.company.panVatNo}</p>
              <p>Pass: {printGatePass.gatePassNo} · {printGatePass.dateBs} BS</p>
              <p>Party: {printGatePass.partyName}</p>
              <p>Destination: {printGatePass.destination}</p>
              <p>Vehicle: {printGatePass.vehicleNo || '-'} · Driver: {printGatePass.driverName || '-'}</p>
              <p>Type: {printGatePass.returnable ? 'RETURNABLE' : 'ONE-WAY'} · Status: {printGatePass.status}</p>
              <div className="pt-2 border-t border-border-hairline space-y-1">
                {printGatePass.lines.map((l) => (
                  <p key={l.id}>
                    {l.description} — {l.quantity} {l.unit}
                  </p>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 no-print">
              <Button type="button" variant="secondary" size="sm" onClick={() => window.print()}>
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Print Slip', 'प्रिन्ट')}
              </Button>
              <Button type="button" variant="primary" size="sm" onClick={() => setPrintGatePass(null)}>
                {tx(language, 'Close', 'बन्द')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* New Challan Modal */}
      <Modal
        open={challanModalOpen}
        onClose={() => setChallanModalOpen(false)}
        labelledBy="dc-modal-title"
        title={tx(language, 'Create Delivery Challan', 'नयाँ चलानी जारी')}
      >
        <form onSubmit={handleSubmitChallan} className="space-y-3 text-xs">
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
                const found = state.parties.find((p) => p.id === id);
                if (found) {
                  setDcPartyName(found.name);
                  setDcPartyPan(found.panVatNo);
                  setDcPartyAddress(found.address);
                }
              }}
            >
              <option value="">{tx(language, 'Enter manually', 'नयाँ नाम लेख्नुहोस्')}</option>
              {state.parties.map((p) => (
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

          {/* Line entry */}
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
                    const sku = state.inventory.find((i) => i.id === id);
                    if (sku) {
                      setDcItemDesc(sku.name);
                      setDcItemUnit(sku.unit);
                      setDcItemValue(String(sku.sellingPrice * (Number(dcItemQty) || 1)));
                    }
                  }}
                >
                  <option value="">{tx(language, 'Custom item', 'नयाँ सामान')}</option>
                  {state.inventory.map((i) => (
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
                <Button type="button" size="sm" variant="secondary" className="w-full h-11" onClick={handleAddChallanLine}>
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
            <Button type="button" variant="secondary" size="sm" onClick={() => setChallanModalOpen(false)}>
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
            <Button type="submit" variant="primary" size="sm">
              {tx(language, 'Issue Challan', 'चलानी जारी')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* DRI VCTS Compliance Editor Modal */}
      <Modal
        open={Boolean(vctsEditChallan)}
        onClose={() => setVctsEditChallan(null)}
        labelledBy="vcts-modal-title"
        title={vctsEditChallan ? `DRI VCTS · ${vctsEditChallan.challanNo}` : 'DRI VCTS'}
      >
        {vctsEditChallan && (
          <form onSubmit={handleSaveVcts} className="space-y-3 text-xs">
            {(() => {
              const check = validateVctsReadiness(vctsEditChallan, state.company.panVatNo);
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
              <Button type="button" variant="secondary" size="sm" onClick={() => setVctsEditChallan(null)}>
                {tx(language, 'Cancel', 'रद्द')}
              </Button>
              <Button type="submit" variant="primary" size="sm">
                {tx(language, 'Save VCTS', 'सेभ गर्नुहोस्')}
              </Button>
            </div>
          </form>
        )}
      </Modal>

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
