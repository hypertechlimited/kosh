import React from 'react';
import { formatNpr } from '../../core/bikramSambat';
import { tx } from '../../core/i18n';
import type { CreateInvoiceLineInput } from '../../core/irdEngine';
import { getPaymentChannelMeta } from '../../core/paymentsEngine';
import type {
  InventoryItem,
  KoshLedgerState,
  Language,
  MerchantQrChannel,
  Party,
  PaymentChannel,
} from '../../core/types';
import { DynamicPaymentQr } from '../DynamicPaymentQr';
import { QuickCreatePartyModal } from '../shared/QuickCreatePartyModal';
import { QuickCreateSkuModal, type QuickSkuInput } from '../shared/QuickCreateSkuModal';
import { Modal } from '../ui';

interface InvoiceComposerQuickModalsProps {
  state: KoshLedgerState;
  language: Language;
  showCheckoutQr: boolean;
  onCloseCheckoutQr: () => void;
  paymentChannel: PaymentChannel;
  paymentReferenceId: string;
  liveTotalAmount?: number | undefined;
  quickCustomerOpen: boolean;
  onCloseQuickCustomer: () => void;
  quickSkuOpen: boolean;
  onCloseQuickSku: () => void;
  onAddParty?: ((party: Omit<Party, 'id'>) => Party) | undefined;
  onAddSku?: ((input: QuickSkuInput) => InventoryItem) | undefined;
  onCustomerCreated: (partyId: string) => void;
  lines: CreateInvoiceLineInput[];
  onSetLines: (lines: CreateInvoiceLineInput[]) => void;
}

export const InvoiceComposerQuickModals: React.FC<InvoiceComposerQuickModalsProps> = ({
  state,
  language,
  showCheckoutQr,
  onCloseCheckoutQr,
  paymentChannel,
  paymentReferenceId,
  liveTotalAmount,
  quickCustomerOpen,
  onCloseQuickCustomer,
  quickSkuOpen,
  onCloseQuickSku,
  onAddParty,
  onAddSku,
  onCustomerCreated,
  lines,
  onSetLines,
}) => (
  <>
    <Modal
      open={showCheckoutQr}
      onClose={onCloseCheckoutQr}
      labelledBy="checkout-qr-title"
      title={`${language === 'ne' ? getPaymentChannelMeta(paymentChannel).labelNe : getPaymentChannelMeta(paymentChannel).labelEn} — ${tx(language, 'Merchant QR', 'मर्चेन्ट QR')}`}
      maxWidthClass="max-w-sm"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <DynamicPaymentQr
          baseEmvCoPayload={state.company.merchantEmvCoPayloads?.[paymentChannel as MerchantQrChannel]}
          staticQrImageUrl={state.company.merchantQrImages?.[paymentChannel as MerchantQrChannel]}
          amountNpr={liveTotalAmount}
          referenceLabel={paymentReferenceId.trim() || state.company.panVatNo}
          alt={`${paymentChannel} merchant QR`}
          language={language}
        />
        <div className="text-xs text-ink-secondary space-y-1">
          <p className="font-semibold text-ink-primary">{state.company.legalName}</p>
          {typeof liveTotalAmount === 'number' && (
            <p className="font-mono text-sm font-bold text-emerald-800 dark:text-emerald-300">
              {formatNpr(liveTotalAmount, true, language)}
            </p>
          )}
          <p className="text-xs text-ink-muted">
            {tx(
              language,
              'Ask customer to scan & pay, then enter their PRN/Txn ID above. Verification remains manual or via bank CSV import.',
              'ग्राहकलाई स्क्यान गरी भुक्तानी गर्न लगाएर माथि PRN/कारोबार नं. राख्नुहोस्। प्रमाणिकरण म्यानुअल वा CSV मार्फत हुन्छ।'
            )}
          </p>
        </div>
      </div>
    </Modal>

    {onAddParty && (
      <QuickCreatePartyModal
        open={quickCustomerOpen}
        onClose={onCloseQuickCustomer}
        language={language}
        defaultRole="CUSTOMER"
        onCreateParty={onAddParty}
        onCreated={(created) => onCustomerCreated(created.id)}
      />
    )}

    {onAddSku && (
      <QuickCreateSkuModal
        open={quickSkuOpen}
        onClose={onCloseQuickSku}
        language={language}
        suggestedSku={`SKU-${String(state.inventory.length + 1).padStart(3, '0')}`}
        onCreateSku={onAddSku}
        onCreated={(created) => {
          const newLine: CreateInvoiceLineInput = {
            itemId: created.id,
            itemCode: created.sku,
            description: created.name,
            unit: created.unit,
            quantity: 1,
            unitPrice: created.sellingPrice,
            discountAmount: 0,
            isVatExempt: created.isVatExempt,
          };
          const emptyIdx = lines.findIndex((l) => !l.description.trim() && !l.itemId);
          if (emptyIdx >= 0) {
            onSetLines(lines.map((l, i) => (i === emptyIdx ? newLine : l)));
          } else {
            onSetLines([...lines, newLine]);
          }
        }}
      />
    )}
  </>
);
