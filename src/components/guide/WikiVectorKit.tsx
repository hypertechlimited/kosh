import React from 'react';

/**
 * Reusable flat, semantic wikiHow-style SVG illustration primitives for Kosh.
 * Every color resolves via Tailwind CSS custom properties (`var(--color-*)`) —
 * zero raw hex literals, zero dark gradients, crisp hairline strokes.
 */

export const C = {
  canvas: 'var(--color-slate-50)',
  white: 'var(--color-white)',
  muted: 'var(--color-slate-100)',
  line: 'var(--color-slate-200)',
  stroke: 'var(--color-slate-300)',
  strokeStrong: 'var(--color-slate-400)',
  ink: 'var(--color-slate-900)',
  inkSub: 'var(--color-slate-600)',
  inkMuted: 'var(--color-slate-500)',
  teal: 'var(--color-teal-700)',
  tealSoft: 'var(--color-teal-50)',
  tealBorder: 'var(--color-teal-200)',
  emerald: 'var(--color-emerald-700)',
  emeraldSoft: 'var(--color-emerald-50)',
  emeraldBorder: 'var(--color-emerald-200)',
  amber: 'var(--color-amber-700)',
  amberSoft: 'var(--color-amber-50)',
  amberBorder: 'var(--color-amber-200)',
  rose: 'var(--color-rose-700)',
  roseSoft: 'var(--color-rose-50)',
  roseBorder: 'var(--color-rose-200)',
} as const;

export const FONT_SANS = 'var(--font-sans)';
export const FONT_MONO = 'var(--font-mono)';

interface PlateSequenceProps {
  title: string;
  children: React.ReactNode;
}

export const PlateSequence: React.FC<PlateSequenceProps> = ({ title, children }) => (
  <svg
    viewBox="0 0 660 162"
    role="img"
    aria-label={title}
    className="w-full h-auto block select-none"
    style={{ fontFamily: FONT_SANS }}
  >
    <rect x={0} y={0} width={660} height={162} rx={10} fill={C.canvas} stroke={C.line} strokeWidth={1.25} />
    {children}
  </svg>
);

interface StepPanelProps {
  index: 0 | 1 | 2;
  stepNum: string;
  caption: string;
  tone?: 'teal' | 'emerald' | 'amber' | 'rose' | 'neutral';
  children: React.ReactNode;
}

export const StepPanel: React.FC<StepPanelProps> = ({
  index,
  stepNum,
  caption,
  tone = 'teal',
  children,
}) => {
  const x = 14 + index * 218;
  const badgeFill =
    tone === 'emerald'
      ? C.emerald
      : tone === 'amber'
        ? C.amber
        : tone === 'rose'
          ? C.rose
          : tone === 'neutral'
            ? C.inkSub
            : C.teal;

  return (
    <g transform={`translate(${x}, 12)`}>
      <rect
        x={0}
        y={0}
        width={196}
        height={138}
        rx={8}
        fill={C.white}
        stroke={C.line}
        strokeWidth={1.25}
      />
      {/* Step header bar */}
      <line x1={0} y1={28} x2={196} y2={28} stroke={C.muted} strokeWidth={1} />
      <circle cx={16} cy={14} r={8.5} fill={badgeFill} />
      <text
        x={16}
        y={17.5}
        textAnchor="middle"
        fontSize={10}
        fontWeight={700}
        fill={C.white}
        style={{ fontFamily: FONT_MONO }}
      >
        {stepNum}
      </text>
      <text
        x={30}
        y={18}
        fontSize={10.5}
        fontWeight={600}
        fill={C.ink}
      >
        {caption}
      </text>
      {/* Illustration canvas */}
      <g transform="translate(8, 36)">{children}</g>
    </g>
  );
};

