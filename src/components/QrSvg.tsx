import React, { useMemo } from 'react';
import qrcodeGenerator from 'qrcode-generator';

/**
 * Generates clean, self-contained vector SVG markup for a QR code payload.
 * Crisp at every print DPI (58mm thermal through A4 laser PDF) and usable
 * directly inside Canvas PNG export without blurring.
 */
export function buildQrSvgMarkup(
  payload: string,
  options?: { errorCorrection?: 'L' | 'M' | 'Q' | 'H'; marginModules?: number; sizePx?: number; label?: string }
): string | null {
  if (!payload) return null;
  try {
    const ec = options?.errorCorrection ?? 'M';
    const margin = options?.marginModules ?? 2;
    const size = options?.sizePx ?? 160;
    const qr = qrcodeGenerator(0, ec);
    qr.addData(payload);
    qr.make();
    const count = qr.getModuleCount();
    const total = count + margin * 2;

    const rects: string[] = [];
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (qr.isDark(row, col)) {
          rects.push(`M${col + margin},${row + margin}h1v1h-1z`);
        }
      }
    }

    const title = options?.label ? `<title>${options.label.replace(/[<>&]/g, '')}</title>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img">${title}<rect width="${total}" height="${total}" fill="white"/><path d="${rects.join('')}" fill="black"/></svg>`;
  } catch {
    return null;
  }
}

export interface QrSvgProps {
  payload: string;
  sizePx?: number;
  marginModules?: number;
  errorCorrection?: 'L' | 'M' | 'Q' | 'H';
  alt: string;
  className?: string;
}

export const QrSvg: React.FC<QrSvgProps> = ({
  payload,
  sizePx = 96,
  marginModules = 2,
  errorCorrection = 'M',
  alt,
  className = '',
}) => {
  const dataUri = useMemo(() => {
    const svg = buildQrSvgMarkup(payload, {
      errorCorrection,
      marginModules,
      sizePx,
      label: alt,
    });
    if (!svg) return null;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }, [payload, errorCorrection, marginModules, sizePx, alt]);

  if (!dataUri) return null;

  return (
    <img
      src={dataUri}
      alt={alt}
      width={sizePx}
      height={sizePx}
      className={className}
    />
  );
};
