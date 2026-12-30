import { adToBs, resolveActiveDateAd } from '../bikramSambat';
import { fromPaisa, roundNpr, toPaisa } from '../money';
import type {
  FleetFuelLogEntry,
  FuelProductType,
  FuelPumpShiftRecord,
  KoshLedgerState,
} from '../types';
import { commitVerticalOps, getVerticalOps, nextVerticalSeq } from './storeHelpers';

export interface RecordFuelShiftInput {
  dateAd?: string;
  shiftLabel: 'MORNING' | 'EVENING' | 'NIGHT';
  nozzleCode: string;
  fuelType: FuelProductType;
  operatorName: string;
  openingMeter: number;
  closingMeter: number;
  testingLiters?: number;
  ratePerLiter: number;
  creditFleetAmount?: number;
  digitalQrAmount?: number;
  cashCollected: number;
  tankDipLiters?: number;
  bookStockLiters?: number;
  note?: string;
  actor?: string;
  timestampIso?: string;
}

export interface RecordFleetFuelInput {
  dateAd?: string;
  vehicleNo: string;
  driverName: string;
  fuelType: FuelProductType;
  liters: number;
  ratePerLiter: number;
  odometerStartKm?: number;
  odometerEndKm?: number;
  linkedProjectId?: string;
  purpose: string;
  actor?: string;
  timestampIso?: string;
}

export interface PetrolPumpSummary {
  shiftCount: number;
  totalLitersSold: number;
  totalGrossSales: number;
  totalCashVariance: number;
  shrinkageAlerts: number;
  fleetLogCount: number;
  totalFleetLiters: number;
  totalFleetCost: number;
  avgFleetKmPerL: number;
  byFuelType: Record<FuelProductType, { liters: number; amount: number }>;
}

export function recordFuelPumpShift(
  state: KoshLedgerState,
  input: RecordFuelShiftInput
): { state: KoshLedgerState; shift: FuelPumpShiftRecord } {
  const nozzle = input.nozzleCode.trim().toUpperCase();
  if (!nozzle) throw new Error('Nozzle code is required.');
  if (!Number.isFinite(input.openingMeter) || input.openingMeter < 0) {
    throw new Error('Opening meter reading must be 0 or greater.');
  }
  if (!Number.isFinite(input.closingMeter) || input.closingMeter < input.openingMeter) {
    throw new Error('Closing meter reading must be greater than or equal to opening meter.');
  }
  const testing = Number.isFinite(input.testingLiters) ? Math.max(0, input.testingLiters ?? 0) : 0;
  const rawSold = input.closingMeter - input.openingMeter - testing;
  if (rawSold < 0) {
    throw new Error('Testing liters cannot exceed dispensed meter volume.');
  }
  if (!Number.isFinite(input.ratePerLiter) || input.ratePerLiter <= 0) {
    throw new Error('Rate per liter must be greater than zero.');
  }

  const dateAd = resolveActiveDateAd(input.dateAd ?? state.company.activeDateAd);
  const dateBs = adToBs(dateAd).formatted;
  const store = getVerticalOps(state);
  const seqRes = nextVerticalSeq(store.nextSeq, 'FUEL_SHIFT');
  const shiftNo = `SH-${String(seqRes.seq).padStart(4, '0')}`;

  const soldLiters = roundNpr(rawSold);
  const ratePerLiter = roundNpr(input.ratePerLiter);
  const grossPaisa = Math.round(toPaisa(soldLiters) * (ratePerLiter / 1));
  const grossAmount = fromPaisa(grossPaisa);
  const creditFleetAmount = roundNpr(Math.max(0, input.creditFleetAmount ?? 0));
  const digitalQrAmount = roundNpr(Math.max(0, input.digitalQrAmount ?? 0));
  const cashCollected = roundNpr(Math.max(0, input.cashCollected));
  const collectedPaisa = toPaisa(creditFleetAmount) + toPaisa(digitalQrAmount) + toPaisa(cashCollected);
  const varianceAmount = fromPaisa(collectedPaisa - grossPaisa);

  const hasTankDip =
    typeof input.tankDipLiters === 'number' &&
    Number.isFinite(input.tankDipLiters) &&
    typeof input.bookStockLiters === 'number' &&
    Number.isFinite(input.bookStockLiters);
  const shrinkageLiters = hasTankDip
    ? roundNpr((input.tankDipLiters ?? 0) - (input.bookStockLiters ?? 0))
    : undefined;

  const shift: FuelPumpShiftRecord = {
    id: `fsh_${seqRes.seq}_${dateAd.replace(/-/g, '')}`,
    shiftNo,
    dateAd,
    dateBs,
    shiftLabel: input.shiftLabel,
    nozzleCode: nozzle,
    fuelType: input.fuelType,
    operatorName: input.operatorName.trim() || state.company.operatorName || 'Attendant',
    openingMeter: roundNpr(input.openingMeter),
    closingMeter: roundNpr(input.closingMeter),
    testingLiters: roundNpr(testing),
    soldLiters,
    ratePerLiter,
    grossAmount,
    creditFleetAmount,
    digitalQrAmount,
    cashCollected,
    varianceAmount,
    ...(hasTankDip
      ? {
          tankDipLiters: roundNpr(input.tankDipLiters ?? 0),
          bookStockLiters: roundNpr(input.bookStockLiters ?? 0),
          shrinkageLiters,
        }
      : {}),
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    createdAtIso: input.timestampIso ?? new Date().toISOString(),
  };

  const nextStore = {
    ...store,
    fuelShifts: [shift, ...store.fuelShifts],
    nextSeq: seqRes.updated,
  };

  return {
    shift,
    state: commitVerticalOps(state, nextStore, {
      entityRef: shiftNo,
      summary: `Logged fuel shift ${shiftNo} (${nozzle} · ${soldLiters.toFixed(2)} L ${input.fuelType})`,
      payload: { shiftNo, nozzle, fuelType: input.fuelType, soldLiters, grossAmount, varianceAmount },
      dateAd,
      actor: input.actor,
      timestampIso: input.timestampIso,
    }),
  };
}

