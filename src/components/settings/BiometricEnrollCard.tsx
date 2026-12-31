import React, { useEffect, useState } from 'react';
import { Fingerprint, ShieldCheck, Trash2 } from 'lucide-react';
import {
  authenticateBiometricForDek,
  biometricDekSlotId,
  detectBiometricCapabilities,
  enrollBiometricCredential,
  loadBiometricCredentials,
  removeBiometricCredential,
  type BiometricCapabilities,
  type BiometricCredentialRecord,
} from '../../core/biometricVault';
import { tx } from '../../core/i18n';
import type { Language } from '../../core/types';
import {
  getActiveWorkspaceId,
  removeUserDekSlot,
  wrapActiveDekForUser,
} from '../../storage/koshStore';
import { Button, StatusLabel, TextField } from '../ui';

export interface BiometricEnrollCardProps {
  language: Language;
  userId: string;
  userName: string;
  canManage: boolean;
  onAudit?: (summary: string, meta?: Record<string, unknown>) => void;
}

export const BiometricEnrollCard: React.FC<BiometricEnrollCardProps> = ({
  language,
  userId,
  userName,
  canManage,
  onAudit,
}) => {
  const wsId = getActiveWorkspaceId();
  const [caps, setCaps] = useState<BiometricCapabilities | null>(null);
  const [creds, setCreds] = useState<BiometricCredentialRecord[]>(() =>
    loadBiometricCredentials(wsId)
  );
  const [label, setLabel] = useState(() => `${userName} Device`);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void detectBiometricCapabilities().then((res) => {
      if (active) setCaps(res);
    });
    return () => {
      active = false;
    };
  }, []);

  const userCred = creds.find((c) => c.userId === userId) ?? null;

  const handleEnroll = async () => {
    setBusy(true);
    setMsg(null);
    setErrMsg(null);
    try {
      const enrolled = await enrollBiometricCredential({
        workspaceId: wsId,
        userId,
        userName,
        label: label.trim() || `${userName} Device`,
      });
      if (!enrolled.ok) {
        setErrMsg(enrolled.error.message);
        return;
      }

      let secret = enrolled.value.prfSecretBase64;
      if (!secret) {
        const asserted = await authenticateBiometricForDek({ record: enrolled.value.record });
        if (!asserted.ok) {
          removeBiometricCredential(wsId, userId);
          setErrMsg(asserted.error.message);
          return;
        }
        secret = asserted.value.prfSecretBase64;
      }

      const wrapped = await wrapActiveDekForUser({
        workspaceId: wsId,
        userId: biometricDekSlotId(userId),
        secret,
      });
      if (!wrapped) {
        removeBiometricCredential(wsId, userId);
        setErrMsg(
          tx(
            language,
            'Unlock this workspace with your PIN first so the encryption key can be wrapped.',
            'इन्क्रिप्सन कि सुरक्षित गर्न पहिले पिनबाट कार्यक्षेत्र खोल्नुहोस्।'
          )
        );
        return;
      }

      setCreds(loadBiometricCredentials(wsId));
      onAudit?.(`Enrolled WebAuthn PRF biometric for ${userName}`, {
        userId,
        label: enrolled.value.record.label,
      });
      setMsg(
        tx(
          language,
          'Face / Fingerprint hardware unlock enabled. PIN and Recovery Key remain active as backup.',
          'फेस / फिंगरप्रिन्ट अनलक सक्रिय भयो। पिन र रिकभरी कि ब्याकअपको रूपमा कायम छन्।'
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = (targetUserId: string) => {
    removeBiometricCredential(wsId, targetUserId);
    removeUserDekSlot(wsId, biometricDekSlotId(targetUserId));
    setCreds(loadBiometricCredentials(wsId));
    onAudit?.(`Revoked biometric unlock for ${targetUserId}`, { userId: targetUserId });
    setMsg(
      tx(language, 'Biometric unlock removed for this device.', 'यस उपकरणको बायोमेट्रिक अनलक हटाइयो।')
    );
  };

  return (
    <div className="pt-4 border-t border-border-hairline space-y-3 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <Fingerprint className="w-4 h-4 text-ink-secondary mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <h4 className="font-semibold text-ink-primary">
              {tx(language, 'Face Unlock & Fingerprint (WebAuthn PRF)', 'फेस अनलक र फिंगरप्रिन्ट (WebAuthn PRF)')}
            </h4>
            <p className="text-ink-muted mt-0.5">
              {tx(
                language,
                'Matches strictly inside this device hardware chip and wraps the encrypted workspace DEK. No biometric image ever leaves the device.',
                'बायोमेट्रिक जाँच उपकरणकै हार्डवेयर चिपमा हुन्छ र इन्क्रिप्टेड कि सुरक्षित राख्छ। कुनै फोटो वा छाप बाहिर जाँदैन।'
              )}
            </p>
          </div>
        </div>
        {userCred ? (
          <StatusLabel tone="positive">{tx(language, 'PRF Hardware-Bound', 'PRF सुरक्षित')}</StatusLabel>
        ) : caps?.supported ? (
          <StatusLabel tone="neutral">{tx(language, 'Available', 'उपलब्ध')}</StatusLabel>
        ) : (
          <StatusLabel tone="caution">{tx(language, 'PIN Fallback Only', 'पिन मात्र उपलब्ध')}</StatusLabel>
        )}
      </div>

      {msg && (
        <p className="p-2.5 rounded border bg-status-positive-soft border-status-positive-border text-status-positive" role="status">
          {msg}
        </p>
      )}
      {errMsg && (
        <p className="p-2.5 rounded border bg-status-critical-soft border-status-critical-border text-status-critical" role="alert">
          {errMsg}
        </p>
      )}

      {userCred ? (
        <div className="p-3 rounded-md border border-border-hairline bg-surface-muted flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="font-medium text-ink-primary flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-status-positive" aria-hidden="true" />
              {userCred.label}
            </p>
            <p className="text-ink-muted font-mono">
              {userCred.rpId} · {userCred.createdAtIso.slice(0, 10)}
            </p>
          </div>
          {canManage && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => handleRevoke(userCred.userId)}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              {tx(language, 'Revoke', 'हटाउनुहोस्')}
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-end gap-2">
          <div className="flex-1">
            <TextField
              id="bio-device-label"
              label={tx(language, 'Device label', 'उपकरणको नाम')}
              value={label}
              disabled={!canManage || !caps?.supported || busy}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={tx(language, 'e.g. Owner Phone', 'उदा. मालिकको फोन')}
            />
          </div>
          <Button
            size="sm"
            variant="secondary"
            className="h-11 whitespace-nowrap"
            disabled={!canManage || !caps?.supported || busy}
            onClick={() => void handleEnroll()}
          >
            <Fingerprint className="w-3.5 h-3.5" aria-hidden="true" />
            {busy
              ? tx(language, 'Enrolling...', 'जोडिँदैछ...')
              : tx(language, 'Enable Face / Fingerprint', 'फेस / फिंगरप्रिन्ट जोड्नुहोस्')}
          </Button>
        </div>
      )}

      {caps && !caps.supported && (
        <p className="text-ink-muted">
          {caps.reason === 'BLOCKED_IFRAME'
            ? tx(
                language,
                'Embedded preview blocks WebAuthn. Open Kosh directly over HTTPS or as an installed PWA to enroll biometrics.',
                'इम्बेडेड फ्रेममा बायोमेट्रिक रोकिन्छ। HTTPS वा इन्स्टल गरिएको PWA बाट खोलेर जोड्नुहोस्।'
              )
            : tx(
                language,
                'PIN unlock and Owner Recovery Key remain fully active on this browser.',
                'यस ब्राउजरमा पिन र रिकभरी कि पूर्ण रूपमा सक्रिय छन्।'
              )}
        </p>
      )}
    </div>
  );
};
