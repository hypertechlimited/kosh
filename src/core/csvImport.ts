import { adToBs } from './bikramSambat';
import { addInventorySku, addParty, appendAuditLog } from './irdEngine';
import { KoshLedgerState, PartyRole } from './types';

export interface CsvImportSkippedRow {
  rowNumber: number;
  identifier: string;
  reason: string;
}

export interface CsvImportResult {
  state: KoshLedgerState;
  importedCount: number;
  skippedRows: CsvImportSkippedRow[];
}

export const SAMPLE_SKU_CSV = [
  'sku,name,unit,sellingPrice,isVatExempt,reorderLevel,barcode,initialQty,initialCost,altUnit,conversionFactor',
  'WAIWAI-75,Wai Wai Noodles 75g,Pcs,22,false,48,8901491101837,120,17,Carton,30',
  'ATTA-5KG,Chakki Fresh Atta 5Kg,Bag,430,true,10,8901725123456,20,375,,',
].join('\n');

export const SAMPLE_PARTY_CSV = [
  'name,panVatNo,role,phone,address,creditLimitNpr',
  'Lumbini Provision Store,609876543,CUSTOMER,9841223344,Butwal-4 Rupandehi,50000',
  'Dhaulagiri Spice Suppliers,605544332,SUPPLIER,01-4251199,Kalimati Kathmandu,0',
].join('\n');

export function parseCsvRows(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && next === '\n') {
        i++;
      }
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }
  return rows;
}

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseBoolFlag(raw: string): boolean {
  const clean = raw.trim().toLowerCase();
  return clean === 'true' || clean === '1' || clean === 'yes' || clean === 'exempt';
}

export function parseAndBuildBulkSkuImport(
  state: KoshLedgerState,
  csvText: string,
  timestampIso?: string
): CsvImportResult {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('CSV must contain a header row and at least one product row.');
  }

  const headers = rows[0].map(normalizeHeader);
  const idx = {
    sku: headers.findIndex((h) => h === 'sku' || h === 'itemcode' || h === 'code'),
    name: headers.findIndex((h) => h === 'name' || h === 'itemname' || h === 'productname' || h === 'description'),
    unit: headers.findIndex((h) => h === 'unit' || h === 'uom'),
    sellingPrice: headers.findIndex((h) => h === 'sellingprice' || h === 'price' || h === 'rate'),
    isVatExempt: headers.findIndex((h) => h === 'isvatexempt' || h === 'vatexempt' || h === 'exempt'),
    reorderLevel: headers.findIndex((h) => h === 'reorderlevel' || h === 'reorder' || h === 'minstock'),
    barcode: headers.findIndex((h) => h === 'barcode' || h === 'ean' || h === 'upc'),
    initialQty: headers.findIndex((h) => h === 'initialqty' || h === 'openingqty' || h === 'qty'),
    initialCost: headers.findIndex((h) => h === 'initialcost' || h === 'openingcost' || h === 'cost'),
    altUnit: headers.findIndex((h) => h === 'altunit' || h === 'bulkunit'),
    conversionFactor: headers.findIndex((h) => h === 'conversionfactor' || h === 'factor' || h === 'packsize'),
  };

  if (idx.sku === -1 || idx.name === -1 || idx.sellingPrice === -1) {
    throw new Error('Missing required CSV columns: sku, name, sellingPrice.');
  }

  let nextState = state;
  let importedCount = 0;
  const skippedRows: CsvImportSkippedRow[] = [];
  const nowIso = timestampIso ?? new Date().toISOString();

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const rowNumber = r + 1;
    const sku = (cols[idx.sku] ?? '').trim();
    const name = (cols[idx.name] ?? '').trim();
    const identifier = sku || name || `Row ${rowNumber}`;

    try {
      const sellingPrice = Number(cols[idx.sellingPrice] ?? '');
      const reorderRaw = idx.reorderLevel >= 0 ? cols[idx.reorderLevel] : '';
      const reorderLevel = reorderRaw ? Number(reorderRaw) : 5;
      const qtyRaw = idx.initialQty >= 0 ? cols[idx.initialQty] : '';
      const costRaw = idx.initialCost >= 0 ? cols[idx.initialCost] : '';
      const factorRaw = idx.conversionFactor >= 0 ? cols[idx.conversionFactor] : '';

      const initialQty = qtyRaw ? Number(qtyRaw) : 0;
      const initialCost = costRaw ? Number(costRaw) : 0;
      const conversionFactor = factorRaw ? Number(factorRaw) : undefined;

      if (!Number.isFinite(sellingPrice) || sellingPrice <= 0) {
        throw new Error('Invalid sellingPrice (must be > 0).');
      }
      if (!Number.isFinite(reorderLevel) || reorderLevel < 0) {
        throw new Error('Invalid reorderLevel.');
      }
      if (initialQty < 0 || Number.isNaN(initialQty) || initialCost < 0 || Number.isNaN(initialCost)) {
        throw new Error('Invalid initialQty or initialCost.');
      }

      const res = addInventorySku(nextState, {
        sku,
        name,
        unit: idx.unit >= 0 && cols[idx.unit] ? cols[idx.unit] : 'Pcs',
        sellingPrice,
        isVatExempt: idx.isVatExempt >= 0 ? parseBoolFlag(cols[idx.isVatExempt] ?? '') : false,
        reorderLevel,
        barcode: idx.barcode >= 0 ? cols[idx.barcode] : undefined,
        initialQty,
        initialCost,
        altUnit: idx.altUnit >= 0 ? cols[idx.altUnit] : undefined,
        conversionFactor,
        timestampIso: nowIso,
      });
      nextState = res.state;
      importedCount += 1;
    } catch (err) {
      skippedRows.push({
        rowNumber,
        identifier,
        reason: err instanceof Error ? err.message : 'Invalid row data.',
      });
    }
  }

  if (importedCount > 0) {
    const activeBs = adToBs(nextState.company.activeDateAd ?? nowIso.slice(0, 10)).formatted;
    nextState = {
      ...nextState,
      auditLogs: appendAuditLog(nextState.auditLogs, {
        timestampIso: nowIso,
        dateBs: activeBs,
        action: 'BULK_IMPORT',
        entityType: 'INVENTORY',
        entityRef: `SKU_CSV_${importedCount}`,
        actor: nextState.company.operatorName,
        summary: `Bulk CSV imported ${importedCount} inventory SKU(s) (${skippedRows.length} skipped)`,
        payloadSnapshot: JSON.stringify({ importedCount, skippedCount: skippedRows.length }),
      }),
    };
  }

  return { state: nextState, importedCount, skippedRows };
}

