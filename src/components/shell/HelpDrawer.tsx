import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  Keyboard,
} from 'lucide-react';
import { tx } from '../../core/i18n';
import {
  getShortLinkLabel,
  GuideTopicId,
  SHORT_LINK_REGISTRY,
  ShortLinkSlug,
} from '../../core/navigation';
import {
  canAccessNav,
  canAccessSettingsTab,
  getStaffRoleLabel,
  type SecureSettingsTab,
  type StaffRole,
} from '../../core/security';
import type { Language } from '../../core/types';
import { GLOSSARY_TERMS } from '../../data/glossary';
import { MANUAL_CHAPTERS } from '../../data/manualChapters';
import { Button, SegmentedTabs, TextField } from '../ui';
import { Drawer } from '../ui/Drawer';

export type HelpDrawerTab = 'guides' | 'setup' | 'glossary' | 'links' | 'shortcuts';

export interface HelpSetupCheck {
  id: string;
  labelEn: string;
  labelNe: string;
  ok: boolean;
  detailEn?: string;
  detailNe?: string;
  slug?: ShortLinkSlug;
}

const SETTINGS_TABS = new Set<string>(['profile', 'business', 'print', 'security', 'sync', 'system']);

function canRoleOpenShortLink(role: StaffRole | null | undefined, slug: ShortLinkSlug): boolean {
  const target = SHORT_LINK_REGISTRY[slug];
  if (!target) return false;
  if (!canAccessNav(role, target.section)) return false;
  if (target.section === 'settings' && target.subTab && SETTINGS_TABS.has(target.subTab)) {
    return canAccessSettingsTab(role, target.subTab as SecureSettingsTab);
  }
  return true;
}

export interface HelpDrawerProps {
  open: boolean;
  language: Language;
  shortcuts: { key: string; en: string; ne: string }[];
  activeNav?: string;
  activeStaffRole?: StaffRole | null;
  setupChecks?: HelpSetupCheck[];
  onClose: () => void;
  onOpenChapter: (topic: GuideTopicId) => void;
  onOpenFullArchitecture: (topic?: GuideTopicId) => void;
  onFollowShortLink: (slug: ShortLinkSlug) => void;
}

