import { resolveActiveDateAd } from '../bikramSambat';
import { roundNpr } from '../money';
import type { KoshLedgerState } from '../types';
import { buildBatchLotSummaries } from '../verticals/batchTraceEngine';
import { summarizeProject } from '../verticals/constructionEngine';
import { summarizeDailyVerticals } from '../verticals/dailyVerticalsEngine';
import { summarizePetrolAndFuel } from '../verticals/petrolPumpEngine';
import { summarizeRestaurantOrders } from '../verticals/restaurantEngine';
import { getVerticalOps } from '../verticals/storeHelpers';
import type {
  KoshPluginDefinition,
  PluginAuditFinding,
  PluginReportMetric,
  PluginVerticalSummary,
} from './types';

export function buildVerticalAuditSummary(
  state: Readonly<KoshLedgerState>
): Readonly<PluginVerticalSummary> {
  const vOps = getVerticalOps(state);
  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);
  const fuelSummary = summarizePetrolAndFuel(vOps.fuelShifts, vOps.fleetFuelLogs);
  const prjSummaries = vOps.projects.map((p) =>
    summarizeProject(p, vOps.projectCosts, vOps.projectMusters)
  );
  const restSummary = summarizeRestaurantOrders(vOps.restaurantOrders);
  const batchLots = buildBatchLotSummaries(vOps.batchTraces, activeDateAd);
  const dailySummary = summarizeDailyVerticals(vOps.dailyRecords);

  const dailyRecordCounts: Record<string, number> = {};
  const dailyOpenCounts: Record<string, number> = {};
  for (const [k, v] of Object.entries(dailySummary.byKind)) {
    dailyRecordCounts[k] = v.count;
  }
  for (const rec of vOps.dailyRecords) {
    if (rec.status === 'OPEN' || rec.status === 'IN_PROGRESS') {
      dailyOpenCounts[rec.kind] = (dailyOpenCounts[rec.kind] ?? 0) + 1;
    }
  }

  return Object.freeze({
    fuelShiftCount: fuelSummary.shiftCount,
    totalFuelLitersSold: fuelSummary.totalLitersSold,
    totalFuelGrossSales: fuelSummary.totalGrossSales,
    fuelShrinkageAlerts: fuelSummary.shrinkageAlerts,
    fleetLogCount: fuelSummary.fleetLogCount,
    totalFleetLiters: fuelSummary.totalFleetLiters,
    avgFleetKmPerL: fuelSummary.avgFleetKmPerL,
    projectCount: prjSummaries.length,
    overBudgetProjects: prjSummaries.filter((p) => p.isOverBudget).length,
    nearBudgetProjects: prjSummaries.filter((p) => p.isNearBudget && !p.isOverBudget).length,
    totalProjectSpent: prjSummaries.reduce((acc, p) => acc + p.totalSpent, 0),
    restaurantOrderCount: restSummary.totalOrders,
    openKotCount: restSummary.openOrders + restSummary.preparingOrders,
    restaurantRevenue: restSummary.totalRevenue,
    batchLotCount: batchLots.length,
    expiredBatchLots: batchLots.filter((b) => b.expiryBucket === 'EXPIRED').length,
    criticalBatchLots: batchLots.filter((b) => b.expiryBucket === 'CRITICAL_30D').length,
    negativeBatchLots: batchLots.filter((b) => b.balanceQty < 0).length,
    dailyRecordCounts: Object.freeze(dailyRecordCounts),
    dailyOpenCounts: Object.freeze(dailyOpenCounts),
    dailyRevenueTotal: dailySummary.totalAmount,
  });
}

export type PluginCategory =
  | 'FUEL_FLEET'
  | 'PROJECTS_SITE'
  | 'HOSPITALITY_FOOD'
  | 'INVENTORY_BATCH'
  | 'DAILY_SERVICES'
  | 'CORE_FINANCE'
  | 'HARDWARE_IO'
  | 'CONNECTORS';

