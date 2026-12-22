import React from 'react';
import { Keyboard } from 'lucide-react';
import { tx } from '../../core/i18n';
import { Language } from '../../core/types';
import { Button, Modal } from '../ui';

export interface ShortcutEntry {
  key: string;
  en: string;
  ne: string;
}

export interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  titleLabel: string;
  language: Language;
  shortcuts: readonly ShortcutEntry[];
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  open,
  onClose,
  titleLabel,
  language,
  shortcuts,
}) => {
  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="shortcuts-title"
      title={
        <span className="flex items-center gap-2">
          <Keyboard className="w-4 h-4 text-teal-700" aria-hidden="true" />
          {titleLabel}
        </span>
      }
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          {tx(language, 'Close', 'बन्द गर्नुहोस्')}
        </Button>
      }
    >
      <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
        {shortcuts.map((item) => (
          <div key={item.key} className="py-2.5 flex items-center justify-between gap-4">
            <span className="text-slate-700 dark:text-slate-300">{tx(language, item.en, item.ne)}</span>
            <kbd className="px-2 py-0.5 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded">
              {item.key}
            </kbd>
          </div>
        ))}
      </div>
    </Modal>
  );
};
