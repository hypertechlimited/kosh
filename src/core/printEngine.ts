import type { PrintFormatPreset } from './types';

export type ExtendedPrintFormat = PrintFormatPreset | 'a5-2up';

export interface PrintPageSpec {
  format: ExtendedPrintFormat;
  pageCss: string;
  bodyWidthCss: string;
  labelEn: string;
  labelNe: string;
}

export function getPrintPageSpec(format: ExtendedPrintFormat): PrintPageSpec {
  switch (format) {
    case '58mm':
      return {
        format: '58mm',
        pageCss: '@page { size: 58mm auto; margin: 1.5mm; }',
        bodyWidthCss: 'width: 55mm; margin: 0 auto;',
        labelEn: '58mm Thermal',
        labelNe: '५८ मिमी थर्मल',
      };
    case '80mm':
      return {
        format: '80mm',
        pageCss: '@page { size: 80mm auto; margin: 2mm; }',
        bodyWidthCss: 'width: 76mm; margin: 0 auto;',
        labelEn: '80mm Thermal',
        labelNe: '८० मिमी थर्मल',
      };
    case 'a5':
      return {
        format: 'a5',
        pageCss: '@page { size: A5 portrait; margin: 7mm; }',
        bodyWidthCss: 'width: 134mm; margin: 0 auto;',
        labelEn: 'A5 Half',
        labelNe: 'A5 आधा',
      };
    case 'a5-2up':
      return {
        format: 'a5-2up',
        pageCss: '@page { size: A4 landscape; margin: 6mm; }',
        bodyWidthCss: 'width: 100%; margin: 0 auto;',
        labelEn: '2-up A5 on A4',
        labelNe: 'A4 मा २-प्रति A5',
      };
    case 'a4':
    default:
      return {
        format: 'a4',
        pageCss: '@page { size: A4 portrait; margin: 9mm; }',
        bodyWidthCss: 'width: 100%; max-width: 192mm; margin: 0 auto;',
        labelEn: 'A4 B2B',
        labelNe: 'A4 B2B',
      };
  }
}

export function getCopyLabels(
  copyCount: 1 | 2 | 3,
  baseTitle: string
): Array<{ copyIndex: number; stampEn: string; stampNe: string; title: string }> {
  if (copyCount === 1) {
    return [{ copyIndex: 1, stampEn: 'ORIGINAL FOR BUYER', stampNe: 'मूल प्रति (खरिदकर्ता)', title: baseTitle }];
  }
  if (copyCount === 2) {
    return [
      { copyIndex: 1, stampEn: 'ORIGINAL FOR BUYER', stampNe: 'मूल प्रति (खरिदकर्ता)', title: baseTitle },
      { copyIndex: 2, stampEn: 'DUPLICATE — OFFICE COPY', stampNe: 'दोस्रो प्रति (कार्यालय)', title: 'COPY OF ORIGINAL' },
    ];
  }
  return [
    { copyIndex: 1, stampEn: 'ORIGINAL FOR BUYER', stampNe: 'मूल प्रति (खरिदकर्ता)', title: baseTitle },
    { copyIndex: 2, stampEn: 'DUPLICATE — AUDIT COPY', stampNe: 'दोस्रो प्रति (अडिट)', title: 'COPY OF ORIGINAL' },
    { copyIndex: 3, stampEn: 'TRIPLICATE — ARCHIVE COPY', stampNe: 'तेस्रो प्रति (अभिलेख)', title: 'COPY OF ORIGINAL - 2' },
  ];
}

export function sanitizePrintFileTitle(raw: string): string {
  return (raw || 'kosh-document')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 80) || 'kosh-document';
}

