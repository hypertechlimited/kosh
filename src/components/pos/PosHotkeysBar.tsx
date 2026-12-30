import React, { useState } from 'react';
import { Keyboard, Minus, Pause, Plus, RotateCcw, Search } from 'lucide-react';
import { tx } from '../../core/i18n';
import {
  DEFAULT_POS_HOTKEYS,
  eventToHotkeyBinding,
  POS_HOTKEY_META,
  resolvePosHotkeys,
  validatePosHotkeys,
} from '../../core/posHotkeys';
import type { Language, PosHotkeyAction, PosHotkeyConfig, TaxInvoice } from '../../core/types';
import { Button, Modal } from '../ui';

interface PosHotkeysBarProps {
  language: Language;
  savedHotkeys?: PosHotkeyConfig | undefined;
  paymentMode: TaxInvoice['paymentMode'];
  hasCartItems: boolean;
  onFocusLookup: () => void;
  onQtyStep: (delta: number) => void;
  onSelectPaymentMode: (mode: TaxInvoice['paymentMode']) => void;
  onParkCart?: (() => void) | undefined;
  onSaveHotkeys?: ((config: PosHotkeyConfig) => void) | undefined;
}

export const PosHotkeysBar: React.FC<PosHotkeysBarProps> = ({
  language,
  savedHotkeys,
  paymentMode,
  hasCartItems,
  onFocusLookup,
  onQtyStep,
  onSelectPaymentMode,
  onParkCart,
  onSaveHotkeys,
}) => {
  const hotkeys = resolvePosHotkeys(savedHotkeys);
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<PosHotkeyConfig>(hotkeys);
  const [recordingAction, setRecordingAction] = useState<PosHotkeyAction | null>(null);
  const [error, setError] = useState('');

  const openModal = () => {
    setDraft(resolvePosHotkeys(savedHotkeys));
    setRecordingAction(null);
    setError('');
    setModalOpen(true);
  };

  const handleRecordKey = (e: React.KeyboardEvent<HTMLButtonElement>, action: PosHotkeyAction) => {
    if (recordingAction !== action) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      setRecordingAction(null);
      return;
    }
    const combo = eventToHotkeyBinding(e);
    if (!combo) return;
    setDraft((prev) => ({ ...prev, [action]: combo }));
    setRecordingAction(null);
    setError('');
  };

  const handleSave = () => {
    const check = validatePosHotkeys(draft);
    if (!check.valid) {
      setError(check.errors[0] ?? tx(language, 'Resolve hotkey conflicts first.', 'दोहोरिएका कुञ्जी मिलाउनुहोस्।'));
      return;
    }
    onSaveHotkeys?.(draft);
    setModalOpen(false);
  };

  const chipBase =
    'inline-flex items-center gap-1 min-h-8 px-2 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap active:scale-[0.98] disabled:opacity-40';
  const kbdClass =
    'hidden sm:inline px-1 py-0.5 text-xs font-mono leading-none rounded bg-surface-muted border border-border-hairline text-ink-muted';

  const tenderBtn = (mode: TaxInvoice['paymentMode'], label: string, keyLabel: string) => {
    const active = paymentMode === mode;
    return (
      <button
        type="button"
        onClick={() => onSelectPaymentMode(mode)}
        className={`${chipBase} ${
          active
            ? 'bg-emerald-700 text-white border-emerald-700 dark:bg-emerald-600 dark:border-emerald-600'
            : 'bg-surface-panel text-ink-secondary border-border-hairline hover:bg-surface-muted hover:text-ink-primary'
        }`}
      >
        <span>{label}</span>
        <span
          className={`hidden sm:inline px-1 py-0.5 text-xs font-mono leading-none rounded border ${
            active
              ? 'bg-emerald-800/70 border-emerald-500 text-emerald-50'
              : 'bg-surface-muted border-border-hairline text-ink-muted'
          }`}
        >
          {keyLabel}
        </span>
      </button>
    );
  };

  return (
    <>
      <div
        role="toolbar"
        aria-label={tx(language, 'POS quick touch and keyboard hotkeys', 'POS छिटो टच र किबोर्ड सर्टकट')}
        className="flex flex-wrap items-center gap-1.5 p-2 rounded-md bg-surface-muted border border-border-hairline"
      >
        <button
          type="button"
          onClick={onFocusLookup}
          className={`${chipBase} bg-surface-panel text-ink-secondary border-border-hairline hover:bg-surface-panel hover:text-ink-primary`}
        >
          <Search className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{tx(language, 'Lookup', 'खोज')}</span>
          <span className={kbdClass}>{hotkeys.focusLookup}</span>
        </button>

        <button
          type="button"
          disabled={!hasCartItems}
          onClick={() => onQtyStep(-1)}
          aria-label={tx(language, 'Decrease active line quantity', 'परिमाण घटाउनुहोस्')}
          className={`${chipBase} bg-surface-panel text-ink-secondary border-border-hairline hover:text-ink-primary`}
        >
          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
          <span className={kbdClass}>{hotkeys.qtyDecrement}</span>
        </button>

        <button
          type="button"
          disabled={!hasCartItems}
          onClick={() => onQtyStep(1)}
          aria-label={tx(language, 'Increase active line quantity', 'परिमाण बढाउनुहोस्')}
          className={`${chipBase} bg-surface-panel text-ink-secondary border-border-hairline hover:text-ink-primary`}
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span className={kbdClass}>{hotkeys.qtyIncrement}</span>
        </button>

        {tenderBtn('CASH', tx(language, 'Cash', 'नगद'), hotkeys.tenderCash)}
        {tenderBtn('BANK_QR', tx(language, 'QR/Bank', 'QR'), hotkeys.tenderBankQr)}
        {tenderBtn('UDHARO_CREDIT', tx(language, 'Udharo', 'उधारो'), hotkeys.tenderUdharo)}
        {tenderBtn('SPLIT', tx(language, 'Split', 'मिश्रित'), hotkeys.tenderSplit)}

        {onParkCart && (
          <button
            type="button"
            disabled={!hasCartItems}
            onClick={onParkCart}
            className={`${chipBase} bg-surface-panel text-ink-secondary border-border-hairline hover:text-ink-primary`}
          >
            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{tx(language, 'Park', 'होल्ड')}</span>
            <span className={kbdClass}>{hotkeys.parkCart}</span>
          </button>
        )}

        {onSaveHotkeys && (
          <button
            type="button"
            onClick={openModal}
            className={`${chipBase} ml-auto bg-surface-panel text-ink-muted border-border-hairline hover:text-ink-primary`}
            aria-label={tx(language, 'Customize POS hotkeys', 'POS सर्टकट मिलाउनुहोस्')}
          >
            <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden md:inline">{tx(language, 'Keys', 'कुञ्जी')}</span>
          </button>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => {
          setRecordingAction(null);
          setModalOpen(false);
        }}
        title={tx(language, 'Customize POS Keyboard Hotkeys', 'POS किबोर्ड सर्टकट मिलाउनुहोस्')}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-3 text-xs">
          <p className="text-ink-muted">
            {tx(
              language,
              'Click any key button and press your preferred shortcut (e.g. F4, Alt+K, +). Changes save offline to this business workspace.',
              'कुनै पनि बटनमा थिचेर मनपर्ने कुञ्जी दबाउनुहोस् (जस्तै F4, Alt+K, +)। सेटिङ अफलाइन सुरक्षित हुन्छ।'
            )}
          </p>

          {error && (
            <div className="p-2 rounded border border-status-critical-border bg-status-critical-soft text-status-critical">
              {error}
            </div>
          )}

          <div className="divide-y divide-border-hairline border border-border-hairline rounded-md">
            {POS_HOTKEY_META.map((meta) => {
              const isRecording = recordingAction === meta.action;
              return (
                <div
                  key={meta.action}
                  className="px-3 py-2 flex items-center justify-between gap-3"
                >
                  <span className="text-ink-primary font-medium">
                    {language === 'ne' ? meta.labelNe : meta.labelEn}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setRecordingAction(isRecording ? null : meta.action);
                      setError('');
                    }}
                    onKeyDown={(e) => handleRecordKey(e, meta.action)}
                    className={`min-w-24 px-2.5 py-1.5 rounded font-mono text-xs font-semibold border text-center transition-colors ${
                      isRecording
                        ? 'bg-emerald-700 text-white border-emerald-700 ring-2 ring-emerald-400/50'
                        : 'bg-surface-muted text-ink-primary border-border-strong hover:border-emerald-600'
                    }`}
                  >
                    {isRecording ? tx(language, 'Press key…', 'थिच्नुहोस्…') : draft[meta.action]}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => {
                setDraft({ ...DEFAULT_POS_HOTKEYS });
                setRecordingAction(null);
                setError('');
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Reset Defaults', 'डिफल्ट')}
            </Button>
            <div className="flex items-center gap-2">
              <Button type="button" size="xs" variant="secondary" onClick={() => setModalOpen(false)}>
                {tx(language, 'Cancel', 'रद्द')}
              </Button>
              <Button type="button" size="xs" variant="primary" onClick={handleSave}>
                {tx(language, 'Save Hotkeys', 'सेभ गर्नुहोस्')}
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
};
