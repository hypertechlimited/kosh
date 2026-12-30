import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileDown,
  Plus,
  Printer,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react';
import { formatNpr, resolveActiveDateAd } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import {
  getGodownList,
  getItemGodownStockMap,
  type DispatchTransferVoucherInput,
  type ReceiveTransferVoucherInput,
} from '../../core/irdEngine';
import { parseStrictAmount } from '../../core/money';
import { buildTransferVoucherBinaryPdf, downloadPdfFile } from '../../core/pdfWriter';
import type { KoshLedgerState, Language, StockTransferVoucher } from '../../core/types';
import { ScanModal } from '../ScanModal';
import {
  Button,
  DataTable,
  Modal,
  SelectField,
  StatusLabel,
  TextField,
  type DataTableColumn,
} from '../ui';

export interface TransferVoucherSectionProps {
  state: KoshLedgerState;
  language: Language;
  readOnlyAuditor?: boolean;
  onDispatchTransferVoucher?: (input: DispatchTransferVoucherInput) => StockTransferVoucher | void;
  onReceiveTransferVoucher?: (input: ReceiveTransferVoucherInput) => StockTransferVoucher | void;
  onCancelTransferVoucher?: (voucherId: string, reason?: string) => StockTransferVoucher | void;
}

interface DraftLine {
  itemId: string;
  qty: string;
  batchNo: string;
}

