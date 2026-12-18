import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { tx } from '../core/i18n';
import { Language } from '../core/types';
import { usePWAInstall } from '../hooks/usePWAInstall';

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
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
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
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          {tx(language, 'Install App', 'एप राख्नुहोस्')}
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-sm rounded-lg bg-white border border-slate-200 p-6 space-y-3">
              <h3 className="text-base font-semibold text-slate-900">
                {tx(language, 'Install Kosh on iPhone / iPad', 'iPhone / iPad मा कोष राख्नुहोस्')}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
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
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 text-xs font-medium text-slate-800 bg-slate-100 rounded-md hover:bg-slate-200"
              >
                {tx(language, 'Close', 'बन्द गर्नुहोस्')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