export const StepConnector: React.FC<{ afterIndex: 0 | 1 }> = ({ afterIndex }) => {
  const x = afterIndex === 0 ? 210 : 428;
  return (
    <g transform={`translate(${x}, 81)`}>
      <path
        d="M4 0 L16 0 M11.5 -4.5 L16 0 L11.5 4.5"
        fill="none"
        stroke={C.teal}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
};

export const CheckBadge: React.FC<{ cx: number; cy: number; r?: number }> = ({ cx, cy, r = 9 }) => (
  <g transform={`translate(${cx}, ${cy})`}>
    <circle cx={0} cy={0} r={r} fill={C.emeraldSoft} stroke={C.emerald} strokeWidth={1.4} />
    <path
      d={`M ${-r * 0.4} 0.4 L ${-r * 0.1} ${r * 0.34} L ${r * 0.42} ${-r * 0.32}`}
      fill="none"
      stroke={C.emerald}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </g>
);

export const CrossBadge: React.FC<{ cx: number; cy: number; r?: number }> = ({ cx, cy, r = 9 }) => (
  <g transform={`translate(${cx}, ${cy})`}>
    <circle cx={0} cy={0} r={r} fill={C.roseSoft} stroke={C.rose} strokeWidth={1.4} />
    <path
      d={`M ${-r * 0.34} ${-r * 0.34} L ${r * 0.34} ${r * 0.34} M ${r * 0.34} ${-r * 0.34} L ${-r * 0.34} ${r * 0.34}`}
      fill="none"
      stroke={C.rose}
      strokeWidth={1.7}
      strokeLinecap="round"
    />
  </g>
);

export const DocSheet: React.FC<{
  x: number;
  y: number;
  w?: number;
  h?: number;
  accent?: string;
  accentSoft?: string;
  label?: string;
  lines?: number;
}> = ({ x, y, w = 68, h = 82, accent = C.teal, accentSoft = C.tealSoft, label, lines = 3 }) => (
  <g transform={`translate(${x}, ${y})`}>
    <rect x={0} y={0} width={w} height={h} rx={5} fill={C.white} stroke={C.stroke} strokeWidth={1.3} />
    <rect x={0} y={0} width={w} height={16} rx={5} fill={accentSoft} />
    <rect x={0} y={11} width={w} height={5} fill={accentSoft} />
    <line x1={0} y1={16} x2={w} y2={16} stroke={C.line} strokeWidth={1} />
    {label && (
      <text
        x={w / 2}
        y={11.5}
        textAnchor="middle"
        fontSize={8.5}
        fontWeight={700}
        fill={accent}
        style={{ fontFamily: FONT_MONO }}
      >
        {label}
      </text>
    )}
    {Array.from({ length: lines }).map((_, i) => (
      <rect
        key={i}
        x={8}
        y={26 + i * 13}
        width={i === lines - 1 ? w - 26 : w - 16}
        height={5}
        rx={2.5}
        fill={i === 0 ? C.stroke : C.muted}
      />
    ))}
  </g>
);

export const ReceiptSlip: React.FC<{
  x: number;
  y: number;
  w?: number;
  h?: number;
  title?: string;
  total?: string;
}> = ({ x, y, w = 62, h = 84, title = 'TAX', total = '1,130' }) => (
  <g transform={`translate(${x}, ${y})`}>
    <path
      d={`M0 4 Q0 0 4 0 H${w - 4} Q${w} 0 ${w} 4 V${h - 4} L${w * 0.85} ${h} L${w * 0.7} ${h - 4} L${w * 0.5} ${h} L${w * 0.3} ${h - 4} L${w * 0.15} ${h} L0 ${h - 4} Z`}
      fill={C.white}
      stroke={C.stroke}
      strokeWidth={1.3}
    />
    <text
      x={w / 2}
      y={14}
      textAnchor="middle"
      fontSize={8.5}
      fontWeight={700}
      fill={C.teal}
      style={{ fontFamily: FONT_MONO }}
    >
      {title}
    </text>
    <line x1={8} y1={21} x2={w - 8} y2={21} stroke={C.line} strokeWidth={1} strokeDasharray="3 2" />
    <rect x={8} y={29} width={w - 22} height={4.5} rx={2} fill={C.muted} />
    <rect x={8} y={40} width={w - 18} height={4.5} rx={2} fill={C.muted} />
    <rect x={8} y={51} width={w - 28} height={4.5} rx={2} fill={C.muted} />
    <line x1={8} y1={62} x2={w - 8} y2={62} stroke={C.stroke} strokeWidth={1} />
    <text
      x={w - 8}
      y={74}
      textAnchor="end"
      fontSize={9}
      fontWeight={700}
      fill={C.ink}
      style={{ fontFamily: FONT_MONO }}
    >
      {total}
    </text>
  </g>
);

export const LedgerBook: React.FC<{ x: number; y: number; leftLabel?: string; rightLabel?: string }> = ({
  x,
  y,
  leftLabel = 'Dr',
  rightLabel = 'Cr',
}) => (
  <g transform={`translate(${x}, ${y})`}>
    <rect x={0} y={0} width={114} height={74} rx={5} fill={C.white} stroke={C.stroke} strokeWidth={1.3} />
    <rect x={0} y={0} width={57} height={18} rx={4} fill={C.tealSoft} />
    <rect x={57} y={0} width={57} height={18} rx={4} fill={C.emeraldSoft} />
    <line x1={57} y1={0} x2={57} y2={74} stroke={C.stroke} strokeWidth={1.25} />
    <line x1={0} y1={18} x2={114} y2={18} stroke={C.line} strokeWidth={1} />
    <text x={28.5} y={12.5} textAnchor="middle" fontSize={9.5} fontWeight={700} fill={C.teal} style={{ fontFamily: FONT_MONO }}>
      {leftLabel}
    </text>
    <text x={85.5} y={12.5} textAnchor="middle" fontSize={9.5} fontWeight={700} fill={C.emerald} style={{ fontFamily: FONT_MONO }}>
      {rightLabel}
    </text>
    <rect x={8} y={27} width={41} height={5} rx={2} fill={C.tealBorder} />
    <rect x={8} y={39} width={34} height={5} rx={2} fill={C.muted} />
    <rect x={8} y={51} width={41} height={5} rx={2} fill={C.muted} />
    <rect x={65} y={27} width={41} height={5} rx={2} fill={C.emeraldBorder} />
    <rect x={65} y={39} width={38} height={5} rx={2} fill={C.muted} />
    <rect x={65} y={51} width={30} height={5} rx={2} fill={C.muted} />
  </g>
);

export const QrStand: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <g transform={`translate(${x}, ${y})`}>
    <rect x={0} y={0} width={46} height={56} rx={5} fill={C.white} stroke={C.stroke} strokeWidth={1.3} />
    {/* Minimal crisp 3x3 finder squares */}
    <rect x={7} y={7} width={11} height={11} rx={1.5} fill="none" stroke={C.ink} strokeWidth={1.5} />
    <rect x={10.5} y={10.5} width={4} height={4} fill={C.teal} />
    <rect x={28} y={7} width={11} height={11} rx={1.5} fill="none" stroke={C.ink} strokeWidth={1.5} />
    <rect x={31.5} y={10.5} width={4} height={4} fill={C.ink} />
    <rect x={7} y={28} width={11} height={11} rx={1.5} fill="none" stroke={C.ink} strokeWidth={1.5} />
    <rect x={10.5} y={31.5} width={4} height={4} fill={C.ink} />
    <rect x={22} y={22} width={5} height={5} fill={C.teal} />
    <rect x={28} y={28} width={4.5} height={4.5} fill={C.ink} />
    <rect x={34.5} y={28} width={4.5} height={4.5} fill={C.teal} />
    <rect x={28} y={34.5} width={11} height={4.5} fill={C.ink} />
    <rect x={10} y={45} width={26} height={4.5} rx={2} fill={C.tealSoft} stroke={C.tealBorder} strokeWidth={0.8} />
  </g>
);