export const TransferVoucherSection: React.FC<TransferVoucherSectionProps> = ({
  state,
  language,
  readOnlyAuditor = false,
  onDispatchTransferVoucher,
  onReceiveTransferVoucher,
  onCancelTransferVoucher,
}) => {
  const godowns = useMemo(() => getGodownList(state), [state]);
  const activeDateAd = resolveActiveDateAd(state.company.activeDateAd);
  const vouchers = useMemo(
    () =>
      [...(state.stockTransferVouchers ?? [])].sort((a, b) =>
        b.dispatchedAtIso.localeCompare(a.dispatchedAtIso)
      ),
    [state.stockTransferVouchers]
  );

  const [fromId, setFromId] = useState(godowns[0]?.id ?? 'MAIN');
  const [toId, setToId] = useState(godowns[1]?.id ?? godowns[0]?.id ?? 'MAIN');
  const [lines, setLines] = useState<DraftLine[]>([
    { itemId: state.inventory[0]?.id ?? '', qty: '1', batchNo: '' },
  ]);
  const [instantReceive, setInstantReceive] = useState(false);
  const [vehicleNo, setVehicleNo] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [scanOpen, setScanOpen] = useState(false);

  const [receiveTarget, setReceiveTarget] = useState<StockTransferVoucher | null>(null);
  const [recvQtys, setRecvQtys] = useState<Record<string, { recv: string; dmg: string }>>({});
  const [recvNote, setRecvNote] = useState('');
  const [recvErr, setRecvErr] = useState('');

  const effectiveFromId = godowns.some((g) => g.id === fromId)
    ? fromId
    : godowns[0]?.id ?? 'MAIN';
  const effectiveToId = godowns.some((g) => g.id === toId)
    ? toId
    : godowns.find((g) => g.id !== effectiveFromId)?.id ?? effectiveFromId;

  const handleDispatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onDispatchTransferVoucher) return;
    setErr('');
    setMsg('');
    try {
      const cleanLines = lines.map((l, idx) => {
        const parsed = parseStrictAmount(l.qty, { allowZero: false, maxDecimals: 4 });
        if (!parsed.ok) {
          throw new Error(`Line ${idx + 1} quantity: ${parsed.error}`);
        }
        if (!l.itemId) throw new Error(`Line ${idx + 1}: select a product SKU.`);
        return {
          itemId: l.itemId,
          qty: parsed.value,
          ...(l.batchNo.trim() ? { batchNo: l.batchNo.trim() } : {}),
        };
      });
      const created = onDispatchTransferVoucher({
        dateAd: activeDateAd,
        fromGodownId: effectiveFromId,
        toGodownId: effectiveToId,
        lines: cleanLines,
        instantReceive,
        ...(vehicleNo.trim() ? { vehicleNo: vehicleNo.trim() } : {}),
        ...(driverName.trim() ? { driverName: driverName.trim() } : {}),
        ...(driverPhone.trim() ? { driverPhone: driverPhone.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setLines([{ itemId: state.inventory[0]?.id ?? '', qty: '1', batchNo: '' }]);
      setVehicleNo('');
      setDriverName('');
      setDriverPhone('');
      setNote('');
      if (created) {
        setMsg(
          tx(
            language,
            `Created ${created.transferNo} (${created.status}).`,
            `${created.transferNo} तयार भयो (${created.status})।`
          )
        );
      }
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to create transfer voucher.');
    }
  };

  const openReceiveModal = (voucher: StockTransferVoucher) => {
    const init: Record<string, { recv: string; dmg: string }> = {};
    voucher.lines.forEach((l) => {
      init[l.id] = { recv: String(l.dispatchedQty), dmg: '0' };
    });
    setRecvQtys(init);
    setRecvNote('');
    setRecvErr('');
    setReceiveTarget(voucher);
  };

  const handleConfirmReceive = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiveTarget || !onReceiveTransferVoucher) return;
    setRecvErr('');
    try {
      const payloadLines = receiveTarget.lines.map((l) => {
        const entry = recvQtys[l.id] ?? { recv: String(l.dispatchedQty), dmg: '0' };
        const pRecv = parseStrictAmount(entry.recv, { allowZero: true, maxDecimals: 4 });
        const pDmg = parseStrictAmount(entry.dmg || '0', { allowZero: true, maxDecimals: 4 });
        if (!pRecv.ok) throw new Error(`${l.sku} received qty: ${pRecv.error}`);
        if (!pDmg.ok) throw new Error(`${l.sku} short/damaged qty: ${pDmg.error}`);
        return {
          lineId: l.id,
          receivedQty: pRecv.value,
          damagedShortQty: pDmg.value,
        };
      });
      onReceiveTransferVoucher({
        voucherId: receiveTarget.id,
        dateAd: activeDateAd,
        lines: payloadLines,
        ...(recvNote.trim() ? { receiveNote: recvNote.trim() } : {}),
      });
      setReceiveTarget(null);
    } catch (error) {
      setRecvErr(error instanceof Error ? error.message : 'Failed to receive transfer voucher.');
    }
  };

  const handlePrintVoucher = async (voucher: StockTransferVoucher) => {
    const { buildTransferVoucherPdfHtml, printSanitizedHtmlReport } = await import(
      '../../core/ledgerPdfExport'
    );
    const html = buildTransferVoucherPdfHtml({
      company: state.company,
      language,
      voucher,
    });
    printSanitizedHtmlReport({
      rawHtml: html,
      title: voucher.transferNo,
      format: 'a4',
    });
  };

  const handleDownloadPdf = (voucher: StockTransferVoucher) => {
    const bytes = buildTransferVoucherBinaryPdf({ company: state.company, voucher });
    downloadPdfFile(`${voucher.transferNo}.pdf`, bytes);
  };

  const handleCameraAddSku = (raw: string): boolean => {
    const q = raw.trim().toLowerCase();
    const matched =
      state.inventory.find((i) => i.barcode && i.barcode.trim().toLowerCase() === q) ??
      state.inventory.find((i) => i.sku.trim().toLowerCase() === q);
    if (!matched) return false;
    setLines((prev) => {
      const emptyIdx = prev.findIndex((l) => !l.itemId);
      if (emptyIdx >= 0) {
        const next = [...prev];
        next[emptyIdx] = { ...next[emptyIdx], itemId: matched.id };
        return next;
      }
      const existingIdx = prev.findIndex((l) => l.itemId === matched.id);
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          qty: String((Number(next[existingIdx].qty) || 0) + 1),
        };
        return next;
      }
      return [...prev, { itemId: matched.id, qty: '1', batchNo: '' }];
    });
    return true;
  };

  const columns: DataTableColumn<StockTransferVoucher>[] = [
    {
      key: 'no',
      header: tx(language, 'Voucher & Date', 'भौचर र मिति'),
      primary: true,
      cell: (v) => (
        <div>
          <p className="font-mono font-semibold text-ink-primary">{v.transferNo}</p>
          <p className="text-xs text-ink-muted">
            {v.dateBs} · {v.lines.length} {tx(language, 'line(s)', 'सामान')}
          </p>
        </div>
      ),
    },
    {
      key: 'route',
      header: tx(language, 'Branch Route', 'शाखा मार्ग'),
      cell: (v) => (
        <div className="text-xs">
          <p className="font-medium text-ink-primary">
            {v.fromGodownName} → {v.toGodownName}
          </p>
          {(v.vehicleNo || v.driverName) && (
            <p className="text-ink-muted font-mono">
              {[v.vehicleNo, v.driverName].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: tx(language, 'Status', 'अवस्था'),
      cell: (v) => (
        <StatusLabel
          tone={
            v.status === 'RECEIVED'
              ? 'positive'
              : v.status === 'IN_TRANSIT'
                ? 'caution'
                : v.status === 'PARTIAL_RECEIVED'
                  ? 'caution'
                  : 'critical'
          }
          pulse={v.status === 'IN_TRANSIT'}
          showIcon
        >
          {v.status}
        </StatusLabel>
      ),
    },
    {
      key: 'val',
      header: tx(language, 'Est. Value', 'अनुमानित मूल्य'),
      align: 'right',
      numeric: true,
      cell: (v) => formatNpr(v.totalEstimatedValue, false, language),
    },
    {
      key: 'actions',
      header: tx(language, 'Actions', 'कार्य'),
      align: 'right',
      cell: (v) => (
        <div className="flex flex-wrap items-center justify-end gap-1">
          {v.status === 'IN_TRANSIT' && onReceiveTransferVoucher && !readOnlyAuditor && (
            <Button type="button" size="xs" variant="primary" onClick={() => openReceiveModal(v)}>
              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
              {tx(language, 'Receive', 'बुझ्नुहोस्')}
            </Button>
          )}
          {v.status === 'IN_TRANSIT' && onCancelTransferVoucher && !readOnlyAuditor && (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => onCancelTransferVoucher(v.id, 'Cancelled from branch register')}
              className="text-rose-600 dark:text-rose-400"
            >
              <XCircle className="w-3 h-3" aria-hidden="true" />
              {tx(language, 'Cancel', 'रद्द')}
            </Button>
          )}
          <Button type="button" size="xs" variant="secondary" onClick={() => handleDownloadPdf(v)}>
            <FileDown className="w-3 h-3" aria-hidden="true" />
            PDF
          </Button>
          <Button type="button" size="xs" variant="ghost" onClick={() => void handlePrintVoucher(v)}>
            <Printer className="w-3 h-3" aria-hidden="true" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4 border-t border-border-hairline pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Truck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          <div>
            <h4 className="text-sm font-semibold text-ink-primary">
              {tx(
                language,
                'Multi-Branch Stock Transfer Vouchers (STV)',
                'बहु-शाखा स्टक ट्रान्सफर भौचर (STV)'
              )}
            </h4>
            <p className="text-xs text-ink-muted">
              {tx(
                language,
                'Issue multi-SKU dispatch vouchers with In-Transit tracking, batch preservation, and shrinkage verification.',
                'इन-ट्रान्जिट ट्र्याकिङ, ब्याच संरक्षण र टुटफुट समायोजन सहित बहु-सामान ट्रान्सफर भौचर।'
              )}
            </p>
          </div>
        </div>
      </div>

      {onDispatchTransferVoucher && (
        <form
          onSubmit={handleDispatch}
          className="p-4 border border-border-hairline rounded-md bg-surface-muted/30 space-y-3 text-xs"
        >
          {err && (
            <p role="alert" className="p-2 rounded bg-status-critical-soft border border-status-critical-border text-status-critical">
              {err}
            </p>
          )}
          {msg && (
            <p className="p-2 rounded bg-status-positive-soft border border-status-positive-border text-status-positive">
              {msg}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
            <SelectField
              id="stv-from"
              label={tx(language, 'Source Branch / Godown', 'पठाउने शाखा / गोदाम')}
              value={effectiveFromId}
              disabled={readOnlyAuditor}
              onChange={(e) => setFromId(e.target.value)}
            >
              {godowns.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="stv-to"
              label={tx(language, 'Destination Branch / Godown', 'प्राप्त गर्ने शाखा / गोदाम')}
              value={effectiveToId}
              disabled={readOnlyAuditor}
              onChange={(e) => setToId(e.target.value)}
            >
              {godowns.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </SelectField>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={instantReceive ? 'secondary' : 'subtle'}
                disabled={readOnlyAuditor}
                onClick={() => setInstantReceive((v) => !v)}
              >
                {instantReceive
                  ? tx(language, 'Mode: Instant Handover', 'मोड: तुरुन्तै हस्तान्तरण')
                  : tx(language, 'Mode: Dispatch In-Transit', 'मोड: इन-ट्रान्जिट पठाउने')}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-ink-primary">
                {tx(language, 'Transfer Items', 'पठाउने सामानहरू')}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  disabled={readOnlyAuditor}
                  onClick={() => setScanOpen(true)}
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Scan SKU', 'SKU स्क्यान')}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="subtle"
                  disabled={readOnlyAuditor}
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      { itemId: state.inventory[0]?.id ?? '', qty: '1', batchNo: '' },
                    ])
                  }
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Add Line', 'हरफ थप्नुहोस्')}
                </Button>
              </div>
            </div>

            {lines.map((line, idx) => {
              const selectedItem = state.inventory.find((i) => i.id === line.itemId);
              const stockMap = selectedItem ? getItemGodownStockMap(selectedItem, godowns) : {};
              const availAtSource = stockMap[effectiveFromId] ?? 0;
              const batches = selectedItem?.batches?.filter((b) => b.qty > 0) ?? [];
              return (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-5">
                    <SelectField
                      id={`stv-item-${idx}`}
                      label={tx(language, `SKU #${idx + 1}`, `सामान #${idx + 1}`)}
                      hideLabel={idx > 0}
                      value={line.itemId}
                      disabled={readOnlyAuditor}
                      onChange={(e) => {
                        const next = [...lines];
                        next[idx] = { ...line, itemId: e.target.value, batchNo: '' };
                        setLines(next);
                      }}
                    >
                      {state.inventory.map((item) => {
                        const m = getItemGodownStockMap(item, godowns);
                        return (
                          <option key={item.id} value={item.id}>
                            {item.sku} · {item.name} ({m[effectiveFromId] ?? 0} {item.unit})
                          </option>
                        );
                      })}
                    </SelectField>
                  </div>
                  <div className="sm:col-span-3">
                    <SelectField
                      id={`stv-batch-${idx}`}
                      label={tx(language, 'Batch (Opt.)', 'ब्याच (ऐच्छिक)')}
                      hideLabel={idx > 0}
                      value={line.batchNo}
                      disabled={readOnlyAuditor}
                      onChange={(e) => {
                        const next = [...lines];
                        next[idx] = { ...line, batchNo: e.target.value };
                        setLines(next);
                      }}
                    >
                      <option value="">{tx(language, 'Auto / FEFO', 'स्वत: / FEFO')}</option>
                      {batches.map((b) => (
                        <option key={b.batchNo} value={b.batchNo}>
                          {b.batchNo} ({b.qty})
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  <div className="sm:col-span-3">
                    <TextField
                      id={`stv-qty-${idx}`}
                      label={tx(language, `Qty (Avail: ${availAtSource})`, `परिमाण (${availAtSource})`)}
                      hideLabel={idx > 0}
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={line.qty}
                      disabled={readOnlyAuditor}
                      onChange={(e) => {
                        const next = [...lines];
                        next[idx] = { ...line, qty: e.target.value };
                        setLines(next);
                      }}
                      className="font-mono"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      disabled={readOnlyAuditor || lines.length <= 1}
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove line"
                      className="text-ink-muted hover:text-rose-600 min-h-11"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
            <TextField
              id="stv-veh"
              label={tx(language, 'Vehicle No.', 'सवारी नं.')}
              value={vehicleNo}
              disabled={readOnlyAuditor}
              onChange={(e) => setVehicleNo(e.target.value)}
              placeholder="Ba 2 Kha 1234"
            />
            <TextField
              id="stv-drv"
              label={tx(language, 'Driver / Carrier', 'चालकको नाम')}
              value={driverName}
              disabled={readOnlyAuditor}
              onChange={(e) => setDriverName(e.target.value)}
              placeholder="Ram Gurung"
            />
            <TextField
              id="stv-note"
              label={tx(language, 'Dispatch Note', 'टिप्पणी')}
              value={note}
              disabled={readOnlyAuditor}
              onChange={(e) => setNote(e.target.value)}
              placeholder={tx(language, 'Branch restock', 'शाखा पठाइएको')}
            />
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={readOnlyAuditor || godowns.length < 2 || state.inventory.length === 0}
              className="min-h-11 w-full"
            >
              <Truck className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Issue STV', 'STV जारी गर्नुहोस्')}
            </Button>
          </div>
        </form>
      )}

      <DataTable
        size="xs"
        caption={tx(language, 'Stock Transfer Voucher Register', 'स्टक ट्रान्सफर भौचर दर्ता')}
        rows={vouchers}
        rowKey={(v) => v.id}
        columns={columns}
        emptyTitle={tx(
          language,
          'No Stock Transfer Vouchers issued yet.',
          'अहिलेसम्म कुनै स्टक ट्रान्सफर भौचर जारी भएको छैन।'
        )}
      />

      <Modal
        open={Boolean(receiveTarget)}
        onClose={() => setReceiveTarget(null)}
        size="lg"
        title={
          receiveTarget
            ? `${tx(language, 'Receive & Verify', 'प्राप्त र प्रमाणित')} · ${receiveTarget.transferNo}`
            : ''
        }
      >
        {receiveTarget && (
          <form onSubmit={handleConfirmReceive} className="space-y-3 text-xs">
            <p className="text-ink-secondary">
              {receiveTarget.fromGodownName} → <strong>{receiveTarget.toGodownName}</strong>
            </p>
            {recvErr && (
              <p role="alert" className="p-2 rounded bg-status-critical-soft border border-status-critical-border text-status-critical">
                {recvErr}
              </p>
            )}
            <div className="space-y-2">
              {receiveTarget.lines.map((l) => {
                const cur = recvQtys[l.id] ?? { recv: String(l.dispatchedQty), dmg: '0' };
                return (
                  <div
                    key={l.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded border border-border-hairline items-end"
                  >
                    <div className="sm:col-span-6">
                      <p className="font-semibold text-ink-primary">{l.itemName}</p>
                      <p className="font-mono text-ink-muted">
                        {l.sku} · {tx(language, 'Dispatched', 'पठाइएको')}: {l.dispatchedQty} {l.unit}
                      </p>
                    </div>
                    <div className="sm:col-span-3">
                      <TextField
                        id={`recv-qty-${l.id}`}
                        label={tx(language, 'Good Qty', 'ठीक प्राप्त')}
                        type="number"
                        min="0"
                        step="0.01"
                        value={cur.recv}
                        onChange={(e) =>
                          setRecvQtys((prev) => ({
                            ...prev,
                            [l.id]: { ...cur, recv: e.target.value },
                          }))
                        }
                        className="font-mono"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <TextField
                        id={`dmg-qty-${l.id}`}
                        label={tx(language, 'Short / Damaged', 'कम / क्षति')}
                        type="number"
                        min="0"
                        step="0.01"
                        value={cur.dmg}
                        onChange={(e) =>
                          setRecvQtys((prev) => ({
                            ...prev,
                            [l.id]: { ...cur, dmg: e.target.value },
                          }))
                        }
                        className="font-mono"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <TextField
              id="recv-note"
              label={tx(language, 'Receiving Verification Note', 'प्राप्ति टिप्पणी')}
              value={recvNote}
              onChange={(e) => setRecvNote(e.target.value)}
              placeholder={tx(language, 'Checked & counted by branch storekeeper', 'शाखा स्टोरकिपरद्वारा जाँच गरिएको')}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setReceiveTarget(null)}>
                {tx(language, 'Cancel', 'रद्द')}
              </Button>
              <Button type="submit" size="sm" variant="primary">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Confirm Receipt', 'प्राप्ति पुष्टि गर्नुहोस्')}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <ScanModal
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onDetected={handleCameraAddSku}
        allowContinuous
        language={language}
        title={tx(language, 'Scan SKU for Branch Transfer', 'शाखा ट्रान्सफरको लागि SKU स्क्यान')}
        hint={tx(
          language,
          'Scan any barcode or QR code to add it directly to this transfer voucher.',
          'ट्रान्सफर भौचरमा थप्न बारकोड वा QR स्क्यान गर्नुहोस्।'
        )}
      />
    </div>
  );
};
