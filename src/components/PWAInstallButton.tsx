import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { tx } from '../core/i18n';
import { Language } from '../core/types';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Modal } from './ui';

interface PWAInstallButtonProps {
  language?: Language;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ language = 'en' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        {tx(language, 'Install App', 'एप राख्नुहोस्')}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          {tx(language, 'Install App', 'एप राख्नुहोस्')}
        </button>

        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          labelledBy="ios-install-title"
          title={tx(language, 'Install Kosh on iPhone / iPad', 'iPhone / iPad मा कोष राख्नुहोस्')}
        >
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {language === 'ne' ? (
              <>
                १. Safari मा <strong>Share</strong> आइकन थिच्नुहोस्।<br />
                २. पूर्ण अफलाइन प्रयोगका लागि <strong>Add to Home Screen</strong> छान्नुहोस्।
              </>
            ) : (
              <>
                1. Tap the <strong>Share</strong> icon in Safari.<br />
                2. Select <strong>Add to Home Screen</strong> for full offline access.
              </>
            )}
          </p>
        </Modal>
      </>
    );
  }

  return null;
};