export const PLUGIN_CATEGORY_MAP: Record<string, PluginCategory> = {
  'plug-petrol-pump-ops': 'FUEL_FLEET',
  'plug-fleet-fuel-log': 'FUEL_FLEET',
  'plug-construction-project-track': 'PROJECTS_SITE',
  'plug-restaurant-kot-ops': 'HOSPITALITY_FOOD',
  'plug-hotel-lodge-folio': 'HOSPITALITY_FOOD',
  'plug-bakery-production-yield': 'HOSPITALITY_FOOD',
  'plug-batch-traceability-guard': 'INVENTORY_BATCH',
  'plug-pharmacy-fefo-guard': 'INVENTORY_BATCH',
  'plug-wholesale-godown-audit': 'INVENTORY_BATCH',
  'plug-dairy-fat-snf': 'DAILY_SERVICES',
  'plug-auto-workshop-jobcard': 'DAILY_SERVICES',
  'plug-clinic-diagnostic-queue': 'DAILY_SERVICES',
  'plug-school-tuition-tracker': 'DAILY_SERVICES',
  'plug-salon-appointment-ops': 'DAILY_SERVICES',
  'plug-nepal-qr-settlements': 'CORE_FINANCE',
  'plug-fy2083-salary-guard': 'CORE_FINANCE',
  'plug-ird-forensic-checks': 'CORE_FINANCE',
  'plug-ird-cbms-readiness': 'CORE_FINANCE',
  'plug-crm-receivables-pulse': 'CORE_FINANCE',
  'plug-management-ratios': 'CORE_FINANCE',
  'plug-bs-calendar-integrity': 'CORE_FINANCE',
  'plug-customs-export-footer': 'HARDWARE_IO',
  'plug-thermal-label-50x25': 'HARDWARE_IO',
  'plug-thermal-receipt-80mm': 'HARDWARE_IO',
  'plug-webhook-erp-connector': 'CONNECTORS',
  'plug-erp-canonical-importer': 'CONNECTORS',
};