export const CalendarChip: React.FC<{ x: number; y: number; top: string; value: string }> = ({
  x,
  y,
  top,
  value,
}) => (
  <g transform={`translate(${x}, ${y})`}>
    <rect x={0} y={0} width={58} height={56} rx={6} fill={C.white} stroke={C.stroke} strokeWidth={1.3} />
    <rect x={0} y={0} width={58} height={18} rx={6} fill={C.teal} />
    <rect x={0} y={12} width={58} height={6} fill={C.teal} />
    <text x={29} y={12.5} textAnchor="middle" fontSize={8.5} fontWeight={700} fill={C.white} style={{ fontFamily: FONT_MONO }}>
      {top}
    </text>
    <text x={29} y={41} textAnchor="middle" fontSize={14} fontWeight={700} fill={C.ink} style={{ fontFamily: FONT_MONO }}>
      {value}
    </text>
  </g>
);

export const LockSeal: React.FC<{ x: number; y: number; locked?: boolean }> = ({ x, y, locked = true }) => (
  <g transform={`translate(${x}, ${y})`}>
    <circle cx={24} cy={24} r={22} fill={locked ? C.emeraldSoft : C.amberSoft} stroke={locked ? C.emerald : C.amber} strokeWidth={1.5} />
    <path
      d={locked ? 'M17 22 V17 A7 7 0 0 1 31 17 V22' : 'M17 22 V17 A7 7 0 0 1 29 14'}
      fill="none"
      stroke={locked ? C.emerald : C.amber}
      strokeWidth={2}
      strokeLinecap="round"
    />
    <rect x={14} y={22} width={20} height={15} rx={3} fill={locked ? C.emerald : C.amber} />
    <circle cx={24} cy={29.5} r={2.2} fill={C.white} />
  </g>
);

