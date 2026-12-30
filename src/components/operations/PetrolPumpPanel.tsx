import React, { useMemo, useState } from 'react';
import { Fuel, Gauge, Plus } from 'lucide-react';
import { formatNpr } from '../../core/bikramSambat';
import { roundNpr } from '../../core/money';
import { tx } from '../../core/i18n';
import type {
  ConstructionProject,
  FleetFuelLogEntry,
  FuelProductType,
  FuelPumpShiftRecord,
  Language,
} from '../../core/types';
import {
  summarizePetrolAndFuel,
  type RecordFleetFuelInput,
  type RecordFuelShiftInput,
} from '../../core/verticals/petrolPumpEngine';
import {
  Button,
  DataTable,
  SegmentedTabs,
  SelectField,
  StatusLabel,
  TextField,
  type DataTableColumn,
} from '../ui';

interface PetrolPumpPanelProps {
  shifts: readonly FuelPumpShiftRecord[];
  fleetLogs: readonly FleetFuelLogEntry[];
  projects: readonly ConstructionProject[];
  language: Language;
  defaultOperator: string;
  readOnly: boolean;
  onRecordShift: (input: RecordFuelShiftInput) => void;
  onRecordFleetLog: (input: RecordFleetFuelInput) => void;
}

const FUEL_TYPES: FuelProductType[] = ['PETROL', 'DIESEL', 'LPG', 'LUBRICANT', 'EV_KWH'];

