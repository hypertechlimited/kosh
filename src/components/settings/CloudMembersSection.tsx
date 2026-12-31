import React, { useState } from 'react';
import { Smartphone, Trash2, UserPlus } from 'lucide-react';
import {
  inviteCloudMember,
  pairCloudDevice,
  revokeCloudDevice,
  revokeCloudMember,
  type CloudDeviceItem,
  type CloudMemberItem,
  type CloudRole,
} from '../../core/cloudClient';
import { tx } from '../../core/i18n';
import type { Language } from '../../core/types';
import { Button, SelectField, StatusLabel, TextField } from '../ui';

export interface CloudMembersSectionProps {
  workspaceId: string;
  language: Language;
  role: CloudRole;
  members: CloudMemberItem[];
  devices: CloudDeviceItem[];
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export const CloudMembersSection: React.FC<CloudMembersSectionProps> = ({
  workspaceId,
  language,
  role,
  members,
  devices,
  onRefresh,
  onNotice,
  onError,
}) => {
  const isOwner = role === 'OWNER';
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<CloudRole>('CASHIER');
  const [pendingInviteToken, setPendingInviteToken] = useState<{ email: string; token: string } | null>(null);
  const [deviceLabel, setDeviceLabel] = useState('');
  const [pairedToken, setPairedToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = inviteEmail.trim().toLowerCase();
    if (!targetEmail) return;
    setBusy(true);
    setPendingInviteToken(null);
    try {
      const res = await inviteCloudMember({ workspaceId, email: targetEmail, role: inviteRole });
      if (!res.ok) {
        onError(res.error ?? 'Failed to add member.');
        return;
      }
      setInviteEmail('');
      if (res.data?.inviteToken) {
        setPendingInviteToken({ email: targetEmail, token: res.data.inviteToken });
        onNotice(
          tx(
            language,
            'Invite code created. Share it securely with your staff member to join after they register.',
            'निमन्त्रणा कोड तयार भयो। कर्मचारीले खाता बनाएपछि जोडिन यो कोड पठाउनुहोस्।'
          )
        );
      } else {
        onNotice(tx(language, 'Staff cloud role updated.', 'कर्मचारीको क्लाउड भूमिका अद्यावधिक भयो।'));
      }
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeMember = async (memberId: number) => {
    setBusy(true);
    try {
      const res = await revokeCloudMember(workspaceId, memberId);
      if (!res.ok) {
        onError(res.error ?? 'Failed to revoke member.');
        return;
      }
      onNotice(
        tx(
          language,
          'Member and their paired devices revoked immediately.',
          'सदस्य र तिनका सबै उपकरणको पहुँच तुरुन्त रद्द भयो।'
        )
      );
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handlePairDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await pairCloudDevice(workspaceId, deviceLabel.trim() || 'Counter Device');
      if (!res.ok || !res.data) {
        onError(res.error ?? 'Failed to pair device.');
        return;
      }
      setPairedToken(res.data.deviceToken);
      setDeviceLabel('');
      onNotice(
        tx(
          language,
          'Device paired. Save the one-time token now — it is stored only as a SHA-256 hash.',
          'उपकरण जोडियो। यो टोकन अहिले सुरक्षित राख्नुहोस् — सर्भरमा ह्यास मात्र राखिन्छ।'
        )
      );
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    setBusy(true);
    try {
      const res = await revokeCloudDevice(workspaceId, deviceId);
      if (!res.ok) {
        onError(res.error ?? 'Failed to revoke device.');
        return;
      }
      onNotice(tx(language, 'Device access revoked.', 'उपकरणको पहुँच रद्द भयो।'));
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 pt-4 border-t border-border-hairline text-xs">
      {role !== 'CASHIER' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-semibold text-ink-primary">
              {tx(language, 'Cloud Team & Server-Enforced Roles', 'क्लाउड टोली र भूमिका')}
            </h4>
            <StatusLabel tone="neutral">{members.filter((m) => m.status !== 'REVOKED').length} active</StatusLabel>
          </div>
          {isOwner && (
            <form onSubmit={handleInvite} className="grid sm:grid-cols-[1fr_160px_auto] gap-2 items-end">
              <TextField
                id="cloud-invite-email"
                type="email"
                label={tx(language, 'Staff Email', 'कर्मचारीको इमेल')}
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="staff@example.com"
                disabled={busy}
              />
              <SelectField
                id="cloud-invite-role"
                label={tx(language, 'Role', 'भूमिका')}
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as CloudRole)}
                disabled={busy}
              >
                <option value="ACCOUNTANT">Accountant</option>
                <option value="CASHIER">Cashier</option>
                <option value="AUDITOR">Auditor</option>
                <option value="OWNER">Owner</option>
              </SelectField>
              <Button type="submit" size="sm" variant="secondary" className="h-11" disabled={busy || !inviteEmail.trim()}>
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Grant', 'थप्नुहोस्')}
              </Button>
            </form>
          )}
          {pendingInviteToken && (
            <div className="p-2.5 rounded border bg-status-positive-soft border-status-positive-border space-y-1">
              <p className="font-medium text-status-positive">
                {tx(
                  language,
                  `One-time invite code for ${pendingInviteToken.email} (shown once):`,
                  `${pendingInviteToken.email} का लागि एकपटक मात्र देखिने निमन्त्रणा कोड:`
                )}
              </p>
              <p className="font-mono break-all text-ink-primary">{pendingInviteToken.token}</p>
            </div>
          )}
          <div className="divide-y divide-border-hairline rounded-md border border-border-hairline bg-surface">
            {members.map((m) => (
              <div key={m.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-ink-primary">{m.email}</p>
                  <p className="text-ink-muted">
                    {m.role} · {m.status}
                  </p>
                </div>
                {isOwner && m.status !== 'REVOKED' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void handleRevokeMember(m.id)}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Revoke', 'हटाउनुहोस्')}
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-ink-secondary" aria-hidden="true" />
          <h4 className="font-semibold text-ink-primary">
            {tx(language, 'Paired Counter Devices', 'जोडिएका काउन्टर उपकरण')}
          </h4>
        </div>

        <form onSubmit={handlePairDevice} className="flex flex-col sm:flex-row sm:items-end gap-2">
          <div className="flex-1">
            <TextField
              id="cloud-device-label"
              label={tx(language, 'Device label', 'उपकरणको नाम')}
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
              placeholder={tx(language, 'e.g. Front Counter Tablet', 'उदा. मुख्य काउन्टर ट्याब्लेट')}
              disabled={busy}
            />
          </div>
          <Button type="submit" size="sm" variant="secondary" className="h-11" disabled={busy}>
            <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
            {tx(language, 'Pair Device', 'उपकरण जोड्नुहोस्')}
          </Button>
        </form>

        {pairedToken && (
          <div className="p-2.5 rounded border bg-status-positive-soft border-status-positive-border space-y-1">
            <p className="font-medium text-status-positive">
              {tx(language, 'One-time device token (copy now):', 'एकपटक मात्र देखिने उपकरण टोकन:')}
            </p>
            <p className="font-mono break-all text-ink-primary">{pairedToken}</p>
          </div>
        )}

        {devices.length > 0 && (
          <div className="divide-y divide-border-hairline rounded-md border border-border-hairline bg-surface">
            {devices.map((d) => (
              <div key={d.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-ink-primary">{d.label}</p>
                  <p className="text-ink-muted font-mono">
                    {d.roleSnapshot} · {d.userEmail ?? 'Member'} ·{' '}
                    {d.revokedAtIso
                      ? tx(language, 'Revoked', 'रद्द')
                      : tx(language, 'Active', 'सक्रिय')}
                  </p>
                </div>
                {!d.revokedAtIso && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void handleRevokeDevice(d.id)}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    {tx(language, 'Revoke', 'हटाउनुहोस्')}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
