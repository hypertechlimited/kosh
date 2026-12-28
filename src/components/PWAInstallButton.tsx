import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { tx } from '../core/i18n';
import { Language } from '../core/types';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Button, Modal } from './ui';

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
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={install}
        className="min-h-11 sm:min-h-9 whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        {tx(language, 'Install App', 'एप राख्नुहोस्')}
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-11 sm:min-h-9 whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Install App', 'एप राख्नुहोस्')}
        </Button>

        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          labelledBy="ios-install-title"
          title={tx(language, 'Install Kosh on iPhone / iPad', 'iPhone / iPad मा कोष राख्नुहोस्')}
        >
          <p className="text-xs text-ink-secondary leading-relaxed">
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