export const PetrolPumpPanel: React.FC<PetrolPumpPanelProps> = ({
  shifts,
  fleetLogs,
  projects,
  language,
  defaultOperator,
  readOnly,
  onRecordShift,
  onRecordFleetLog,
}) => {
  const [subView, setSubView] = useState<'shifts' | 'fleet'>('shifts');
  const [error, setError] = useState<string | null>(null);

  // Shift form state
  const [shiftLabel, setShiftLabel] = useState<'MORNING' | 'EVENING' | 'NIGHT'>('MORNING');
  const [nozzleCode, setNozzleCode] = useState('NZ-01');
  const [fuelType, setFuelType] = useState<FuelProductType>('PETROL');
  const [operatorName, setOperatorName] = useState(defaultOperator);
  const [openingMeter, setOpeningMeter] = useState('1000');
  const [closingMeter, setClosingMeter] = useState('1250');
  const [testingLiters, setTestingLiters] = useState('0');
  const [ratePerLiter, setRatePerLiter] = useState('170');
  const [creditFleetAmount, setCreditFleetAmount] = useState('0');
  const [digitalQrAmount, setDigitalQrAmount] = useState('0');
  const [cashCollected, setCashCollected] = useState('42500');
  const [tankDipLiters, setTankDipLiters] = useState('');
  const [bookStockLiters, setBookStockLiters] = useState('');
  const [shiftNote, setShiftNote] = useState('');

  // Fleet log state
  const [vehicleNo, setVehicleNo] = useState('');
  const [driverName, setDriverName] = useState('');
  const [fleetFuelType, setFleetFuelType] = useState<FuelProductType>('DIESEL');
  const [fleetLiters, setFleetLiters] = useState('40');
  const [fleetRate, setFleetRate] = useState('155');
  const [odoStart, setOdoStart] = useState('');
  const [odoEnd, setOdoEnd] = useState('');
  const [linkedProjectId, setLinkedProjectId] = useState('');
  const [purpose, setPurpose] = useState('');

  const summary = useMemo(() => summarizePetrolAndFuel(shifts, fleetLogs), [shifts, fleetLogs]);

  const liveSold = Math.max(
    0,
    (Number(closingMeter) || 0) - (Number(openingMeter) || 0) - (Number(testingLiters) || 0)
  );
  const liveGross = roundNpr(liveSold * (Number(ratePerLiter) || 0));
  const liveCollected =
    (Number(cashCollected) || 0) + (Number(digitalQrAmount) || 0) + (Number(creditFleetAmount) || 0);
  const liveVariance = roundNpr(liveCollected - liveGross);

  const handleShiftSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      onRecordShift({
        shiftLabel,
        nozzleCode,
        fuelType,
        operatorName,
        openingMeter: Number(openingMeter),
        closingMeter: Number(closingMeter),
        testingLiters: Number(testingLiters) || 0,
        ratePerLiter: Number(ratePerLiter),
        creditFleetAmount: Number(creditFleetAmount) || 0,
        digitalQrAmount: Number(digitalQrAmount) || 0,
        cashCollected: Number(cashCollected) || 0,
        ...(tankDipLiters.trim() !== '' && bookStockLiters.trim() !== ''
          ? { tankDipLiters: Number(tankDipLiters), bookStockLiters: Number(bookStockLiters) }
          : {}),
        ...(shiftNote.trim() ? { note: shiftNote.trim() } : {}),
      });
      setOpeningMeter(closingMeter);
      setTestingLiters('0');
      setCashCollected('0');
      setDigitalQrAmount('0');
      setCreditFleetAmount('0');
      setShiftNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record fuel shift.');
    }
  };

  const handleFleetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      onRecordFleetLog({
        vehicleNo,
        driverName,
        fuelType: fleetFuelType,
        liters: Number(fleetLiters),
        ratePerLiter: Number(fleetRate),
        ...(odoStart.trim() !== '' && odoEnd.trim() !== ''
          ? { odometerStartKm: Number(odoStart), odometerEndKm: Number(odoEnd) }
          : {}),
        ...(linkedProjectId ? { linkedProjectId } : {}),
        purpose: purpose || 'Fleet trip',
      });
      setVehicleNo('');
      setDriverName('');
      setOdoStart('');
      setOdoEnd('');
      setPurpose('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log fleet fuel.');
    }
  };

  const shiftColumns: DataTableColumn<FuelPumpShiftRecord>[] = [
    {
      key: 'shift',
      header: tx(language, 'Shift', 'सिफ्ट'),
      primary: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-mono font-semibold text-ink-primary">{row.shiftNo} · {row.nozzleCode}</div>
          <div className="text-xs text-ink-muted">{row.dateBs} · {row.shiftLabel} · {row.operatorName}</div>
        </div>
      ),
    },
    { key: 'fuel', header: tx(language, 'Fuel', 'इन्धन'), cell: (row) => row.fuelType },
    {
      key: 'liters',
      header: tx(language, 'Sold L', 'बिक्री लि.'),
      align: 'right',
      numeric: true,
      cell: (row) => row.soldLiters.toFixed(2),
    },
    {
      key: 'gross',
      header: tx(language, 'Gross NPR', 'कुल रकम'),
      align: 'right',
      numeric: true,
      cell: (row) => formatNpr(row.grossAmount),
    },
    {
      key: 'variance',
      header: tx(language, 'Variance', 'फरक'),
      align: 'right',
      numeric: true,
      cell: (row) => (
        <StatusLabel
          tone={Math.abs(row.varianceAmount) <= 1 ? 'positive' : 'caution'}
          showIcon={false}
        >
          {formatNpr(row.varianceAmount)}
        </StatusLabel>
      ),
    },
    {
      key: 'dip',
      header: tx(language, 'Tank Dip', 'ट्याङ्क डिप'),
      align: 'right',
      hideOnMobile: true,
      cell: (row) => {
        if (row.shrinkageLiters === undefined || !row.bookStockLiters) {
          return <span className="text-ink-muted">—</span>;
        }
        const pct = Math.abs(row.shrinkageLiters) / row.bookStockLiters;
        return (
          <StatusLabel tone={pct > 0.005 ? 'critical' : 'positive'} showIcon={false}>
            {row.shrinkageLiters > 0 ? `+${row.shrinkageLiters.toFixed(1)}` : row.shrinkageLiters.toFixed(1)} L
          </StatusLabel>
        );
      },
    },
  ];

  const fleetColumns: DataTableColumn<FleetFuelLogEntry>[] = [
    {
      key: 'vehicle',
      header: tx(language, 'Vehicle', 'सवारी'),
      primary: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="font-mono font-semibold text-ink-primary">{row.logNo} · {row.vehicleNo}</div>
          <div className="text-xs text-ink-muted">{row.dateBs} · {row.driverName} · {row.purpose}</div>
        </div>
      ),
    },
    { key: 'fuel', header: tx(language, 'Fuel', 'इन्धन'), cell: (row) => row.fuelType },
    {
      key: 'liters',
      header: tx(language, 'Qty (L)', 'परिमाण'),
      align: 'right',
      numeric: true,
      cell: (row) => row.liters.toFixed(2),
    },
    {
      key: 'cost',
      header: tx(language, 'Cost NPR', 'खर्च'),
      align: 'right',
      numeric: true,
      cell: (row) => formatNpr(row.totalCost),
    },
    {
      key: 'eff',
      header: tx(language, 'Mileage', 'माइलेज'),
      align: 'right',
      numeric: true,
      cell: (row) =>
        row.efficiencyKmPerL !== undefined ? (
          <StatusLabel tone={row.efficiencyKmPerL < 3.5 ? 'caution' : 'positive'} showIcon={false}>
            {row.efficiencyKmPerL.toFixed(2)} km/L
          </StatusLabel>
        ) : (
          <span className="text-ink-muted">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-3.5 sm:p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Nozzle Volume Sold', 'कुल नोजल बिक्री')}</p>
          <p className="mt-1 text-lg sm:text-xl font-semibold font-mono tabular-nums text-ink-primary">
            {summary.totalLitersSold.toLocaleString('en-US', { maximumFractionDigits: 1 })} L
          </p>
          <p className="mt-0.5 text-xs text-ink-muted">
            {summary.shiftCount} {tx(language, summary.shiftCount === 1 ? 'shift' : 'shifts', 'सिफ्ट')}
          </p>
        </div>
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Nozzle Gross Sales', 'कुल इन्धन बिक्री')}</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-ink-primary">
            {formatNpr(summary.totalGrossSales)}
          </p>
          <p className="mt-0.5 text-xs text-ink-muted">
            {tx(language, 'Shrinkage alerts:', 'डिप सतर्कता:')} {summary.shrinkageAlerts}
          </p>
        </div>
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Fleet Fuel Used', 'सवारी इन्धन खपत')}</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-ink-primary">
            {summary.totalFleetLiters.toLocaleString('en-US', { maximumFractionDigits: 1 })} L
          </p>
          <p className="mt-0.5 text-xs text-ink-muted">{formatNpr(summary.totalFleetCost)}</p>
        </div>
        <div className="rounded-lg border border-border-hairline bg-surface-panel p-4">
          <p className="text-xs text-ink-muted">{tx(language, 'Average Fleet Mileage', 'औसत सवारी माइलेज')}</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-ink-primary">
            {summary.avgFleetKmPerL > 0 ? `${summary.avgFleetKmPerL.toFixed(2)} km/L` : '—'}
          </p>
          <p className="mt-0.5 text-xs text-ink-muted">
            {tx(language, 'Cash variance:', 'नगद फरक:')} {formatNpr(summary.totalCashVariance)}
          </p>
        </div>
      </div>

      <SegmentedTabs
        variant="segmented"
        value={subView}
        onChange={setSubView}
        ariaLabel={tx(language, 'Petrol and fleet views', 'पेट्रोल र सवारी दृश्य')}
        items={[
          { id: 'shifts', label: tx(language, 'Nozzle Shifts & Dip', 'नोजल सिफ्ट र डिप') },
          { id: 'fleet', label: tx(language, 'Fleet Fuel Consumption', 'सवारी इन्धन खपत') },
        ]}
      />

      {error ? (
        <div role="alert" className="rounded-md border border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800 px-3 py-2 text-xs text-status-critical">
          {error}
        </div>
      ) : null}

      {subView === 'shifts' ? (
        <div className="space-y-4">
          {!readOnly ? (
            <form onSubmit={handleShiftSubmit} className="rounded-lg border border-border-hairline bg-surface-panel p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink-primary flex items-center gap-2">
                  <Fuel className="w-4 h-4 text-ink-muted" aria-hidden="true" />
                  {tx(language, 'Record Nozzle Shift & Tank Dip', 'नोजल सिफ्ट र ट्याङ्क डिप दर्ता')}
                </h3>
                <div className="text-xs font-mono tabular-nums text-ink-secondary">
                  {liveSold.toFixed(2)} L · {formatNpr(liveGross)} · {tx(language, 'Var:', 'फरक:')} {formatNpr(liveVariance)}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <SelectField label={tx(language, 'Shift', 'सिफ्ट')} value={shiftLabel} onChange={(e) => setShiftLabel(e.target.value as 'MORNING' | 'EVENING' | 'NIGHT')}>
                  <option value="MORNING">Morning</option>
                  <option value="EVENING">Evening</option>
                  <option value="NIGHT">Night</option>
                </SelectField>
                <TextField label={tx(language, 'Nozzle Code', 'नोजल कोड')} value={nozzleCode} onChange={(e) => setNozzleCode(e.target.value)} required />
                <SelectField label={tx(language, 'Fuel Type', 'इन्धन प्रकार')} value={fuelType} onChange={(e) => setFuelType(e.target.value as FuelProductType)}>
                  {FUEL_TYPES.map((ft) => <option key={ft} value={ft}>{ft}</option>)}
                </SelectField>
                <TextField label={tx(language, 'Attendant', 'कर्मचारी')} value={operatorName} onChange={(e) => setOperatorName(e.target.value)} />
                <TextField label={tx(language, 'Opening Meter', 'सुरु मिटर')} type="number" step="0.01" value={openingMeter} onChange={(e) => setOpeningMeter(e.target.value)} required />
                <TextField label={tx(language, 'Closing Meter', 'अन्तिम मिटर')} type="number" step="0.01" value={closingMeter} onChange={(e) => setClosingMeter(e.target.value)} required />
                <TextField label={tx(language, 'Testing (L)', 'टेस्टिङ (लि.)')} type="number" step="0.01" value={testingLiters} onChange={(e) => setTestingLiters(e.target.value)} />
                <TextField label={tx(language, 'Rate / L (NPR)', 'दर / लि.')} type="number" step="0.01" value={ratePerLiter} onChange={(e) => setRatePerLiter(e.target.value)} required />
                <TextField label={tx(language, 'Cash Collected', 'नगद संकलन')} type="number" step="0.01" value={cashCollected} onChange={(e) => setCashCollected(e.target.value)} required />
                <TextField label={tx(language, 'Digital QR Amount', 'QR भुक्तानी')} type="number" step="0.01" value={digitalQrAmount} onChange={(e) => setDigitalQrAmount(e.target.value)} />
                <TextField label={tx(language, 'Credit Fleet Slips', 'उधारो कुपन')} type="number" step="0.01" value={creditFleetAmount} onChange={(e) => setCreditFleetAmount(e.target.value)} />
                <TextField label={tx(language, 'Tank Dip (L, opt)', 'ट्याङ्क डिप (ऐच्छिक)')} type="number" step="0.01" value={tankDipLiters} onChange={(e) => setTankDipLiters(e.target.value)} />
                <TextField label={tx(language, 'Book Stock (L, opt)', 'किताब स्टक (ऐच्छिक)')} type="number" step="0.01" value={bookStockLiters} onChange={(e) => setBookStockLiters(e.target.value)} />
                <TextField wrapperClassName="sm:col-span-2 lg:col-span-3" label={tx(language, 'Note (optional)', 'कैफियत (ऐच्छिक)')} value={shiftNote} onChange={(e) => setShiftNote(e.target.value)} placeholder={tx(language, 'Meter seal checked, nozzle calibration, etc.', 'मिटर सिल जाँच, आदि')} />
              </div>
              <div className="flex justify-end">
                <Button type="submit" size="sm">
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  {tx(language, 'Log Fuel Shift', 'इन्धन सिफ्ट राख्नुहोस्')}
                </Button>
              </div>
            </form>
          ) : null}

          <div className="rounded-lg border border-border-hairline bg-surface-panel overflow-hidden">
            <DataTable
              columns={shiftColumns}
              rows={[...shifts]}
              rowKey={(r) => r.id}
              caption={tx(language, 'Fuel pump nozzle shifts', 'पेट्रोल पम्प नोजल सिफ्ट')}
              emptyTitle={tx(language, 'No fuel shifts recorded yet', 'कुनै इन्धन सिफ्ट दर्ता भएको छैन')}
              emptyDescription={tx(language, 'Record opening/closing meter readings, cash, QR, and optional tank dips.', 'सुरु/अन्तिम मिटर, नगद, QR र ट्याङ्क डिप दर्ता गर्नुहोस्।')}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {!readOnly ? (
            <form onSubmit={handleFleetSubmit} className="rounded-lg border border-border-hairline bg-surface-panel p-4 space-y-4">
              <h3 className="text-sm font-semibold text-ink-primary flex items-center gap-2">
                <Gauge className="w-4 h-4 text-ink-muted" aria-hidden="true" />
                {tx(language, 'Log Vehicle Fuel Consumption', 'सवारी इन्धन खपत दर्ता')}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <TextField label={tx(language, 'Vehicle No.', 'सवारी नं.')} value={vehicleNo} onChange={(e) => setVehicleNo(e.target.value)} placeholder="BA 2 KHA 4410" required />
                <TextField label={tx(language, 'Driver Name', 'चालक नाम')} value={driverName} onChange={(e) => setDriverName(e.target.value)} />
                <SelectField label={tx(language, 'Fuel Type', 'इन्धन प्रकार')} value={fleetFuelType} onChange={(e) => setFleetFuelType(e.target.value as FuelProductType)}>
                  {FUEL_TYPES.map((ft) => <option key={ft} value={ft}>{ft}</option>)}
                </SelectField>
                <TextField label={tx(language, 'Liters / Units', 'परिमाण (लि.)')} type="number" step="0.01" value={fleetLiters} onChange={(e) => setFleetLiters(e.target.value)} required />
                <TextField label={tx(language, 'Rate / L (NPR)', 'दर / लि.')} type="number" step="0.01" value={fleetRate} onChange={(e) => setFleetRate(e.target.value)} required />
                <TextField label={tx(language, 'Odometer Start (km)', 'सुरु ओडोमिटर')} type="number" step="0.1" value={odoStart} onChange={(e) => setOdoStart(e.target.value)} />
                <TextField label={tx(language, 'Odometer End (km)', 'अन्तिम ओडोमिटर')} type="number" step="0.1" value={odoEnd} onChange={(e) => setOdoEnd(e.target.value)} />
                <SelectField label={tx(language, 'Linked Project (opt)', 'परियोजना (ऐच्छिक)')} value={linkedProjectId} onChange={(e) => setLinkedProjectId(e.target.value)}>
                  <option value="">{tx(language, 'None', 'कुनै पनि होइन')}</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
                </SelectField>
                <TextField wrapperClassName="sm:col-span-2 lg:col-span-4" label={tx(language, 'Trip / Purpose', 'यात्रा / उद्देश्य')} value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder={tx(language, 'Material haulage, generator backup, site visit...', 'सामग्री ढुवानी, जेनेरेटर, आदि')} />
              </div>
              <div className="flex justify-end">
                <Button type="submit" size="sm">
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  {tx(language, 'Log Fleet Fill', 'इन्धन लग राख्नुहोस्')}
                </Button>
              </div>
            </form>
          ) : null}

          <div className="rounded-lg border border-border-hairline bg-surface-panel overflow-hidden">
            <DataTable
              columns={fleetColumns}
              rows={[...fleetLogs]}
              rowKey={(r) => r.id}
              caption={tx(language, 'Fleet fuel logs', 'सवारी इन्धन खपत लग')}
              emptyTitle={tx(language, 'No fleet fuel logs yet', 'कुनै सवारी इन्धन लग छैन')}
              emptyDescription={tx(language, 'Track fuel usage per truck, excavator, generator, or delivery bike.', 'ट्रक, एक्स्काभेटर, जेनेरेटर वा बाइकको इन्धन र माइलेज राख्नुहोस्।')}
            />
          </div>
        </div>
      )}
    </div>
  );
};