export const CoinStack: React.FC<{ x: number; y: number; accent?: string; soft?: string }> = ({
  x,
  y,
  accent = C.teal,
  soft = C.tealSoft,
}) => (
  <g transform={`translate(${x}, ${y})`}>
    {[24, 14, 4].map((dy, idx) => (
      <g key={dy} transform={`translate(0, ${dy})`}>
        <ellipse cx={20} cy={8} rx={18} ry={6} fill={idx === 2 ? soft : C.white} stroke={accent} strokeWidth={1.3} />
      </g>
    ))}
    <text x={20} y={15} textAnchor="middle" fontSize={8.5} fontWeight={700} fill={accent} style={{ fontFamily: FONT_MONO }}>
      Rs
    </text>
  </g>
);

export const StatusTag: React.FC<{
  x: number;
  y: number;
  w?: number;
  label: string;
  tone?: 'teal' | 'emerald' | 'amber' | 'rose';
}> = ({ x, y, w = 72, label, tone = 'teal' }) => {
  const fill =
    tone === 'emerald'
      ? C.emeraldSoft
      : tone === 'amber'
        ? C.amberSoft
        : tone === 'rose'
          ? C.roseSoft
          : C.tealSoft;
  const stroke =
    tone === 'emerald'
      ? C.emeraldBorder
      : tone === 'amber'
        ? C.amberBorder
        : tone === 'rose'
          ? C.roseBorder
          : C.tealBorder;
  const text =
    tone === 'emerald'
      ? C.emerald
      : tone === 'amber'
        ? C.amber
        : tone === 'rose'
          ? C.rose
          : C.teal;
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x={0} y={0} width={w} height={20} rx={5} fill={fill} stroke={stroke} strokeWidth={1.1} />
      <text x={w / 2} y={13.5} textAnchor="middle" fontSize={9.2} fontWeight={700} fill={text} style={{ fontFamily: FONT_MONO }}>
        {label}
      </text>
    </g>
  );
};