export function parseAndBuildBulkPartyImport(
  state: KoshLedgerState,
  csvText: string,
  timestampIso?: string
): CsvImportResult {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('CSV must contain a header row and at least one party contact row.');
  }

  const headers = rows[0].map(normalizeHeader);
  const idx = {
    name: headers.findIndex((h) => h === 'name' || h === 'partyname' || h === 'fullname'),
    panVatNo: headers.findIndex((h) => h === 'panvatno' || h === 'pan' || h === 'vatno' || h === 'panvat'),
    role: headers.findIndex((h) => h === 'role' || h === 'type' || h === 'partytype'),
    phone: headers.findIndex((h) => h === 'phone' || h === 'mobile' || h === 'contact'),
    address: headers.findIndex((h) => h === 'address' || h === 'location' || h === 'city'),
    creditLimitNpr: headers.findIndex((h) => h === 'creditlimitnpr' || h === 'creditlimit' || h === 'limit'),
  };

  if (idx.name === -1) {
    throw new Error('Missing required CSV column: name.');
  }

  let nextState = state;
  let importedCount = 0;
  const skippedRows: CsvImportSkippedRow[] = [];
  const nowIso = timestampIso ?? new Date().toISOString();

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const rowNumber = r + 1;
    const name = (cols[idx.name] ?? '').trim();
    const rawPan = idx.panVatNo >= 0 ? (cols[idx.panVatNo] ?? '').trim() : '';
    const identifier = name || rawPan || `Row ${rowNumber}`;

    try {
      if (!name) {
        throw new Error('Party name is required.');
      }
      const cleanPan = rawPan === '0' ? '' : rawPan;
      if (cleanPan && !/^\d{9}$/.test(cleanPan)) {
        throw new Error('PAN/VAT must be 9 digits or left empty.');
      }

      const duplicate = nextState.parties.some(
        (p) =>
          (cleanPan && p.panVatNo === cleanPan) ||
          p.name.trim().toLowerCase() === name.toLowerCase()
      );
      if (duplicate) {
        throw new Error('Party with matching PAN or name already exists.');
      }

      const rawRole = idx.role >= 0 ? (cols[idx.role] ?? '').trim().toUpperCase() : 'CUSTOMER';
      const role: PartyRole =
        rawRole === 'SUPPLIER' || rawRole === 'VENDOR'
          ? 'SUPPLIER'
          : rawRole === 'BOTH'
            ? 'BOTH'
            : 'CUSTOMER';

      const limitRaw = idx.creditLimitNpr >= 0 ? cols[idx.creditLimitNpr] : '';
      const creditLimitNpr = limitRaw ? Number(limitRaw) : 0;
      if (!Number.isFinite(creditLimitNpr) || creditLimitNpr < 0) {
        throw new Error('Invalid creditLimitNpr.');
      }

      const res = addParty(nextState, {
        name,
        panVatNo: cleanPan,
        isVatRegistered: cleanPan.length === 9,
        role,
        phone: idx.phone >= 0 && cols[idx.phone] ? cols[idx.phone] : '-',
        address: idx.address >= 0 && cols[idx.address] ? cols[idx.address] : 'Nepal',
        creditLimitNpr,
      });
      nextState = res.state;
      importedCount += 1;
    } catch (err) {
      skippedRows.push({
        rowNumber,
        identifier,
        reason: err instanceof Error ? err.message : 'Invalid party row.',
      });
    }
  }

  if (importedCount > 0) {
    const activeBs = adToBs(nextState.company.activeDateAd ?? nowIso.slice(0, 10)).formatted;
    nextState = {
      ...nextState,
      auditLogs: appendAuditLog(nextState.auditLogs, {
        timestampIso: nowIso,
        dateBs: activeBs,
        action: 'BULK_IMPORT',
        entityType: 'PARTY',
        entityRef: `PARTY_CSV_${importedCount}`,
        actor: nextState.company.operatorName,
        summary: `Bulk CSV imported ${importedCount} party contact(s) (${skippedRows.length} skipped)`,
        payloadSnapshot: JSON.stringify({ importedCount, skippedCount: skippedRows.length }),
      }),
    };
  }

  return { state: nextState, importedCount, skippedRows };
}
