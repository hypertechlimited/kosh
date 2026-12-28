import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Radio, RefreshCw } from 'lucide-react';
import { tx } from '../../core/i18n';
import {
  buildTerminalOplogPackets,
  type TerminalOplogPacket,
} from '../../core/plugins/sandboxConnectors';
import { loadServerSyncConfig } from '../../core/serverSync';
import type { KoshLedgerState, Language } from '../../core/types';
import { Button, DataTable, StatusLabel, type DataTableColumn } from '../ui';

export interface SyncStatusMonitorProps {
  state: KoshLedgerState;
  workspaceId: string;
  language: Language;
}

interface ActivePeerRecord {
  peerId: string;
  terminalId: string;
  lastSeenIso: string;
}

interface PeerBroadcastMessage {
  kind: 'HELLO' | 'WELCOME' | 'BYE';
  peerId: string;
  terminalId: string;
  sentAtIso: string;
}

export const SyncStatusMonitor: React.FC<SyncStatusMonitorProps> = ({
  state,
  workspaceId,
  language,
}) => {
  const terminalId = state.company.terminalId?.trim() || 'T1';
  const selfPeerIdRef = useRef<string>(
    `peer-${terminalId}-${Math.random().toString(36).slice(2, 8)}`
  );
  const channelRef = useRef<BroadcastChannel | null>(null);
  const [peers, setPeers] = useState<ActivePeerRecord[]>([]);
  const [broadcastSupported, setBroadcastSupported] = useState(false);

  const syncConfig = useMemo(() => loadServerSyncConfig(workspaceId), [workspaceId]);
  const serverConfigured = Boolean(syncConfig.endpointUrl.trim());

  const packets = useMemo(
    () => buildTerminalOplogPackets(state, workspaceId, serverConfigured, 12),
    [state, workspaceId, serverConfigured]
  );

  const sendBeacon = useCallback(
    (kind: PeerBroadcastMessage['kind']) => {
      const ch = channelRef.current;
      if (!ch) return;
      const msg: PeerBroadcastMessage = {
        kind,
        peerId: selfPeerIdRef.current,
        terminalId,
        sentAtIso: new Date().toISOString(),
      };
      try {
        ch.postMessage(msg);
      } catch {
        // Channel may already be closed during unmount
      }
    },
    [terminalId]
  );

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') {
      setBroadcastSupported(false);
      return;
    }
    setBroadcastSupported(true);
    const channel = new BroadcastChannel(`kosh-peers-${workspaceId}`);
    channelRef.current = channel;
    const selfId = selfPeerIdRef.current;

    const handleMessage = (ev: MessageEvent<PeerBroadcastMessage>) => {
      const data = ev.data;
      if (!data || data.peerId === selfId) return;
      if (data.kind === 'BYE') {
        setPeers((prev) => prev.filter((p) => p.peerId !== data.peerId));
        return;
      }
      setPeers((prev) => {
        const filtered = prev.filter((p) => p.peerId !== data.peerId);
        return [
          {
            peerId: data.peerId,
            terminalId: data.terminalId || 'T?',
            lastSeenIso: data.sentAtIso || new Date().toISOString(),
          },
          ...filtered,
        ];
      });
      if (data.kind === 'HELLO') {
        sendBeacon('WELCOME');
      }
    };

    channel.addEventListener('message', handleMessage);
    sendBeacon('HELLO');

    const handleBeforeUnload = () => {
      sendBeacon('BYE');
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      sendBeacon('BYE');
      channel.removeEventListener('message', handleMessage);
      channel.close();
      channelRef.current = null;
    };
  }, [workspaceId, sendBeacon]);

  const columns: DataTableColumn<TerminalOplogPacket>[] = useMemo(
    () => [
      {
        key: 'seq',
        header: tx(language, 'Seq', 'क्रम'),
        numeric: true,
        primary: true,
        cell: (row) => `#${row.seq}`,
      },
      {
        key: 'terminalId',
        header: tx(language, 'Terminal', 'टर्मिनल'),
        cell: (row) => <span className="font-mono">{row.terminalId}</span>,
      },
      {
        key: 'action',
        header: tx(language, 'Action', 'कार्य'),
        cell: (row) => <span className="font-mono text-ink-primary">{row.action}</span>,
      },
      {
        key: 'entityRef',
        header: tx(language, 'Ref', 'सन्दर्भ'),
        hideOnMobile: true,
        cell: (row) => <span className="font-mono">{row.entityRef}</span>,
      },
      {
        key: 'dateBs',
        header: tx(language, 'Date (BS)', 'मिति (वि.सं.)'),
        numeric: true,
        cell: (row) => row.dateBs,
      },
      {
        key: 'hashPrefix',
        header: tx(language, 'Hash', 'ह्यास'),
        hideOnMobile: true,
        cell: (row) => <span className="font-mono text-ink-muted">{row.hashPrefix}</span>,
      },
      {
        key: 'transportState',
        header: tx(language, 'State', 'स्थिति'),
        cell: (row) => (
          <StatusLabel
            tone={row.transportState === 'COMPANION_READY' ? 'positive' : 'neutral'}
            showIcon={false}
          >
            {row.transportState === 'COMPANION_READY'
              ? tx(language, 'Companion Ready', 'सर्भर तयार')
              : tx(language, 'Local Committed', 'स्थानीय सेभ')}
          </StatusLabel>
        ),
      },
    ],
    [language]
  );

  return (
    <div className="pt-5 border-t border-border-hairline space-y-4 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Radio className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <h4 className="text-sm font-semibold text-ink-primary">
              {tx(language, 'Multi-Terminal Oplog & Peer Monitor', 'मल्टि-टर्मिनल अपलग र पियर मनिटर')}
            </h4>
            <StatusLabel tone={serverConfigured ? 'positive' : 'neutral'} showIcon={false}>
              {serverConfigured
                ? tx(language, 'Companion Configured', 'सर्भर जडित')
                : tx(language, 'Local-Only', 'स्थानीय मात्र')}
            </StatusLabel>
          </div>
          <p className="text-ink-muted">
            {tx(
              language,
              `Active terminal: ${terminalId} · Workspace: ${workspaceId}. Peers are discovered live across open browser tabs via BroadcastChannel.`,
              `सक्रिय टर्मिनल: ${terminalId} · कार्यक्षेत्र: ${workspaceId}। उही ब्राउजरमा खुलेका ट्याबहरू BroadcastChannel मार्फत वास्तविक रूपमा देखिन्छन्।`
            )}
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          disabled={!broadcastSupported}
          onClick={() => sendBeacon('HELLO')}
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          {tx(language, 'Ping Peers', 'पियर खोज्नुहोस्')}
        </Button>
      </div>

      <div className="p-3 bg-surface-muted border border-border-hairline rounded-md space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-ink-primary">
            {tx(language, 'Active Workspace Peers (Sibling Tabs)', 'सक्रिय कार्यक्षेत्र पियरहरू')}
          </span>
          <span className="font-mono text-ink-muted">{peers.length}</span>
        </div>
        {peers.length === 0 ? (
          <p className="text-ink-muted">
            {broadcastSupported
              ? tx(
                  language,
                  'No other active tabs detected in this workspace. Open this workspace in another tab to see live peer discovery.',
                  'यो कार्यक्षेत्रमा अरू खुला ट्याब भेटिएनन्। वास्तविक पियर हेर्न अर्को ट्याबमा यही कार्यक्षेत्र खोल्नुहोस्।'
                )
              : tx(
                  language,
                  'BroadcastChannel is unavailable in this browser.',
                  'यो ब्राउजरमा BroadcastChannel उपलब्ध छैन।'
                )}
          </p>
        ) : (
          <div className="divide-y divide-border-hairline">
            {peers.map((peer) => (
              <div key={peer.peerId} className="py-1.5 flex items-center justify-between gap-2">
                <span className="font-mono text-ink-primary">
                  {peer.terminalId} · {peer.peerId}
                </span>
                <span className="font-mono text-ink-muted">
                  {peer.lastSeenIso.slice(11, 19)} UTC
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-ink-primary">
            {tx(language, 'Derived Terminal Oplog Packets', 'पछिल्ला टर्मिनल अपलग प्याकेटहरू')}
          </span>
          <span className="font-mono text-ink-muted">
            {packets.length} / {state.auditLogs.length}
          </span>
        </div>
        <div className="border border-border-hairline rounded-md overflow-hidden">
          <DataTable
            columns={columns}
            rows={packets}
            rowKey={(row) => row.id}
            size="xs"
            caption={tx(language, 'Recent terminal oplog packets', 'पछिल्ला टर्मिनल अपलग प्याकेटहरू')}
            emptyTitle={tx(language, 'No oplog packets yet', 'अहिलेसम्म अपलग प्याकेट छैन')}
            emptyDescription={tx(
              language,
              'Audit entries posted in this workspace appear here automatically.',
              'यस कार्यक्षेत्रमा गरिएका कारोबारहरू यहाँ स्वतः देखिन्छन्।'
            )}
          />
        </div>
      </div>
    </div>
  );
};
