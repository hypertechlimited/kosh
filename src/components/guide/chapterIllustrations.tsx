import React from 'react';
import { tx } from '../../core/i18n';
import type { GuideTopicId } from '../../core/navigation';
import type { Language } from '../../core/types';
import {
  C,
  CalendarChip,
  CheckBadge,
  CoinStack,
  DocSheet,
  FONT_MONO,
  LedgerBook,
  LockSeal,
  PlateSequence,
  QrStand,
  ReceiptSlip,
  StatusTag,
  StepConnector,
  StepPanel,
} from './WikiVectorKit';

/**
 * 8 flat, bilingual wikiHow-style 3-step vector plates — one per GuideTopicId.
 * Replaces static raster WebP photos and dark SVG boxes with crisp semantic SVG
 * driven directly by live `tx(language, en, ne)` labels and theme tokens.
 */
export const ChapterIllustration: React.FC<{
  topic: GuideTopicId;
  language: Language;
}> = ({ topic, language }) => {
  switch (topic) {
    case 'start':
      return (
        <PlateSequence
          title={tx(language, 'Set up shop profile, fiscal year, and opening balances', 'पसल विवरण, आर्थिक वर्ष र सुरु मौज्दात सेटअप')}
        >
          <StepPanel index={0} stepNum="1" caption={tx(language, 'Enter PAN & VAT', 'PAN/VAT भर्नुहोस्')}>
            <DocSheet x={12} y={6} w={74} h={80} label="PAN" lines={3} />
            <StatusTag x={94} y={18} w={74} label="9 DIGITS" tone="teal" />
            <StatusTag x={94} y={46} w={74} label="VAT 13%" tone="emerald" />
            <CheckBadge cx={158} cy={78} r={8} />
          </StepPanel>
          <StepConnector afterIndex={0} />
          <StepPanel index={1} stepNum="2" caption={tx(language, 'Pick BS Fiscal Year', 'आर्थिक वर्ष छान्नुहोस्')}>
            <CalendarChip x={18} y={16} top="SHRAWAN" value="01" />
            <path d="M84 44 L98 44 M93 39 L98 44 L93 49" fill="none" stroke={C.strokeStrong} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
            <CalendarChip x={106} y={16} top="ASHADH" value="32" />
            <StatusTag x={30} y={76} w={120} label="2082/83 BS" tone="teal" />
          </StepPanel>
          <StepConnector afterIndex={1} />
          <StepPanel index={2} stepNum="3" caption={tx(language, 'Opening Dr = Cr', 'सुरु Dr = Cr')} tone="emerald">
            <LedgerBook x={33} y={6} leftLabel="Dr" rightLabel="Cr" />
            <StatusTag x={33} y={84} w={114} label={tx(language, 'BALANCED', 'मिलेको')} tone="emerald" />
          </StepPanel>
        </PlateSequence>
      );

    case 'sales':
      return (
        <PlateSequence
          title={tx(language, 'Create a VAT invoice, print thermal bill, and auto-post ledger', 'भ्याट बिल बनाउनुहोस्, प्रिन्ट गर्नुहोस् र लेजर मिलान गर्नुहोस्')}
        >
          <StepPanel index={0} stepNum="1" caption={tx(language, 'Scan or Pick Item', 'सामान छान्नुहोस्')}>
            <rect x={12} y={8} width={156} height={24} rx={5} fill={C.canvas} stroke={C.stroke} strokeWidth={1.2} />
            <rect x={20} y={16} width={76} height={7} rx={2} fill={C.stroke} />
            <StatusTag x={112} y={10} w={50} label="13%" tone="teal" />
            <rect x={12} y={40} width={156} height={22} rx={5} fill={C.white} stroke={C.line} strokeWidth={1.2} />
            <rect x={20} y={48} width={60} height={6} rx={2} fill={C.muted} />
            <text x={158} y={55} textAnchor="end" fontSize={9.5} fontWeight={700} fill={C.ink} style={{ fontFamily: FONT_MONO }}>
              1,000
            </text>
            <text x={158} y={80} textAnchor="end" fontSize={9.5} fontWeight={700} fill={C.teal} style={{ fontFamily: FONT_MONO }}>
              + VAT 130
            </text>
          </StepPanel>
          <StepConnector afterIndex={0} />
          <StepPanel index={1} stepNum="2" caption={tx(language, 'Issue Tax Bill', 'कर बिजक जारी')}>
            <ReceiptSlip x={20} y={4} w={66} h={84} title="TAX BILL" total="1,130" />
            <StatusTag x={98} y={18} w={72} label="A4 / 80mm" tone="teal" />
            <StatusTag x={98} y={44} w={72} label="CBMS Q" tone="amber" />
            <CheckBadge cx={134} cy={76} r={9} />
          </StepPanel>
          <StepConnector afterIndex={1} />
          <StepPanel index={2} stepNum="3" caption={tx(language, 'Auto Ledger Post', 'स्वतः लेजर पोस्ट')} tone="emerald">
            <LedgerBook x={33} y={6} leftLabel="Cash/AR" rightLabel="Rev+VAT" />
            <StatusTag x={24} y={84} w={132} label="Dr 1,130 = Cr 1,130" tone="emerald" />
          </StepPanel>
        </PlateSequence>
      );

    case 'inventory':
      return (
        <PlateSequence
          title={tx(language, 'Track batches with FEFO expiry and weighted average cost', 'FEFO म्याद र औसत लागत सहित मौज्दात व्यवस्थापन')}
        >
          <StepPanel index={0} stepNum="1" caption={tx(language, 'Add Stock Batch', 'ब्याच थप्नुहोस्')}>
            <rect x={14} y={14} width={72} height={42} rx={5} fill={C.tealSoft} stroke={C.tealBorder} strokeWidth={1.3} />
            <text x={50} y={32} textAnchor="middle" fontSize={9.5} fontWeight={700} fill={C.teal} style={{ fontFamily: FONT_MONO }}>
              BATCH A
            </text>
            <text x={50} y={46} textAnchor="middle" fontSize={8.5} fill={C.inkSub} style={{ fontFamily: FONT_MONO }}>
              EXP 08/83
            </text>
            <rect x={96} y={24} width={72} height={42} rx={5} fill={C.canvas} stroke={C.stroke} strokeWidth={1.3} />
            <text x={132} y={42} textAnchor="middle" fontSize={9.5} fontWeight={700} fill={C.inkSub} style={{ fontFamily: FONT_MONO }}>
              BATCH B
            </text>
            <text x={132} y={56} textAnchor="middle" fontSize={8.5} fill={C.inkMuted} style={{ fontFamily: FONT_MONO }}>
              EXP 12/83
            </text>
            <StatusTag x={30} y={76} w={120} label="WAC UPDATED" tone="teal" />
          </StepPanel>
          <StepConnector afterIndex={0} />
          <StepPanel index={1} stepNum="2" caption={tx(language, 'FEFO Picks First', 'छिटो म्याद पहिले')} tone="amber">
            <rect x={16} y={14} width={148} height={28} rx={5} fill={C.amberSoft} stroke={C.amberBorder} strokeWidth={1.3} />
            <text x={28} y={32} fontSize={9.5} fontWeight={700} fill={C.amber} style={{ fontFamily: FONT_MONO }}>
              1st: BATCH A
            </text>
            <text x={154} y={32} textAnchor="end" fontSize={8.5} fill={C.amber} style={{ fontFamily: FONT_MONO }}>
              SOON
            </text>
            <rect x={16} y={50} width={148} height={24} rx={5} fill={C.canvas} stroke={C.line} strokeWidth={1.2} />
            <text x={28} y={66} fontSize={9} fill={C.inkMuted} style={{ fontFamily: FONT_MONO }}>
              2nd: BATCH B
            </text>
          </StepPanel>
          <StepConnector afterIndex={1} />
          <StepPanel index={2} stepNum="3" caption={tx(language, 'COGS & Qty Sync', 'लागत र परिमाण')} tone="emerald">
            <CoinStack x={18} y={20} accent={C.emerald} soft={C.emeraldSoft} />
            <DocSheet x={82} y={6} w={74} h={80} label="STOCK" accent={C.emerald} accentSoft={C.emeraldSoft} lines={3} />
            <CheckBadge cx={154} cy={14} r={8.5} />
          </StepPanel>
        </PlateSequence>
      );

    case 'udharo':
      return (
        <PlateSequence
          title={tx(language, 'Record credit sales, monitor aging buckets, and reconcile payments', 'उधारो बिक्री, उमेर वर्गीकरण र भुक्तानी मिलान')}
        >
          <StepPanel index={0} stepNum="1" caption={tx(language, 'Post Credit Bill', 'उधारो बिल लेख्नुहोस्')}>
            <DocSheet x={14} y={6} w={68} h={78} label="UDHARO" lines={3} />
            <StatusTag x={92} y={16} w={76} label="LIMIT OK" tone="teal" />
            <StatusTag x={92} y={44} w={76} label="30 DAYS" tone="amber" />
            <text x={130} y={76} textAnchor="middle" fontSize={9} fontWeight={700} fill={C.inkSub} style={{ fontFamily: FONT_MONO }}>
              DR 1200 AR
            </text>
          </StepPanel>
          <StepConnector afterIndex={0} />
          <StepPanel index={1} stepNum="2" caption={tx(language, 'Watch Aging Bars', 'म्याद निगरानी')} tone="amber">
            {[
              { lbl: '0-30d', w: 96, fill: C.emerald },
              { lbl: '31-60', w: 68, fill: C.amber },
              { lbl: '90+', w: 42, fill: C.rose },
            ].map((bar, i) => (
              <g key={bar.lbl} transform={`translate(14, ${14 + i * 24})`}>
                <text x={0} y={11} fontSize={9} fontWeight={700} fill={C.inkSub} style={{ fontFamily: FONT_MONO }}>
                  {bar.lbl}
                </text>
                <rect x={46} y={3} width={110} height={11} rx={3} fill={C.muted} />
                <rect x={46} y={3} width={bar.w} height={11} rx={3} fill={bar.fill} />
              </g>
            ))}
          </StepPanel>
          <StepConnector afterIndex={1} />
          <StepPanel index={2} stepNum="3" caption={tx(language, 'Collect & Match', 'असुली र मिलान')} tone="emerald">
            <QrStand x={18} y={14} />
            <path d="M74 42 L94 42 M89 37 L94 42 L89 47" fill="none" stroke={C.emerald} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
            <CheckBadge cx={126} cy={36} r={16} />
            <StatusTag x={86} y={66} w={80} label="CLEARED" tone="emerald" />
          </StepPanel>
        </PlateSequence>
      );

    case 'purchases':
      return (
        <PlateSequence
          title={tx(language, 'Log supplier bills, claim input VAT, and withhold TDS', 'खरिद बिल, भ्याट कट्टी र TDS मिलान')}
        >
          <StepPanel index={0} stepNum="1" caption={tx(language, 'Supplier Bill & PAN', 'खरिद बिल र PAN')}>
            <DocSheet x={18} y={6} w={72} h={80} label="PURCHASE" lines={3} />
            <StatusTag x={98} y={18} w={70} label="VAT IN" tone="teal" />
            <StatusTag x={98} y={48} w={70} label="ANNEX 7" tone="amber" />
          </StepPanel>
          <StepConnector afterIndex={0} />
          <StepPanel index={1} stepNum="2" caption={tx(language, 'Split TDS Rate', 'TDS कट्टी छुट्ट्याउनुहोस्')} tone="amber">
            <rect x={14} y={12} width={152} height={24} rx={5} fill={C.white} stroke={C.line} strokeWidth={1.2} />
            <text x={22} y={28} fontSize={9.5} fill={C.inkSub} style={{ fontFamily: FONT_MONO }}>
              {tx(language, 'Service Fee', 'सेवा शुल्क')}
            </text>
            <text x={158} y={28} textAnchor="end" fontSize={9.5} fontWeight={700} fill={C.ink} style={{ fontFamily: FONT_MONO }}>
              10,000
            </text>
            <StatusTag x={14} y={44} w={72} label="1.5% / 15%" tone="amber" />
            <StatusTag x={94} y={44} w={72} label="E-TDS" tone="teal" />
            <text x={90} y={82} textAnchor="middle" fontSize={8.5} fontWeight={600} fill={C.inkMuted} style={{ fontFamily: FONT_MONO }}>
              25th next BS month
            </text>
          </StepPanel>
          <StepConnector afterIndex={1} />
          <StepPanel index={2} stepNum="3" caption={tx(language, 'Deposit Challan', 'भौचर जम्मा')} tone="emerald">
            <CoinStack x={18} y={22} accent={C.emerald} soft={C.emeraldSoft} />
            <DocSheet x={80} y={6} w={76} h={80} label="CHALLAN" accent={C.emerald} accentSoft={C.emeraldSoft} lines={3} />
            <CheckBadge cx={154} cy={14} r={8.5} />
          </StepPanel>
        </PlateSequence>
      );

    case 'payroll_assets':
      return (
        <PlateSequence
          title={tx(language, 'Run SSF payroll and Schedule 2 fixed asset depreciation', 'SSF तलब र अनुसूची २ ह्रासकट्टी')}
        >
          <StepPanel index={0} stepNum="1" caption={tx(language, 'SSF & Slab Tax', 'SSF र आयकर स्ल्याब')}>
            <rect x={14} y={12} width={152} height={24} rx={5} fill={C.tealSoft} stroke={C.tealBorder} strokeWidth={1.2} />
            <text x={24} y={28} fontSize={9.5} fontWeight={700} fill={C.teal} style={{ fontFamily: FONT_MONO }}>
              SSF 11% + 20%
            </text>
            <rect x={14} y={44} width={152} height={24} rx={5} fill={C.white} stroke={C.line} strokeWidth={1.2} />
            <text x={24} y={60} fontSize={9} fontWeight={600} fill={C.inkSub} style={{ fontFamily: FONT_MONO }}>
              {tx(language, 'Monthly Payslip', 'मासिक तलब स्लिप')}
            </text>
            <CheckBadge cx={152} cy={56} r={7.5} />
          </StepPanel>
          <StepConnector afterIndex={0} />
          <StepPanel index={1} stepNum="2" caption={tx(language, 'Schedule 2 Pools', 'अनुसूची २ समूह')} tone="amber">
            {[
              { lbl: 'Pool A', val: '5%' },
              { lbl: 'Pool B', val: '25%' },
              { lbl: 'Pool C/D', val: '20/15%' },
            ].map((p, i) => (
              <g key={p.lbl} transform={`translate(14, ${10 + i * 26})`}>
                <rect x={0} y={0} width={152} height={21} rx={4} fill={C.canvas} stroke={C.line} strokeWidth={1.1} />
                <text x={10} y={14} fontSize={9} fontWeight={700} fill={C.ink} style={{ fontFamily: FONT_MONO }}>
                  {p.lbl}
                </text>
                <text x={142} y={14} textAnchor="end" fontSize={9} fontWeight={700} fill={C.amber} style={{ fontFamily: FONT_MONO }}>
                  {p.val}
                </text>
              </g>
            ))}
          </StepPanel>
          <StepConnector afterIndex={1} />
          <StepPanel index={2} stepNum="3" caption={tx(language, 'Post Expense', 'खर्च प्रविष्टि')} tone="emerald">
            <LedgerBook x={33} y={6} leftLabel="Dep Exp" rightLabel="Acc Dep" />
            <StatusTag x={24} y={84} w={132} label="AUTO JOURNAL" tone="emerald" />
          </StepPanel>
        </PlateSequence>
      );

    case 'reports':
      return (
        <PlateSequence
          title={tx(language, 'Verify Trial Balance, review P&L, and export IRD VAT Annexes', 'सन्तुलन परीक्षण, नाफा-नोक्सान र भ्याट अनुसूची')}
        >
          <StepPanel index={0} stepNum="1" caption={tx(language, 'Trial Balance = 0', 'सन्तुलन परीक्षण')}>
            <LedgerBook x={33} y={6} leftLabel="Σ Dr" rightLabel="Σ Cr" />
            <StatusTag x={33} y={84} w={114} label="DIFF: 0.00" tone="emerald" />
          </StepPanel>
          <StepConnector afterIndex={0} />
          <StepPanel index={1} stepNum="2" caption={tx(language, 'Check P&L & BS', 'नाफा-नोक्सान र वासलात')}>
            <rect x={18} y={60} width={28} height={22} rx={3} fill={C.tealBorder} />
            <rect x={56} y={40} width={28} height={42} rx={3} fill={C.teal} />
            <rect x={94} y={24} width={28} height={58} rx={3} fill={C.emerald} />
            <line x1={12} y1={82} x2={166} y2={82} stroke={C.stroke} strokeWidth={1.3} />
            <CheckBadge cx={148} cy={36} r={11} />
          </StepPanel>
          <StepConnector afterIndex={1} />
          <StepPanel index={2} stepNum="3" caption={tx(language, 'Export Annex 5/7', 'अनुसूची ५/७ निर्यात')} tone="emerald">
            <DocSheet x={16} y={6} w={68} h={80} label="CSV" accent={C.teal} accentSoft={C.tealSoft} lines={3} />
            <DocSheet x={94} y={6} w={68} h={80} label="XLSX" accent={C.emerald} accentSoft={C.emeraldSoft} lines={3} />
          </StepPanel>
        </PlateSequence>
      );

    case 'safety':
    default:
      return (
        <PlateSequence
          title={tx(language, 'Save encrypted backups, lock periods, and verify audit chain', 'ब्याकअप सुरक्षित, अवधि लक र अडिट जाँच')}
        >
          <StepPanel index={0} stepNum="1" caption={tx(language, 'Save Backup File', 'ब्याकअप फाइल सेभ')}>
            <DocSheet x={16} y={6} w={70} h={80} label="BACKUP" lines={3} />
            <StatusTag x={94} y={20} w={74} label="AES-GCM" tone="teal" />
            <StatusTag x={94} y={48} w={74} label="OFFLINE" tone="emerald" />
          </StepPanel>
          <StepConnector afterIndex={0} />
          <StepPanel index={1} stepNum="2" caption={tx(language, 'Lock Closed Month', 'महिना लक गर्नुहोस्')} tone="emerald">
            <LockSeal x={66} y={12} locked />
            <StatusTag x={26} y={70} w={128} label={tx(language, 'NO SILENT EDITS', 'सम्पादन रोकियो')} tone="emerald" />
          </StepPanel>
          <StepConnector afterIndex={1} />
          <StepPanel index={2} stepNum="3" caption={tx(language, 'Verify Hash Chain', 'ह्यास चेन जाँच')} tone="emerald">
            {[0, 1, 2].map((i) => (
              <g key={i} transform={`translate(${12 + i * 56}, 26)`}>
                <rect x={0} y={0} width={44} height={32} rx={5} fill={C.white} stroke={C.emerald} strokeWidth={1.3} />
                <text x={22} y={19} textAnchor="middle" fontSize={8.5} fontWeight={700} fill={C.emerald} style={{ fontFamily: FONT_MONO }}>
                  #{i + 1}
                </text>
                {i < 2 && (
                  <path d="M44 16 L56 16" stroke={C.emerald} strokeWidth={1.5} strokeLinecap="round" />
                )}
              </g>
            ))}
            <StatusTag x={30} y={72} w={120} label="CHAIN VALID" tone="emerald" />
          </StepPanel>
        </PlateSequence>
      );
  }
};