export function escapePrintHtmlText(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Strips executable markup and dangerous URL schemes from captured print DOM HTML
 * before injecting into the isolated print iframe. Pure string sanitizer so it is
 * directly unit- and fuzz-testable in Node without jsdom.
 */
export function sanitizePrintHtmlFragment(rawHtml: string): string {
  const activeTagRe =
    /<\s*(script|iframe|object|embed|applet|base|link|meta|template|noscript|foreignobject|animate|animatemotion|animatetransform|set|handler)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
  const activeOpenTagRe =
    /<\s*(script|iframe|object|embed|applet|base|link|meta|template|noscript|foreignobject|animate|animatemotion|animatetransform|set|handler)\b[^>]*\/?\s*>/gi;
  const eventAttrRe = /\s+on[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
  const dangerousSchemeAttrRe =
    /\s+(href|src|xlink:href|action|formaction|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  const srcdocAttrRe = /\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;

  const isDangerousUrl = (rawUrl: string): boolean => {
    const entityDecoded = rawUrl
      .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/&#(\d+);?/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)));
    let decoded = '';
    for (let i = 0; i < entityDecoded.length; i += 1) {
      const ch = entityDecoded.charCodeAt(i);
      if (ch > 0x20) decoded += entityDecoded[i];
    }
    const lower = decoded.toLowerCase();
    return (
      lower.startsWith('javascript:') ||
      lower.startsWith('vbscript:') ||
      lower.startsWith('data:text/html') ||
      lower.startsWith('data:image/svg+xml')
    );
  };

  let clean = String(rawHtml ?? '');
  for (let pass = 0; pass < 4; pass += 1) {
    const before = clean;
    clean = clean
      .replace(activeTagRe, '')
      .replace(activeOpenTagRe, '')
      .replace(eventAttrRe, '')
      .replace(srcdocAttrRe, '')
      .replace(dangerousSchemeAttrRe, (full, _attr, dq, sq, bare) => {
        const val = dq ?? sq ?? bare ?? '';
        return isDangerousUrl(val) ? '' : full;
      });
    if (clean === before) break;
  }
  return clean;
}

/**
 * Prints the given DOM element inside a dedicated hidden iframe using the exact
 * `@page` geometry for the chosen paper size (A4, A5, 2-up A5 on A4, 80mm, 58mm).
 * Avoids app-shell bleed, modal scroll clipping, and hardcoded A4 thermal margins.
 */
export function printElementIsolated(params: {
  element: HTMLElement;
  format: ExtendedPrintFormat;
  title: string;
}): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;

  const spec = getPrintPageSpec(params.format);
  const safeTitle = escapePrintHtmlText(sanitizePrintFileTitle(params.title));
  const safeBodyHtml = sanitizePrintHtmlFragment(params.element.innerHTML);

  // Clone stylesheets from the host document so Tailwind classes & self-hosted Devanagari fonts carry into the print frame
  const styleNodes = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((node) => node.outerHTML)
    .join('\n');

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  // Disallow script execution inside the isolated print document as defense in depth
  iframe.setAttribute('sandbox', 'allow-same-origin allow-modals');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!frameDoc) {
    iframe.remove();
    return false;
  }

  frameDoc.open();
  frameDoc.write(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  ${styleNodes}
  <style>
    ${spec.pageCss}
    html, body {
      background: #ffffff !important;
      color: #0f172a !important;
      margin: 0 !important;
      padding: 0 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .kosh-print-root {
      ${spec.bodyWidthCss}
      padding: 0;
    }
    .kosh-print-copy {
      page-break-after: always;
      break-after: page;
    }
    .kosh-print-copy:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .kosh-2up-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8mm;
      align-items: start;
    }
    .kosh-2up-cell {
      border-right: 1px dashed #94a3b8;
      padding-right: 4mm;
    }
    .kosh-2up-cell:last-child {
      border-right: none;
      padding-right: 0;
    }
    .no-print {
      display: none !important;
    }
    @media print {
      .print-break-avoid {
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }
      table[data-print-table='true'] thead {
        display: table-header-group;
      }
      table[data-print-table='true'] tr {
        break-inside: avoid;
        page-break-inside: avoid;
      }
    }
  </style>
</head>
<body>
  <div class="kosh-print-root">${safeBodyHtml}</div>
</body>
</html>`);
  frameDoc.close();

  const cleanup = () => {
    window.setTimeout(() => {
      iframe.remove();
    }, 800);
  };

  const triggerPrint = () => {
    try {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        return;
      }
      win.focus();
      win.print();
    } finally {
      cleanup();
    }
  };

  // Allow fonts/images inside the iframe to finish decoding before printing
  window.setTimeout(triggerPrint, 250);
  return true;
}

/**
 * Checks whether the current browser supports direct WebUSB or Web Serial ESC/POS printing.
 */
export function detectEscPosCapabilities(): {
  webUsb: boolean;
  webSerial: boolean;
  supported: boolean;
} {
  if (typeof navigator === 'undefined') {
    return { webUsb: false, webSerial: false, supported: false };
  }
  const nav = navigator as unknown as { usb?: unknown; serial?: unknown };
  const webUsb = Boolean(nav.usb);
  const webSerial = Boolean(nav.serial);
  return { webUsb, webSerial, supported: webUsb || webSerial };
}

/**
 * Encodes plain UTF-8 receipt lines into minimal standard ESC/POS bytes
 * (initialize + text lines + feed + partial cut) for direct 58mm/80mm printers.
 */
export function encodeEscPosTextReceipt(lines: string[]): Uint8Array {
  const encoder = new TextEncoder();
  const body = encoder.encode(`${lines.join('\n')}\n\n\n\n`);
  const init = new Uint8Array([0x1b, 0x40]); // ESC @
  const cut = new Uint8Array([0x1d, 0x56, 0x42, 0x00]); // GS V B 0
  const out = new Uint8Array(init.length + body.length + cut.length);
  out.set(init, 0);
  out.set(body, init.length);
  out.set(cut, init.length + body.length);
  return out;
}

export async function sendEscPosViaSerial(lines: string[]): Promise<{ ok: boolean; error?: string }> {
  const nav = typeof navigator !== 'undefined'
    ? (navigator as unknown as {
        serial?: {
          requestPort: () => Promise<{
            open: (opts: { baudRate: number }) => Promise<void>;
            writable: WritableStream<Uint8Array> | null;
            close: () => Promise<void>;
          }>;
        };
      })
    : undefined;

  if (!nav?.serial) {
    return { ok: false, error: 'Direct Web Serial ESC/POS printing is unavailable in this browser. Use isolated thermal print instead.' };
  }

  try {
    const port = await nav.serial.requestPort();
    await port.open({ baudRate: 9600 });
    const writer = port.writable?.getWriter();
    if (!writer) {
      await port.close();
      return { ok: false, error: 'Printer port is not writable.' };
    }
    await writer.write(encodeEscPosTextReceipt(lines));
    writer.releaseLock();
    await port.close();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'ESC/POS printing was cancelled or failed.',
    };
  }
}
