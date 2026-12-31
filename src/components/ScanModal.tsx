import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Flashlight,
  FlashlightOff,
  ImageUp,
  Keyboard,
  Layers,
  RefreshCw,
  ScanText,
  ShieldAlert,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { decodeBarcodeFromImageData } from '../core/barcodeDecoder';
import { decodeQrFromImageData } from '../core/qrDecoder';
import { tx } from '../core/i18n';
import { verifyKoshQrPayload, type KoshQrVerificationResult } from '../core/koshQr';
import {
  OfflineOcrUnavailableError,
  type OcrMode,
  type OcrScanResult,
  type ParsedProductOcr,
  type ParsedVehicleOcr,
  recognizeImageTextOffline,
} from '../core/ocrEngine';
import type { Language } from '../core/types';
import { Button, Modal, SegmentedTabs, StatusLabel, TextField } from './ui';

const SUPPORTED_FORMATS = ['qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'];

interface DetectedBarcodeLike {
  rawValue: string;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement | ImageBitmap | HTMLCanvasElement): Promise<DetectedBarcodeLike[]>;
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

type ScanTab = 'BARCODE' | 'OCR';

export interface ScanModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (rawValue: string) => boolean | void;
  onOcrParsed?: (result: OcrScanResult) => void;
  language: Language;
  title: string;
  hint?: string;
  allowContinuous?: boolean;
  enableOcr?: boolean;
  ocrMode?: OcrMode;
  initialTab?: ScanTab;
}

function playScanBeep() {
  try {
    const AudioCtx =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1080, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.1);
    window.setTimeout(() => void ctx.close().catch(() => {}), 150);
  } catch {
    // audio feedback is best-effort only
  }
}