export function recordFleetFuelLog(
  state: KoshLedgerState,
  input: RecordFleetFuelInput
): { state: KoshLedgerState; entry: FleetFuelLogEntry } {
  const vehicleNo = input.vehicleNo.trim().toUpperCase();
  if (!vehicleNo) throw new Error('Vehicle number is required.');
  if (!Number.isFinite(input.liters) || input.liters <= 0) {
    throw new Error('Fuel quantity must be greater than zero.');
  }
  if (!Number.isFinite(input.ratePerLiter) || input.ratePerLiter <= 0) {
    throw new Error('Rate per unit must be greater than zero.');
  }

  const dateAd = resolveActiveDateAd(input.dateAd ?? state.company.activeDateAd);
  const dateBs = adToBs(dateAd).formatted;
  const store = getVerticalOps(state);
  const seqRes = nextVerticalSeq(store.nextSeq, 'FLEET_FUEL');
  const logNo = `FL-${String(seqRes.seq).padStart(4, '0')}`;

  const liters = roundNpr(input.liters);
  const ratePerLiter = roundNpr(input.ratePerLiter);
  const totalCost = fromPaisa(Math.round(toPaisa(liters) * ratePerLiter));

  const hasOdo =
    typeof input.odometerStartKm === 'number' &&
    Number.isFinite(input.odometerStartKm) &&
    typeof input.odometerEndKm === 'number' &&
    Number.isFinite(input.odometerEndKm) &&
    input.odometerEndKm >= input.odometerStartKm;
  const distanceKm = hasOdo
    ? roundNpr((input.odometerEndKm ?? 0) - (input.odometerStartKm ?? 0))
    : undefined;
  const efficiencyKmPerL =
    distanceKm !== undefined && distanceKm > 0 ? roundNpr(distanceKm / liters) : undefined;

  const entry: FleetFuelLogEntry = {
    id: `ffl_${seqRes.seq}_${dateAd.replace(/-/g, '')}`,
    logNo,
    dateAd,
    dateBs,
    vehicleNo,
    driverName: input.driverName.trim() || 'Driver',
    fuelType: input.fuelType,
    liters,
    ratePerLiter,
    totalCost,
    ...(hasOdo
      ? {
          odometerStartKm: roundNpr(input.odometerStartKm ?? 0),
          odometerEndKm: roundNpr(input.odometerEndKm ?? 0),
          distanceKm,
          efficiencyKmPerL,
        }
      : {}),
    ...(input.linkedProjectId?.trim() ? { linkedProjectId: input.linkedProjectId.trim() } : {}),
    purpose: input.purpose.trim() || 'Operational run',
    createdAtIso: input.timestampIso ?? new Date().toISOString(),
  };

  const nextStore = {
    ...store,
    fleetFuelLogs: [entry, ...store.fleetFuelLogs],
    nextSeq: seqRes.updated,
  };

  return {
    entry,
    state: commitVerticalOps(state, nextStore, {
      entityRef: logNo,
      summary: `Logged fleet fuel ${logNo} (${vehicleNo} · ${liters.toFixed(2)} L ${input.fuelType})`,
      payload: { logNo, vehicleNo, fuelType: input.fuelType, liters, totalCost, efficiencyKmPerL },
      dateAd,
      actor: input.actor,
      timestampIso: input.timestampIso,
    }),
  };
}