export const VERTICAL_KOSH_PLUGINS: readonly KoshPluginDefinition[] = [
  {
    manifest: {
      id: 'plug-petrol-pump-ops',
      name: 'Petrol Pump Shift & Tank Dip Guard',
      nameNe: 'पेट्रोल पम्प सिफ्ट र ट्याङ्क डिप जाँच',
      version: '1.0.0',
      slot: 'INDUSTRY_PACK',
      capabilities: ['read:ledger', 'verify:audit', 'read:gl-summary', 'propose:draft'],
      description:
        'Tracks nozzle opening/closing meters, testing liters, shift cash variance, and tank dip shrinkage alerts (>0.5%).',
      descriptionNe:
        'नोजल मिटर, टेस्टिङ लिटर, सिफ्ट नगद फरक र ट्याङ्क डिप घटबढ (>०.५%) जाँच गर्छ।',
      sandboxed: true,
      businessModes: ['PETROL_PUMP'],
    },
    trustTier: 'VERIFIED_BUILTIN',
    runAuditCheck: (_snap, proj): Omit<PluginAuditFinding, 'pluginId'>[] => {
      const vs = proj.verticalSummary;
      if (!vs || vs.fuelShiftCount === 0) {
        return [
          {
            code: 'FUEL-NONE',
            severity: 'PASS',
            title: 'Petrol pump module ready',
            detail: 'No nozzle shifts recorded yet. Log shifts in Operations Hub.',
          },
        ];
      }
      if (vs.fuelShrinkageAlerts > 0) {
        return [
          {
            code: 'FUEL-DIP-WARN',
            severity: 'WARN',
            title: 'Tank dip variance exceeds 0.5% tolerance',
            detail: `${vs.fuelShrinkageAlerts} shift(s) report abnormal evaporation/shrinkage across ${vs.fuelShiftCount} logged shift(s).`,
          },
        ];
      }
      return [
        {
          code: 'FUEL-DIP-OK',
          severity: 'PASS',
          title: 'Fuel nozzle shifts & dips nominal',
          detail: `${vs.fuelShiftCount} shift(s) · ${vs.totalFuelLitersSold.toFixed(1)} L dispensed within tolerance.`,
        },
      ];
    },
    computeReportMetrics: (_snap, proj): Omit<PluginReportMetric, 'pluginId'>[] => {
      const vs = proj.verticalSummary;
      return [
        {
          id: 'fuel-total-liters',
          label: 'Fuel Dispensed (Shifts)',
          value: vs?.totalFuelLitersSold ?? 0,
          formattedValue: `${(vs?.totalFuelLitersSold ?? 0).toLocaleString('en-US', { maximumFractionDigits: 1 })} L`,
          unit: 'COUNT',
          tone: 'neutral',
        },
        {
          id: 'fuel-gross-sales',
          label: 'Nozzle Gross Sales',
          value: vs?.totalFuelGrossSales ?? 0,
          formattedValue: `NPR ${(vs?.totalFuelGrossSales ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          unit: 'NPR',
          tone: 'positive',
        },
      ];
    },
  },
  {
    manifest: {
      id: 'plug-fleet-fuel-log',
      name: 'Fleet Fuel Consumption & Mileage Log',
      nameNe: 'सवारी इन्धन खपत र माइलेज लग',
      version: '1.0.0',
      slot: 'INDUSTRY_PACK',
      capabilities: ['read:ledger', 'verify:audit', 'read:gl-summary'],
      description:
        'Monitors total fuel consumption per vehicle or project site and calculates rolling km/L efficiency.',
      descriptionNe:
        'सवारी र प्रोजेक्टअनुसार कुल इन्धन खपत र औसत माइलेज (कि.मि./लि.) गणना गर्छ।',
      sandboxed: true,
      businessModes: ['PETROL_PUMP', 'CONSTRUCTION'],
    },
    trustTier: 'VERIFIED_BUILTIN',
    runAuditCheck: (_snap, proj) => {
      const vs = proj.verticalSummary;
      if (!vs || vs.fleetLogCount === 0) {
        return [{ code: 'FLEET-NONE', severity: 'PASS', title: 'Fleet fuel log ready', detail: 'No vehicle fill logs recorded yet.' }];
      }
      if (vs.avgFleetKmPerL > 0 && vs.avgFleetKmPerL < 3.5) {
        return [
          {
            code: 'FLEET-EFF-WARN',
            severity: 'WARN',
            title: 'Low fleet fuel efficiency detected',
            detail: `Average fleet efficiency is ${vs.avgFleetKmPerL.toFixed(2)} km/L across ${vs.fleetLogCount} log(s). Verify pilferage or servicing.`,
          },
        ];
      }
      return [
        {
          code: 'FLEET-EFF-OK',
          severity: 'PASS',
          title: 'Fleet fuel consumption tracked',
          detail: `${vs.totalFleetLiters.toFixed(1)} L consumed across ${vs.fleetLogCount} vehicle log(s).`,
        },
      ];
    },
    computeReportMetrics: (_snap, proj) => {
      const vs = proj.verticalSummary;
      return [
        {
          id: 'fleet-total-liters',
          label: 'Total Fleet Fuel Used',
          value: vs?.totalFleetLiters ?? 0,
          formattedValue: `${(vs?.totalFleetLiters ?? 0).toLocaleString('en-US', { maximumFractionDigits: 1 })} L`,
          unit: 'COUNT',
          tone: 'neutral',
        },
      ];
    },
  },
  {
    manifest: {
      id: 'plug-construction-project-track',
      name: 'Construction Project, BOQ & Muster Track',
      nameNe: 'निर्माण प्रोजेक्ट, BOQ र ज्याला ट्र्याकर',
      version: '1.0.0',
      slot: 'INDUSTRY_PACK',
      capabilities: ['read:ledger', 'verify:audit', 'read:gl-summary', 'propose:draft'],
      description:
        'Tracks each construction site, BOQ quantities, material/fuel expenses, daily labor muster rolls, and budget burn alerts.',
      descriptionNe:
        'प्रत्येक निर्माण साइट, BOQ परिमाण, सामग्री/इन्धन खर्च, दैनिक ज्याला र बजेट सीमा जाँच गर्छ।',
      sandboxed: true,
      businessModes: ['CONSTRUCTION', 'SERVICE_CONTRACTOR'],
    },
    trustTier: 'VERIFIED_BUILTIN',
    runAuditCheck: (_snap, proj) => {
      const vs = proj.verticalSummary;
      if (!vs || vs.projectCount === 0) {
        return [{ code: 'PRJ-NONE', severity: 'PASS', title: 'Project tracker ready', detail: 'No construction projects created yet.' }];
      }
      if (vs.overBudgetProjects > 0) {
        return [
          {
            code: 'PRJ-OVER-BUDGET',
            severity: 'FAIL',
            title: 'Construction project over budget',
            detail: `${vs.overBudgetProjects} of ${vs.projectCount} project(s) exceeded allocated budget.`,
          },
        ];
      }
      if (vs.nearBudgetProjects > 0) {
        return [
          {
            code: 'PRJ-NEAR-BUDGET',
            severity: 'WARN',
            title: 'Projects approaching budget limit (>=85%)',
            detail: `${vs.nearBudgetProjects} active site(s) have burned >=85% of budget.`,
          },
        ];
      }
      return [
        {
          code: 'PRJ-OK',
          severity: 'PASS',
          title: 'All construction budgets healthy',
          detail: `${vs.projectCount} project(s) tracked · NPR ${roundNpr(vs.totalProjectSpent).toLocaleString('en-US')} total spent.`,
        },
      ];
    },
    computeReportMetrics: (_snap, proj) => {
      const vs = proj.verticalSummary;
      return [
        {
          id: 'prj-total-spent',
          label: 'Total Project Spend',
          value: vs?.totalProjectSpent ?? 0,
          formattedValue: `NPR ${(vs?.totalProjectSpent ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          unit: 'NPR',
          tone: (vs?.overBudgetProjects ?? 0) > 0 ? 'caution' : 'neutral',
        },
      ];
    },
  },
  {
    manifest: {
      id: 'plug-restaurant-kot-ops',
      name: 'Restaurant Table Orders & KOT Manager',
      nameNe: 'रेस्टुरेन्ट टेबुल अर्डर र KOT प्याक',
      version: '1.0.0',
      slot: 'INDUSTRY_PACK',
      capabilities: ['read:ledger', 'verify:audit', 'read:gl-summary', 'propose:draft'],
      description:
        'Manages dine-in tables, takeaway/delivery orders, kitchen tickets (KOT), service charge, and 13% VAT totals.',
      descriptionNe:
        'टेबुल अर्डर, टेकअवे, किचन टिकट (KOT), सेवा शुल्क र १३% भ्याट गणना व्यवस्थापन गर्छ।',
      sandboxed: true,
      businessModes: ['RESTAURANT_CAFE'],
    },
    trustTier: 'VERIFIED_BUILTIN',
    runAuditCheck: (_snap, proj) => {
      const vs = proj.verticalSummary;
      if (!vs || vs.restaurantOrderCount === 0) {
        return [{ code: 'KOT-NONE', severity: 'PASS', title: 'Restaurant KOT ready', detail: 'No table orders logged yet.' }];
      }
      if (vs.openKotCount >= 5) {
        return [
          {
            code: 'KOT-BACKLOG',
            severity: 'WARN',
            title: 'Active kitchen ticket backlog',
            detail: `${vs.openKotCount} open/preparing order(s) awaiting kitchen completion or billing.`,
          },
        ];
      }
      return [
        {
          code: 'KOT-OK',
          severity: 'PASS',
          title: 'Restaurant order queue nominal',
          detail: `${vs.restaurantOrderCount} order(s) tracked · ${vs.openKotCount} active in kitchen.`,
        },
      ];
    },
    computeReportMetrics: (_snap, proj) => {
      const vs = proj.verticalSummary;
      return [
        {
          id: 'rest-billed-rev',
          label: 'Restaurant Billed Sales',
          value: vs?.restaurantRevenue ?? 0,
          formattedValue: `NPR ${(vs?.restaurantRevenue ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          unit: 'NPR',
          tone: 'positive',
        },
      ];
    },
  },
  {
    manifest: {
      id: 'plug-batch-traceability-guard',
      name: 'End-to-End Batch & Lot Traceability',
      nameNe: 'पूर्ण ब्याच र लट ट्रेसबिलिटी प्याक',
      version: '1.0.0',
      slot: 'INDUSTRY_PACK',
      capabilities: ['read:ledger', 'verify:audit', 'read:gl-summary'],
      description:
        'Tracks lot genealogy from procurement and production through consumption/sale with FEFO expiry alerts and recall impact lookup.',
      descriptionNe:
        'खरिद र उत्पादनदेखि बिक्रीसम्म प्रत्येक ब्याच/लटको इतिहास, म्याद र रिकल प्रभाव जाँच गर्छ।',
      sandboxed: true,
      businessModes: ['PHARMACY', 'DAIRY_AGRO', 'CONSTRUCTION', 'RESTAURANT_CAFE'],
    },
    trustTier: 'VERIFIED_BUILTIN',
    runAuditCheck: (_snap, proj) => {
      const vs = proj.verticalSummary;
      if (!vs || vs.batchLotCount === 0) {
        return [{ code: 'BATCH-NONE', severity: 'PASS', title: 'Batch traceability ready', detail: 'No lot trace events logged yet.' }];
      }
      const findings: Omit<PluginAuditFinding, 'pluginId'>[] = [];
      if (vs.negativeBatchLots > 0) {
        findings.push({
          code: 'BATCH-NEG-BAL',
          severity: 'FAIL',
          title: 'Negative batch balance detected',
          detail: `${vs.negativeBatchLots} lot(s) show more outflow than recorded inflow.`,
        });
      }
      if (vs.expiredBatchLots > 0) {
        findings.push({
          code: 'BATCH-EXPIRED',
          severity: 'WARN',
          title: 'Expired tracked batches present',
          detail: `${vs.expiredBatchLots} lot(s) are past expiry; ${vs.criticalBatchLots} more expire within 30 days.`,
        });
      } else {
        findings.push({
          code: 'BATCH-OK',
          severity: 'PASS',
          title: 'Batch lot genealogy clean',
          detail: `${vs.batchLotCount} tracked lot(s) with zero negative balances or expired stock.`,
        });
      }
      return findings;
    },
    computeReportMetrics: (_snap, proj) => {
      const vs = proj.verticalSummary;
      return [
        {
          id: 'batch-lots-tracked',
          label: 'Tracked Batch Lots',
          value: vs?.batchLotCount ?? 0,
          formattedValue: String(vs?.batchLotCount ?? 0),
          unit: 'COUNT',
          tone: (vs?.expiredBatchLots ?? 0) > 0 ? 'caution' : 'neutral',
        },
      ];
    },
  },
  {
    manifest: {
      id: 'plug-dairy-fat-snf',
      name: 'Dairy Collection (Fat / SNF) Pack',
      nameNe: 'डेरी संकलन (फ्याट / SNF) प्याक',
      version: '1.0.0',
      slot: 'INDUSTRY_PACK',
      capabilities: ['read:ledger', 'verify:audit'],
      description: 'Auto-prices daily farmer milk collection by Fat % and SNF % readings with member totals.',
      descriptionNe: 'दैनिक दूध संकलनमा फ्याट र SNF प्रतिशतअनुसार स्वतः दर गणना गर्छ।',
      sandboxed: true,
      businessModes: ['DAIRY_AGRO'],
    },
    trustTier: 'VERIFIED_BUILTIN',
    runAuditCheck: (_s, proj) => {
      const count = proj.verticalSummary?.dailyRecordCounts.DAIRY_COLLECTION ?? 0;
      return [{ code: 'DRY-OK', severity: 'PASS', title: 'Dairy Fat/SNF tracker active', detail: `${count} collection slip(s) recorded.` }];
    },
  },
  {
    manifest: {
      id: 'plug-auto-workshop-jobcard',
      name: 'Auto Workshop & Garage Job Cards',
      nameNe: 'अटो वर्कसप र ग्यारेज जब कार्ड',
      version: '1.0.0',
      slot: 'INDUSTRY_PACK',
      capabilities: ['read:ledger', 'verify:audit'],
      description: 'Logs vehicle repair job cards, odometer readings, spare parts estimates, and delivery readiness.',
      descriptionNe: 'सवारी मर्मत जब कार्ड, ओडोमिटर, पार्ट्स खर्च र तयारी अवस्था राख्छ।',
      sandboxed: true,
      businessModes: ['AUTO_WORKSHOP'],
    },
    trustTier: 'VERIFIED_BUILTIN',
    runAuditCheck: (_s, proj) => {
      const open = proj.verticalSummary?.dailyOpenCounts.AUTO_WORKSHOP ?? 0;
      return [{ code: 'JOB-OK', severity: 'PASS', title: 'Workshop job board ready', detail: `${open} open vehicle job card(s).` }];
    },
  },
  {
    manifest: {
      id: 'plug-clinic-diagnostic-queue',
      name: 'Clinic & Diagnostic Lab Token Queue',
      nameNe: 'क्लिनिक र डायग्नोस्टिक टोकन सूची',
      version: '1.0.0',
      slot: 'INDUSTRY_PACK',
      capabilities: ['read:ledger', 'verify:audit'],
      description: 'Manages patient OPD tokens, diagnostic test orders, and settlement tracking offline.',
      descriptionNe: 'बिरामी OPD टोकन, ल्याब परीक्षण र भुक्तानी स्थिति अफलाइन राख्छ।',
      sandboxed: true,
      businessModes: ['CLINIC_DIAGNOSTIC'],
    },
    trustTier: 'VERIFIED_BUILTIN',
    runAuditCheck: (_s, proj) => {
      const open = proj.verticalSummary?.dailyOpenCounts.CLINIC_TOKEN ?? 0;
      return [{ code: 'CLN-OK', severity: 'PASS', title: 'Clinic queue active', detail: `${open} pending patient/lab token(s).` }];
    },
  },
  {
    manifest: {
      id: 'plug-hotel-lodge-folio',
      name: 'Hotel, Homestay & Lodge Room Folios',
      nameNe: 'होटल, होमस्टे र लज कोठा खाता',
      version: '1.0.0',
      slot: 'INDUSTRY_PACK',
      capabilities: ['read:ledger', 'verify:audit'],
      description: 'Tracks guest check-ins, room nights, meal plans, and checkout folio balances.',
      descriptionNe: 'पाहुना चेक-इन, कोठा रात, खाना योजना र चेकआउट हिसाब राख्छ।',
      sandboxed: true,
      businessModes: ['HOTEL_LODGE'],
    },
    trustTier: 'VERIFIED_BUILTIN',
    runAuditCheck: (_s, proj) => {
      const open = proj.verticalSummary?.dailyOpenCounts.HOTEL_FOLIO ?? 0;
      return [{ code: 'HTL-OK', severity: 'PASS', title: 'Hotel folio register active', detail: `${open} active guest folio(s).` }];
    },
  },
  {
    manifest: {
      id: 'plug-bakery-production-yield',
      name: 'Bakery & Small Manufacturing Yield',
      nameNe: 'बेकरी र साना उत्पादन ब्याच प्याक',
      version: '1.0.0',
      slot: 'INDUSTRY_PACK',
      capabilities: ['read:ledger', 'verify:audit'],
      description: 'Logs production batches, input weight vs finished yield, and scrap/wastage percentages.',
      descriptionNe: 'कच्चा पदार्थ तौल, उत्पादित परिमाण र खेर जाने प्रतिशत ट्र्याक गर्छ।',
      sandboxed: true,
      businessModes: ['DAIRY_AGRO', 'RESTAURANT_CAFE'],
    },
    trustTier: 'VERIFIED_BUILTIN',
    runAuditCheck: (_s, proj) => {
      const count = proj.verticalSummary?.dailyRecordCounts.BAKERY_BATCH ?? 0;
      return [{ code: 'BKR-OK', severity: 'PASS', title: 'Production batch log active', detail: `${count} bakery/production batch(es) logged.` }];
    },
  },
  {
    manifest: {
      id: 'plug-school-tuition-tracker',
      name: 'School, Coaching & Tuition Fee Tracker',
      nameNe: 'विद्यालय र ट्युसन शुल्क ट्र्याकर',
      version: '1.0.0',
      slot: 'INDUSTRY_PACK',
      capabilities: ['read:ledger', 'verify:audit'],
      description: 'Tracks monthly tuition, exam, bus, and hostel fee records per student with settlement status.',
      descriptionNe: 'विद्यार्थीअनुसार मासिक शुल्क, परीक्षा र बस शुल्क भुक्तानी ट्र्याक गर्छ।',
      sandboxed: true,
      businessModes: ['SERVICE_CONTRACTOR'],
    },
    trustTier: 'VERIFIED_BUILTIN',
    runAuditCheck: (_s, proj) => {
      const open = proj.verticalSummary?.dailyOpenCounts.SCHOOL_FEE ?? 0;
      return [{ code: 'FEE-OK', severity: 'PASS', title: 'Fee ledger active', detail: `${open} unpaid fee slip(s) open.` }];
    },
  },
  {
    manifest: {
      id: 'plug-salon-appointment-ops',
      name: 'Salon, Spa & Service Bookings',
      nameNe: 'सैलुन, स्पा र सेवा बुकिङ प्याक',
      version: '1.0.0',
      slot: 'INDUSTRY_PACK',
      capabilities: ['read:ledger', 'verify:audit'],
      description: 'Tracks daily appointments, service packages, stylists, and checkout settlements.',
      descriptionNe: 'दैनिक अपोइन्टमेन्ट, सेवा प्याकेज र भुक्तानी विवरण राख्छ।',
      sandboxed: true,
      businessModes: ['SERVICE_CONTRACTOR', 'KIRANA_RETAIL'],
    },
    trustTier: 'VERIFIED_BUILTIN',
    runAuditCheck: (_s, proj) => {
      const open = proj.verticalSummary?.dailyOpenCounts.SALON_BOOKING ?? 0;
      return [{ code: 'SLN-OK', severity: 'PASS', title: 'Booking register active', detail: `${open} active appointment(s).` }];
    },
  },
];
