import React from 'react';
import { Printer } from 'lucide-react';
import { tx } from '../../core/i18n';
import type { GatePass, KoshLedgerState, Language } from '../../core/types';
import { Button, Modal } from '../ui';

export interface GatePassPrintModalProps {
  gatePass: GatePass | null;
  company: KoshLedgerState['company'];
  language: Language;
  onClose: () => void;
}

export const GatePassPrintModal: React.FC<GatePassPrintModalProps> = ({
  gatePass,
  company,
  language,
  onClose,
}) => (
  <Modal
    open={Boolean(gatePass)}
    onClose={onClose}
    labelledBy="gp-print-title"
    title={gatePass ? `${gatePass.gatePassNo} · Gate Pass` : 'Gate Pass'}
  >
    {gatePass && (
      <div className="space-y-3 text-xs">
        <div className="p-3.5 rounded-lg border border-border-hairline bg-surface-muted/40 space-y-1.5 font-mono">
          <p className="font-bold text-ink-primary">{company.legalName}</p>
          <p>PAN: {company.panVatNo}</p>
          <p>Pass: {gatePass.gatePassNo} · {gatePass.dateBs} BS</p>
          <p>Party: {gatePass.partyName}</p>
          <p>Destination: {gatePass.destination}</p>
          <p>Vehicle: {gatePass.vehicleNo || '-'} · Driver: {gatePass.driverName || '-'}</p>
          <p>Type: {gatePass.returnable ? 'RETURNABLE' : 'ONE-WAY'} · Status: {gatePass.status}</p>
          <div className="pt-2 border-t border-border-hairline space-y-1">
            {gatePass.lines.map((l) => (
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
          <Button type="button" variant="primary" size="sm" onClick={onClose}>
            {tx(language, 'Close', 'बन्द')}
          </Button>
        </div>
      </div>
    )}
  </Modal>
);