export function ScanModal({
  open,
  onClose,
  onDetected,
  onOcrParsed,
  language,
  title,
  hint,
  allowContinuous = false,
  enableOcr = false,
  ocrMode = 'GENERAL',
  initialTab = 'BARCODE',
}: ScanModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const manualInputRef = useRef<HTMLInputElement>(null);
  const isDetectingRef = useRef(false);
  const lastScanRef = useRef<{ value: string; time: number }>({ value: '', time: 0 });
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);
  onDetectedRef.current = onDetected;
  onCloseRef.current = onClose;

  const [activeTab, setActiveTab] = useState<ScanTab>(enableOcr ? initialTab : 'BARCODE');
  const [manualMode, setManualMode] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [continuousMode, setContinuousMode] = useState(false);
  const [scanCount, setScanCount] = useState(0);
  const [engineMode, setEngineMode] = useState<'native' | 'fallback' | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [manualValue, setManualValue] = useState('');
  const [verifyResult, setVerifyResult] = useState<KoshQrVerificationResult | null>(null);
  const [scanNote, setScanNote] = useState('');
  const [lastFeedback, setLastFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Offline OCR state
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrError, setOcrError] = useState('');
  const [ocrRawText, setOcrRawText] = useState('');
  const [ocrConfidence, setOcrConfidence] = useState(0);
  const [productDraft, setProductDraft] = useState<ParsedProductOcr | null>(null);
  const [vehicleDraft, setVehicleDraft] = useState<ParsedVehicleOcr | null>(null);

  const continuousRef = useRef(continuousMode);
  const soundRef = useRef(soundEnabled);
  continuousRef.current = continuousMode;
  soundRef.current = soundEnabled;

  useEffect(() => {
    if (manualMode) manualInputRef.current?.focus();
  }, [manualMode]);

  const handleDecodedValue = useCallback((raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed) return false;

    const now = Date.now();
    if (lastScanRef.current.value === trimmed && now - lastScanRef.current.time < 1600) {
      return false;
    }
    lastScanRef.current = { value: trimmed, time: now };

    if (soundRef.current) playScanBeep();
    const accepted = onDetectedRef.current(trimmed);
    const ok = accepted !== false;
    if (ok) {
      setScanCount((c) => c + 1);
      setLastFeedback({ ok: true, text: trimmed });
      if (!continuousRef.current) {
        onCloseRef.current();
        return true;
      }
    } else {
      setLastFeedback({
        ok: false,
        text: `${trimmed} — ${tx(language, 'not added', 'थपिएन')}`,
      });
    }
    return false;
  }, [language]);

  useEffect(() => {
    if (!open) {
      setActiveTab(enableOcr ? initialTab : 'BARCODE');
      setManualMode(false);
      setTorchOn(false);
      setTorchSupported(false);
      setCameraError('');
      setManualValue('');
      setVerifyResult(null);
      setScanNote('');
      setLastFeedback(null);
      setScanCount(0);
      setEngineMode(null);
      setOcrBusy(false);
      setOcrProgress(0);
      setOcrError('');
      setOcrRawText('');
      setOcrConfidence(0);
      setProductDraft(null);
      setVehicleDraft(null);
      lastScanRef.current = { value: '', time: 0 };
      return;
    }
    setActiveTab(enableOcr ? initialTab : 'BARCODE');
  }, [open, enableOcr, initialTab]);

  useEffect(() => {
    if (!open || manualMode) return;

    let cancelled = false;
    let intervalId: number | undefined;
    let stream: MediaStream | null = null;

    const stopCamera = () => {
      if (intervalId !== undefined) window.clearInterval(intervalId);
      intervalId = undefined;
      isDetectingRef.current = false;
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      streamRef.current = null;
      setTorchOn(false);
      setTorchSupported(false);
    };

    const DetectorCtor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          tx(
            language,
            'Camera access requires HTTPS or a supported device. Upload an image or enter the barcode manually.',
            'क्यामेरा प्रयोग गर्न HTTPS वा समर्थित उपकरण चाहिन्छ। छवि अपलोड गर्नुहोस् वा कोड टाइप गर्नुहोस्।'
          )
        );
        if (activeTab === 'BARCODE') setManualMode(true);
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as { torch?: boolean };
          setTorchSupported(Boolean(caps.torch));
        }

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }

        let nativeDetector: BarcodeDetectorLike | null = null;
        if (DetectorCtor) {
          try {
            nativeDetector = new DetectorCtor({ formats: SUPPORTED_FORMATS });
          } catch {
            nativeDetector = null;
          }
        }
        setEngineMode(nativeDetector ? 'native' : 'fallback');

        if (activeTab !== 'BARCODE') {
          return;
        }

        const scanOnce = async () => {
          if (cancelled || isDetectingRef.current) return;
          const activeVideo = videoRef.current;
          if (!activeVideo || activeVideo.readyState < 2 || activeVideo.videoWidth === 0) return;

          isDetectingRef.current = true;
          try {
            let detectedRaw = '';
            if (nativeDetector) {
              const codes = await nativeDetector.detect(activeVideo);
              if (codes.length > 0 && codes[0].rawValue?.trim()) {
                detectedRaw = codes[0].rawValue.trim();
              }
            }
            if (!detectedRaw) {
              const canvas = canvasRef.current;
              if (canvas) {
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  const qrSize = Math.min(480, activeVideo.videoWidth, activeVideo.videoHeight);
                  const qrX = Math.max(0, Math.floor((activeVideo.videoWidth - qrSize) / 2));
                  const qrY = Math.max(0, Math.floor((activeVideo.videoHeight - qrSize) / 2));
                  const qrCanvasSide = Math.min(360, qrSize);
                  canvas.width = qrCanvasSide;
                  canvas.height = qrCanvasSide;
                  ctx.drawImage(activeVideo, qrX, qrY, qrSize, qrSize, 0, 0, qrCanvasSide, qrCanvasSide);
                  const qrImg = ctx.getImageData(0, 0, qrCanvasSide, qrCanvasSide);
                  const qrRes = decodeQrFromImageData(qrImg);
                  if (qrRes) {
                    detectedRaw = qrRes.value;
                  } else {
                    const targetW = Math.min(800, activeVideo.videoWidth);
                    const bandHeight = Math.max(48, Math.floor(activeVideo.videoHeight * 0.34));
                    const cropY = Math.floor((activeVideo.videoHeight - bandHeight) / 2);
                    const targetH = Math.max(36, Math.round((bandHeight / activeVideo.videoWidth) * targetW));
                    canvas.width = targetW;
                    canvas.height = targetH;
                    ctx.drawImage(
                      activeVideo,
                      0,
                      cropY,
                      activeVideo.videoWidth,
                      bandHeight,
                      0,
                      0,
                      targetW,
                      targetH
                    );
                    const imgData = ctx.getImageData(0, 0, targetW, targetH);
                    const decoded = decodeBarcodeFromImageData(imgData);
                    if (decoded) detectedRaw = decoded.value;
                  }
                }
              }
            }

            if (!cancelled && detectedRaw) {
              const shouldStop = handleDecodedValue(detectedRaw);
              if (shouldStop) {
                cancelled = true;
                stopCamera();
              }
            }
          } catch {
            // transient frame errors
          } finally {
            isDetectingRef.current = false;
          }
        };

        intervalId = window.setInterval(() => {
          void scanOnce();
        }, nativeDetector ? 260 : 220);
      } catch (err) {
        if (cancelled) return;
        if (activeTab === 'BARCODE') setManualMode(true);
        if (err instanceof Error && err.name === 'NotAllowedError') {
          setCameraError(
            tx(
              language,
              'Camera permission was denied. Upload an image or enter values manually.',
              'क्यामेरा अनुमति निषेध गरिएको छ। छवि अपलोड गर्नुहोस् वा म्यानुअल रूपमा राख्नुहोस्।'
            )
          );
        } else {
          setCameraError(
            tx(
              language,
              'Could not start camera stream. Upload an image instead.',
              'क्यामेरा सुरु गर्न सकिएन। छवि अपलोड गर्नुहोस्।'
            )
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, manualMode, facingMode, language, activeTab, handleDecodedValue]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const runOcrOnSource = async (source: HTMLVideoElement | ImageBitmap) => {
    setOcrBusy(true);
    setOcrProgress(5);
    setOcrError('');
    setOcrRawText('');
    setProductDraft(null);
    setVehicleDraft(null);
    try {
      const result = await recognizeImageTextOffline(source, ocrMode, (pct) => {
        setOcrProgress(pct);
      });
      setOcrRawText(result.rawText);
      setOcrConfidence(result.confidence);
      if (result.product) setProductDraft({ ...result.product });
      if (result.vehicle) setVehicleDraft({ ...result.vehicle });
      if (!result.rawText) {
        setOcrError(
          tx(
            language,
            'No clear text detected. Try moving closer with brighter lighting or uploading a sharper image.',
            'स्पष्ट अक्षर भेटिएन। उज्यालोमा नजिकबाट वा सफा छवि अपलोड गर्नुहोस्।'
          )
        );
      } else if (soundRef.current) {
        playScanBeep();
      }
    } catch (err) {
      if (err instanceof OfflineOcrUnavailableError) {
        setOcrError(
          err.code === 'OFFLINE_NO_ASSETS'
            ? tx(
                language,
                'Offline OCR assets are not cached locally yet. Barcode/QR scanning still works 100% offline, or enter the value manually.',
                'अफलाइन OCR फाइल अझै क्यास भएको छैन। बारकोड/QR स्क्यान १००% अफलाइन चल्छ, वा मान म्यानुअल रूपमा राख्नुहोस्।'
              )
            : tx(
                language,
                'Self-hosted OCR runtime pack (/ocr/) is not installed in this build. Barcode/QR scanning works offline, or enter the value manually.',
                'यस बिल्डमा स्थानीय OCR प्याक (/ocr/) जडान गरिएको छैन। बारकोड/QR स्क्यान अफलाइन चल्छ, वा मान म्यानुअल राख्नुहोस्।'
              )
        );
      } else {
        setOcrError(
          tx(
            language,
            'In-browser OCR engine could not initialize offline (language data not cached yet). Barcode/QR scanning still works instantly.',
            'अफलाइन OCR इन्जिन सुरु हुन सकेन (भाषा डेटा क्यास भएको छैन)। बारकोड/QR स्क्यान तुरुन्तै चल्छ।'
          )
        );
      }
    } finally {
      setOcrBusy(false);
      setOcrProgress(0);
    }
  };

  const handleCaptureOcrFrame = async () => {
    const activeVideo = videoRef.current;
    if (!activeVideo || activeVideo.readyState < 2 || activeVideo.videoWidth === 0) {
      setOcrError(tx(language, 'Camera frame not ready yet.', 'क्यामेरा अझै तयार छैन।'));
      return;
    }
    await runOcrOnSource(activeVideo);
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setScanNote('');
    setOcrError('');

    try {
      if (typeof createImageBitmap !== 'function') {
        setScanNote(
          tx(
            language,
            'Image decoding is unavailable in this browser. Paste the code below instead.',
            'यो ब्राउजरमा छवि डिकोड उपलब्ध छैन। तल कोड पेस्ट गर्नुहोस्।'
          )
        );
        if (activeTab === 'BARCODE') setManualMode(true);
        return;
      }

      const bitmap = await createImageBitmap(file);

      if (activeTab === 'OCR') {
        await runOcrOnSource(bitmap);
        bitmap.close?.();
        return;
      }

      const DetectorCtor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
      let raw = '';

      if (DetectorCtor) {
        try {
          const detector = new DetectorCtor({ formats: SUPPORTED_FORMATS });
          const codes = await detector.detect(bitmap);
          raw = codes[0]?.rawValue?.trim() ?? '';
        } catch {
          // fall back to pure-TS 1D decoder
        }
      }

      if (!raw) {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 1000 / Math.max(1, bitmap.width));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          const fullImg = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const qrRes = decodeQrFromImageData(fullImg);
          if (qrRes) {
            raw = qrRes.value;
          } else {
            const decoded = decodeBarcodeFromImageData(fullImg);
            if (decoded) raw = decoded.value;
          }
        }
      }

      bitmap.close?.();

      if (!raw) {
        setScanNote(tx(language, 'No QR or barcode found in that image.', 'छविमा QR वा बारकोड भेटिएन।'));
        return;
      }
      const checked = verifyKoshQrPayload(raw);
      if (checked) {
        setVerifyResult(checked);
        setManualValue(raw);
        setManualMode(true);
      } else {
        if (soundRef.current) playScanBeep();
        const accepted = onDetected(raw);
        if (accepted !== false && !continuousRef.current) {
          onClose();
        } else if (accepted !== false) {
          setScanCount((c) => c + 1);
          setLastFeedback({ ok: true, text: raw });
        } else {
          setScanNote(tx(language, `Scanned "${raw}" — no matching item added.`, `"${raw}" स्क्यान भयो — मिल्ने सामान भेटिएन।`));
        }
      }
    } catch {
      setScanNote(tx(language, 'Could not read image.', 'छवि पढ्न सकिएन।'));
    }
  };

  const handleVerifyOrSubmit = () => {
    const raw = manualValue.trim();
    if (!raw) return;
    const checked = verifyKoshQrPayload(raw);
    if (checked && !verifyResult) {
      setVerifyResult(checked);
      return;
    }
    const accepted = onDetected(raw);
    if (accepted !== false) {
      onClose();
    } else {
      setScanNote(tx(language, `No matching item added for "${raw}".`, `"${raw}" को लागि मिल्ने सामान थपिएन।`));
    }
  };

  const handleApplyOcr = () => {
    const payload: OcrScanResult = {
      mode: ocrMode,
      rawText: ocrRawText,
      confidence: ocrConfidence,
      ...(productDraft ? { product: productDraft } : {}),
      ...(vehicleDraft ? { vehicle: vehicleDraft } : {}),
    };
    if (onOcrParsed) {
      onOcrParsed(payload);
    } else if (ocrMode === 'VEHICLE' && vehicleDraft?.vehicleNo) {
      onDetected(vehicleDraft.vehicleNo);
    } else if (productDraft?.barcode || productDraft?.sku) {
      onDetected(productDraft.barcode || productDraft.sku || ocrRawText);
    } else if (ocrRawText) {
      onDetected(ocrRawText);
    }
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy="scan-modal-title" title={title}>
      <div className="space-y-3">
        {hint ? <p className="text-xs text-ink-muted">{hint}</p> : null}

        {enableOcr && (
          <SegmentedTabs<ScanTab>
            ariaLabel={tx(language, 'Scanner mode', 'स्क्यानर प्रकार')}
            value={activeTab}
            onChange={(next) => {
              setActiveTab(next);
              setScanNote('');
              setOcrError('');
              if (next === 'OCR') setManualMode(false);
            }}
            items={[
              { id: 'BARCODE', label: tx(language, 'Barcode / QR', 'बारकोड / QR') },
              {
                id: 'OCR',
                label:
                  ocrMode === 'VEHICLE'
                    ? tx(language, 'Plate OCR', 'नम्बर प्लेट OCR')
                    : tx(language, 'Label OCR', 'लेबल OCR'),
              },
            ]}
          />
        )}

        {activeTab === 'BARCODE' ? (
          <>
            {!manualMode ? (
              <div className="space-y-2">
                <div className="relative overflow-hidden rounded-lg bg-slate-950 aspect-[4/3]">
                  <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                  <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-6 top-1/2 -translate-y-1/2 h-24 rounded-lg border-2 border-white/75 overflow-hidden"
                  >
                    <div className="w-full h-0.5 bg-white/90 mt-12 kosh-scanline" />
                  </div>

                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                    {torchSupported && (
                      <button
                        type="button"
                        onClick={() => void toggleTorch()}
                        aria-label={torchOn ? tx(language, 'Turn off flashlight', 'टर्च बन्द') : tx(language, 'Turn on flashlight', 'टर्च खोल्नुहोस्')}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-slate-900/75 text-white hover:bg-slate-900 transition-colors"
                      >
                        {torchOn ? <FlashlightOff className="w-4 h-4" /> : <Flashlight className="w-4 h-4" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                      aria-label={tx(language, 'Switch camera', 'क्यामेरा फेर्नुहोस्')}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-slate-900/75 text-white hover:bg-slate-900 transition-colors"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSoundEnabled((s) => !s)}
                      aria-label={soundEnabled ? tx(language, 'Mute scan beep', 'आवाज बन्द') : tx(language, 'Enable scan beep', 'आवाज खोल्नुहोस्')}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-slate-900/75 text-white hover:bg-slate-900 transition-colors"
                    >
                      {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-xs text-white/90 pointer-events-none">
                    <span className="font-mono">
                      {engineMode === 'native'
                        ? tx(language, 'QR + Barcode ready', 'QR + बारकोड तयार')
                        : engineMode === 'fallback'
                          ? tx(language, 'QR + EAN / Code 128 / 39', 'QR + EAN / Code 128 / 39')
                          : tx(language, 'Starting camera…', 'क्यामेरा खुल्दैछ…')}
                    </span>
                    {scanCount > 0 && (
                      <span className="font-mono tabular-nums bg-slate-900/75 px-2 py-0.5 rounded">
                        {scanCount} {tx(language, 'scanned', 'स्क्यान')}
                      </span>
                    )}
                  </div>
                </div>

                {lastFeedback && (
                  <div
                    className={`px-3 py-1.5 rounded-md border text-xs font-mono kosh-badge-settle ${
                      lastFeedback.ok
                        ? 'bg-status-positive-soft border-status-positive-border text-status-positive'
                        : 'bg-status-critical-soft border-status-critical-border text-status-critical'
                    }`}
                  >
                    {lastFeedback.ok ? '✓ ' : '✕ '}
                    {lastFeedback.text}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs text-ink-secondary">
                  <Keyboard className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                  <span>
                    {cameraError ||
                      tx(
                        language,
                        'Enter or scan a product barcode / SKU, or upload a barcode image.',
                        'बारकोड / SKU टाइप वा स्क्यान गर्नुहोस्, वा छवि अपलोड गर्नुहोस्।'
                      )}
                  </span>
                </div>
                <TextField
                  id="scan-manual-code"
                  ref={manualInputRef}
                  label={tx(language, 'Scanned code value', 'स्क्यान गरिएको कोड')}
                  value={manualValue}
                  onChange={(e) => {
                    setManualValue(e.target.value);
                    setVerifyResult(null);
                    setScanNote('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleVerifyOrSubmit();
                    }
                  }}
                  placeholder={tx(language, 'Barcode, SKU, or Kosh QR payload', 'बारकोड, SKU, वा कोश QR कोड')}
                  className="font-mono"
                />
              </div>
            )}

            {verifyResult && (
              <div
                className={`p-3 rounded-md border text-xs space-y-1 kosh-badge-settle ${
                  verifyResult.arithmeticOk && verifyResult.digestOk !== false
                    ? 'bg-status-positive-soft border-status-positive-border text-status-positive'
                    : 'bg-status-critical-soft border-status-critical-border text-status-critical'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  {verifyResult.arithmeticOk && verifyResult.digestOk !== false ? (
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{verifyResult.summaryMessage}</span>
                </div>
                <p className="font-mono">
                  {verifyResult.payload.seller} · PAN {verifyResult.payload.pan} · {verifyResult.payload.dateBs || verifyResult.payload.dateAd}
                </p>
                <p className="font-mono">
                  NPR {verifyResult.payload.total.toFixed(2)}
                  {verifyResult.payload.challanRef ? ` · Challan ${verifyResult.payload.challanRef}` : ''}
                  {verifyResult.payload.vehicleNo ? ` · ${verifyResult.payload.vehicleNo}` : ''}
                </p>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-lg bg-slate-950 aspect-[4/3]">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 inset-y-6 rounded-lg border border-white/60"
              />
              <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                  aria-label={tx(language, 'Switch camera', 'क्यामेरा फेर्नुहोस्')}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-slate-900/75 text-white hover:bg-slate-900 transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
              <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-xs text-white/90 pointer-events-none">
                <span className="font-mono">
                  {tx(language, 'On-device OCR · Zero cloud upload', 'यही उपकरणमा OCR · क्लाउड बिना')}
                </span>
                {ocrBusy && (
                  <span className="font-mono tabular-nums bg-slate-900/80 px-2 py-0.5 rounded">
                    {ocrProgress}%
                  </span>
                )}
              </div>
            </div>

            {cameraError && (
              <p className="text-xs text-status-caution">{cameraError}</p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={ocrBusy}
                onClick={() => void handleCaptureOcrFrame()}
              >
                <ScanText className="w-3.5 h-3.5" aria-hidden="true" />
                {ocrBusy
                  ? tx(language, `Reading ${ocrProgress}%…`, `पढ्दैछ ${ocrProgress}%…`)
                  : tx(language, 'Capture & Read Text', 'फोटो खिची पढ्नुहोस्')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={ocrBusy}
                onClick={() => fileInputRef.current?.click()}
              >
                <ImageUp className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Upload Label Photo', 'लेबल फोटो अपलोड')}
              </Button>
            </div>

            {ocrError && (
              <p role="alert" className="p-2.5 rounded-md border border-status-caution-border bg-status-caution-soft text-xs text-status-caution">
                {ocrError}
              </p>
            )}

            {ocrRawText && (
              <div className="p-3 rounded-lg border border-border-hairline bg-surface-muted/50 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink-primary">
                    {tx(language, 'Extracted Fields (Review & Edit)', 'पढिएका विवरण (जाँच/सम्पादन)')}
                  </span>
                  <StatusLabel tone={ocrConfidence >= 65 ? 'positive' : 'caution'} showIcon={false}>
                    {ocrConfidence}% {tx(language, 'conf.', 'विश्वास')}
                  </StatusLabel>
                </div>

                {ocrMode === 'VEHICLE' && vehicleDraft && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <TextField
                      id="ocr-vehicle-no"
                      label={tx(language, 'Vehicle Plate No', 'सवारी नम्बर प्लेट')}
                      value={vehicleDraft.vehicleNo ?? ''}
                      onChange={(e) =>
                        setVehicleDraft((prev) => ({ ...(prev ?? { rawText: ocrRawText }), vehicleNo: e.target.value }))
                      }
                      className="font-mono"
                    />
                    <TextField
                      id="ocr-driver-phone"
                      label={tx(language, 'Driver Phone', 'चालक फोन')}
                      value={vehicleDraft.driverPhone ?? ''}
                      onChange={(e) =>
                        setVehicleDraft((prev) => ({ ...(prev ?? { rawText: ocrRawText }), driverPhone: e.target.value }))
                      }
                      className="font-mono"
                    />
                    <TextField
                      id="ocr-driver-name"
                      label={tx(language, 'Driver Name', 'चालकको नाम')}
                      value={vehicleDraft.driverName ?? ''}
                      onChange={(e) =>
                        setVehicleDraft((prev) => ({ ...(prev ?? { rawText: ocrRawText }), driverName: e.target.value }))
                      }
                    />
                    <TextField
                      id="ocr-driver-lic"
                      label={tx(language, 'License No', 'लाइसेन्स नम्बर')}
                      value={vehicleDraft.driverLicenseNo ?? ''}
                      onChange={(e) =>
                        setVehicleDraft((prev) => ({ ...(prev ?? { rawText: ocrRawText }), driverLicenseNo: e.target.value }))
                      }
                      className="font-mono"
                    />
                  </div>
                )}

                {ocrMode !== 'VEHICLE' && productDraft && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="sm:col-span-2">
                      <TextField
                        id="ocr-prod-name"
                        label={tx(language, 'Product Name', 'सामानको नाम')}
                        value={productDraft.name ?? ''}
                        onChange={(e) =>
                          setProductDraft((prev) => ({ ...(prev ?? { rawText: ocrRawText }), name: e.target.value }))
                        }
                      />
                    </div>
                    <TextField
                      id="ocr-prod-barcode"
                      label={tx(language, 'Barcode', 'बारकोड')}
                      value={productDraft.barcode ?? ''}
                      onChange={(e) =>
                        setProductDraft((prev) => ({ ...(prev ?? { rawText: ocrRawText }), barcode: e.target.value }))
                      }
                      className="font-mono"
                    />
                    <TextField
                      id="ocr-prod-sku"
                      label={tx(language, 'SKU / Code', 'SKU / कोड')}
                      value={productDraft.sku ?? ''}
                      onChange={(e) =>
                        setProductDraft((prev) => ({ ...(prev ?? { rawText: ocrRawText }), sku: e.target.value }))
                      }
                      className="font-mono"
                    />
                    <TextField
                      id="ocr-prod-mrp"
                      label={tx(language, 'MRP / Rate (NPR)', 'MRP / दर (रु)')}
                      value={productDraft.mrp !== undefined ? String(productDraft.mrp) : ''}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setProductDraft((prev) => {
                          const next = { ...(prev ?? { rawText: ocrRawText }) };
                          if (Number.isFinite(val) && val > 0) {
                            next.mrp = val;
                          } else {
                            delete next.mrp;
                          }
                          return next;
                        });
                      }}
                      className="font-mono tabular-nums"
                    />
                    <TextField
                      id="ocr-prod-hs"
                      label={tx(language, 'HS Code', 'HS कोड')}
                      value={productDraft.hsCode ?? ''}
                      onChange={(e) =>
                        setProductDraft((prev) => ({ ...(prev ?? { rawText: ocrRawText }), hsCode: e.target.value }))
                      }
                      className="font-mono"
                    />
                  </div>
                )}

                <div className="flex justify-end">
                  <Button type="button" size="sm" variant="primary" onClick={handleApplyOcr}>
                    {tx(language, 'Use Extracted Details', 'विवरण प्रयोग गर्नुहोस्')}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {scanNote && <p className="text-xs text-status-caution">{scanNote}</p>}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void handleFileUpload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        {activeTab === 'BARCODE' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button variant="ghost" size="sm" onClick={() => fileInputRef.current?.click()}>
                <ImageUp className="w-3.5 h-3.5" aria-hidden="true" />
                {tx(language, 'Scan image', 'छवि स्क्यान')}
              </Button>
              {!manualMode && (
                <Button variant="ghost" size="sm" onClick={() => setManualMode(true)}>
                  <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Type code', 'कोड टाइप')}
                </Button>
              )}
              {allowContinuous && !manualMode && (
                <Button
                  variant={continuousMode ? 'secondary' : 'ghost'}
                  size="sm"
                  onClick={() => setContinuousMode((c) => !c)}
                >
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  {continuousMode
                    ? tx(language, 'Multi-scan ON', 'लगातार स्क्यान ON')
                    : tx(language, 'Multi-scan', 'लगातार स्क्यान')}
                </Button>
              )}
            </div>

            {manualMode ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setCameraError('');
                    setManualMode(false);
                  }}
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  {tx(language, 'Camera', 'क्यामेरा')}
                </Button>
                <Button size="sm" onClick={handleVerifyOrSubmit}>
                  {verifyResult
                    ? tx(language, 'Use Verified QR', 'प्रयोग गर्नुहोस्')
                    : tx(language, 'Verify / Submit', 'जाँच / पेश')}
                </Button>
              </div>
            ) : continuousMode ? (
              <Button variant="secondary" size="sm" onClick={onClose}>
                {tx(language, 'Done', 'सकियो')}
              </Button>
            ) : null}
          </div>
        )}
      </div>
    </Modal>
  );
}