export const HelpDrawer: React.FC<HelpDrawerProps> = ({
  open,
  language,
  shortcuts,
  activeNav,
  activeStaffRole,
  setupChecks = [],
  onClose,
  onOpenChapter,
  onOpenFullArchitecture,
  onFollowShortLink,
}) => {
  const [tab, setTab] = useState<HelpDrawerTab>('guides');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const q = query.trim().toLowerCase();

  const visibleSetupChecks = useMemo(
    () => setupChecks.filter((check) => !check.slug || canRoleOpenShortLink(activeStaffRole, check.slug)),
    [activeStaffRole, setupChecks]
  );

  const filteredChapters = useMemo(() => {
    if (!q) return MANUAL_CHAPTERS;
    return MANUAL_CHAPTERS.filter(
      (ch) =>
        ch.actionTitleEn.toLowerCase().includes(q) ||
        ch.actionTitleNe.toLowerCase().includes(q) ||
        ch.summaryEn.toLowerCase().includes(q) ||
        ch.summaryNe.toLowerCase().includes(q)
    );
  }, [q]);

  const filteredLinks = useMemo(() => {
    const allowed = Object.values(SHORT_LINK_REGISTRY).filter((item) =>
      canRoleOpenShortLink(activeStaffRole, item.slug)
    );
    if (!q) return allowed;
    return allowed.filter(
      (item) =>
        item.code.toLowerCase().includes(q) ||
        item.labelEn.toLowerCase().includes(q) ||
        item.labelNe.toLowerCase().includes(q)
    );
  }, [activeStaffRole, q]);

  const filteredGlossary = useMemo(() => {
    if (!q) return GLOSSARY_TERMS;
    return GLOSSARY_TERMS.filter(
      (g) =>
        g.term.toLowerCase().includes(q) ||
        g.en.toLowerCase().includes(q) ||
        g.ne.toLowerCase().includes(q)
    );
  }, [q]);

  const passCount = visibleSetupChecks.filter((c) => c.ok).length;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      titleId="help-drawer-title"
      title={tx(language, 'Help, Setup Check & Glossary', 'सहायता, जाँच र शब्दावली')}
      subtitle={
        activeStaffRole
          ? `${getStaffRoleLabel(activeStaffRole, language)}${activeNav ? ` · ${activeNav}` : ''}`
          : tx(language, 'Task walkthroughs, setup check, glossary, and shortcuts', 'गाइड, सेटअप जाँच, शब्दावली र सर्टकट')
      }
      icon={<BookOpen className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" aria-hidden="true" />}
      maxWidthClass="sm:max-w-lg"
      closeLabel={tx(language, 'Close help drawer', 'सहायता मेनु बन्द गर्नुहोस्')}
      headerExtra={
        <>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullArchitecture('start');
            }}
            className="w-full text-left p-3 rounded-lg border border-border-hairline bg-slate-50 dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2 min-w-0">
              <Compass className="w-4 h-4 text-slate-700 dark:text-slate-300 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink-primary">
                  {tx(language, 'Open Architecture & Interactive Walkthrough', 'संरचना र एनिमेटेड डेमो खोल्नुहोस्')}
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
          </button>

          <div className="overflow-x-auto">
            <SegmentedTabs
              value={tab}
              onChange={setTab}
              ariaLabel={tx(language, 'Help sections', 'सहायता खण्डहरू')}
              items={[
                { id: 'guides', label: tx(language, 'Guides', 'गाइड') },
                { id: 'setup', label: `${tx(language, 'Setup', 'जाँच')} ${visibleSetupChecks.length ? `(${passCount}/${visibleSetupChecks.length})` : ''}` },
                { id: 'glossary', label: tx(language, 'Glossary', 'शब्दावली') },
                { id: 'links', label: tx(language, 'Links', 'लिङ्क') },
                { id: 'shortcuts', label: tx(language, 'Keys', 'सर्टकट') },
              ]}
            />
          </div>

          {(tab === 'guides' || tab === 'links' || tab === 'glossary') && (
            <TextField
              id="help-search-input"
              label={tx(language, 'Search', 'खोज्नुहोस्')}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tx(language, 'Filter topics, terms, or links...', 'विषय, शब्द वा लिङ्क खोज्नुहोस्...')}
            />
          )}
        </>
      }
      footer={
        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
          {tx(language, 'Close', 'बन्द गर्नुहोस्')}
        </Button>
      }
    >
      {tab === 'guides' && (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {filteredChapters.map((ch) => {
            const Icon = ch.icon;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  onClose();
                  onOpenChapter(ch.id);
                }}
                className="w-full py-3 text-left flex items-start justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 -mx-2 px-2 rounded-md transition-colors"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 text-ink-secondary mt-0.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink-primary">
                      {ch.order}. {tx(language, ch.actionTitleEn, ch.actionTitleNe)}
                    </p>
                    <p className="text-xs text-ink-secondary mt-0.5 line-clamp-2">
                      {tx(language, ch.summaryEn, ch.summaryNe)}
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-1" aria-hidden="true" />
              </button>
            );
          })}
          {filteredChapters.length === 0 && (
            <p className="py-8 text-center text-xs text-ink-muted">
              {tx(language, 'No matching guides.', 'मिल्दो गाइड फेला परेन।')}
            </p>
          )}
        </div>
      )}

      {tab === 'setup' && (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {visibleSetupChecks.map((check) => (
            <div key={check.id} className="py-3 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                {check.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <p className="font-semibold text-ink-primary">
                    {tx(language, check.labelEn, check.labelNe)}
                  </p>
                  {(check.detailEn || check.detailNe) && (
                    <p className="text-ink-muted mt-0.5">
                      {tx(language, check.detailEn ?? '', check.detailNe ?? '')}
                    </p>
                  )}
                </div>
              </div>
              {!check.ok && check.slug && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onFollowShortLink(check.slug!);
                  }}
                  className="text-ink-primary font-medium underline underline-offset-2 hover:opacity-80 whitespace-nowrap shrink-0"
                >
                  {tx(language, 'Fix', 'सुधार')}
                </button>
              )}
            </div>
          ))}
          {visibleSetupChecks.length === 0 && (
            <p className="py-8 text-center text-xs text-ink-muted">
              {tx(language, 'No role-accessible diagnostics on this screen.', 'यो भूमिकाका लागि यहाँ थप जाँच छैन।')}
            </p>
          )}
        </div>
      )}

      {tab === 'glossary' && (
        <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {filteredGlossary.map((g) => (
            <div key={g.term} className="py-2.5 space-y-0.5">
              <dt className="font-semibold text-ink-primary">{g.term}</dt>
              <dd className="text-ink-secondary">{tx(language, g.en, g.ne)}</dd>
            </div>
          ))}
          {filteredGlossary.length === 0 && (
            <p className="py-8 text-center text-xs text-ink-muted">
              {tx(language, 'No matching terms.', 'मिल्दो शब्द फेला परेन।')}
            </p>
          )}
        </dl>
      )}

      {tab === 'links' && (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {filteredLinks.map((target) => (
            <button
              key={target.slug}
              type="button"
              onClick={() => {
                onClose();
                onFollowShortLink(target.slug);
              }}
              className="w-full py-2.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 -mx-2 px-2 rounded-md transition-colors"
            >
              <div className="min-w-0">
                <p className="text-xs font-medium text-ink-primary truncate">
                  {getShortLinkLabel(target, language)}
                </p>
                <p className="text-xs font-mono text-ink-muted truncate">
                  {target.code}
                </p>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            </button>
          ))}
          {filteredLinks.length === 0 && (
            <p className="py-8 text-center text-xs text-ink-muted">
              {tx(language, 'No matching links.', 'मिल्दो लिङ्क फेला परेन।')}
            </p>
          )}
        </div>
      )}

      {tab === 'shortcuts' && (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {shortcuts.map((s) => (
            <div key={s.key} className="py-3 flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-700 dark:text-slate-300">
                {tx(language, s.en, s.ne)}
              </span>
              <kbd className="px-2 py-1 font-mono text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded shrink-0 whitespace-nowrap">
                {s.key}
              </kbd>
            </div>
          ))}
          <p className="pt-4 text-xs text-ink-muted flex items-center gap-1.5">
            <Keyboard className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {tx(language, 'Shortcuts pause while typing inside inputs.', 'फारममा टाइप गर्दा सर्टकट रोकिन्छ।')}
          </p>
        </div>
      )}
    </Drawer>
  );
};