export function summarizePetrolAndFuel(
  shifts: readonly FuelPumpShiftRecord[],
  fleetLogs: readonly FleetFuelLogEntry[]
): PetrolPumpSummary {
  const byFuelType: Record<FuelProductType, { liters: number; amount: number }> = {
    PETROL: { liters: 0, amount: 0 },
    DIESEL: { liters: 0, amount: 0 },
    LPG: { liters: 0, amount: 0 },
    LUBRICANT: { liters: 0, amount: 0 },
    EV_KWH: { liters: 0, amount: 0 },
  };

  let totalLitersSold = 0;
  let totalGrossPaisa = 0;
  let totalVariancePaisa = 0;
  let shrinkageAlerts = 0;

  for (const s of shifts) {
    totalLitersSold += s.soldLiters;
    totalGrossPaisa += toPaisa(s.grossAmount);
    totalVariancePaisa += toPaisa(s.varianceAmount);
    byFuelType[s.fuelType].liters = roundNpr(byFuelType[s.fuelType].liters + s.soldLiters);
    byFuelType[s.fuelType].amount = roundNpr(byFuelType[s.fuelType].amount + s.grossAmount);
    if (
      s.bookStockLiters &&
      s.bookStockLiters > 0 &&
      s.shrinkageLiters !== undefined &&
      Math.abs(s.shrinkageLiters) / s.bookStockLiters > 0.005
    ) {
      shrinkageAlerts += 1;
    }
  }

  let totalFleetLiters = 0;
  let totalFleetCostPaisa = 0;
  let effDist = 0;
  let effLiters = 0;

  for (const l of fleetLogs) {
    totalFleetLiters += l.liters;
    totalFleetCostPaisa += toPaisa(l.totalCost);
    if (l.distanceKm && l.distanceKm > 0) {
      effDist += l.distanceKm;
      effLiters += l.liters;
    }
  }

  return {
    shiftCount: shifts.length,
    totalLitersSold: roundNpr(totalLitersSold),
    totalGrossSales: fromPaisa(totalGrossPaisa),
    totalCashVariance: fromPaisa(totalVariancePaisa),
    shrinkageAlerts,
    fleetLogCount: fleetLogs.length,
    totalFleetLiters: roundNpr(totalFleetLiters),
    totalFleetCost: fromPaisa(totalFleetCostPaisa),
    avgFleetKmPerL: effLiters > 0 ? roundNpr(effDist / effLiters) : 0,
    byFuelType,
  };
}
