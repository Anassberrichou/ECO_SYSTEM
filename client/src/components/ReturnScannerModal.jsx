import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  X,
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Keyboard,
  Volume2,
  VolumeX,
  Undo2
} from 'lucide-react';
import { scanReturnParcel, undoReturnScan } from '../api';

// Real pre-bundled MP3 voices + Web Audio chime (100% reliable on Android, iPhone & PC)
const SOUND_URLS = {
  success: '/sounds/alhamdulillah.mp3',
  duplicate: '/sounds/attention-double.mp3',
  delivered: '/sounds/attention-livre.mp3',
  error: '/sounds/attention-erreur.mp3'
};

const audioCache = {};
function playVoiceMp3(key) {
  try {
    const url = SOUND_URLS[key] || SOUND_URLS.error;
    if (!audioCache[key]) {
      audioCache[key] = new Audio(url);
      audioCache[key].preload = 'auto';
    }
    const audio = audioCache[key];
    audio.currentTime = 0;
    audio.volume = 1.0;
    audio.play().catch(() => {});
  } catch {
    // ignore
  }
}

function playScanSound(type = 'success') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const tone = (freq, startOffset, duration, wave = 'sine', vol = 0.22) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave;
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(vol, ctx.currentTime + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + startOffset);
        osc.stop(ctx.currentTime + startOffset + duration);
      };

      if (type === 'success') {
        tone(880, 0, 0.14, 'triangle', 0.22);
        tone(1175, 0.11, 0.2, 'triangle', 0.24);
        navigator.vibrate?.(120);
        setTimeout(() => playVoiceMp3('success'), 160);
      } else if (type === 'duplicate') {
        tone(700, 0, 0.12, 'sawtooth', 0.2);
        tone(440, 0.14, 0.14, 'sawtooth', 0.2);
        navigator.vibrate?.([90, 60, 90]);
        setTimeout(() => playVoiceMp3('duplicate'), 200);
      } else if (type === 'delivered') {
        tone(620, 0, 0.14, 'sawtooth', 0.24);
        tone(340, 0.16, 0.2, 'sawtooth', 0.24);
        navigator.vibrate?.([140, 70, 180]);
        setTimeout(() => playVoiceMp3('delivered'), 220);
      } else {
        tone(620, 0, 0.14, 'sawtooth', 0.24);
        tone(340, 0.16, 0.2, 'sawtooth', 0.24);
        navigator.vibrate?.([140, 70, 180]);
        setTimeout(() => playVoiceMp3('error'), 220);
      }
    } else {
      playVoiceMp3(type);
    }
  } catch {
    playVoiceMp3(type);
  }
}

export function ReturnScannerModal({ isOpen, onClose, onScanSuccess }) {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [soundOn, setSoundOn] = useState(true);
  const [manualCode, setManualCode] = useState('');
  const [processing, setProcessing] = useState(false);
  const [lastResult, setLastResult] = useState(null);
  const [sessionItems, setSessionItems] = useState([]);

  const scannerRef = useRef(null);
  const lastScannedRef = useRef({ code: '', ts: 0 });
  const soundOnRef = useRef(true);
  const processingRef = useRef(false);

  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        await scannerRef.current.clear();
      } catch {
        // Ignore stop errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  };

  const handleCodeDetected = async (rawCode) => {
    const code = String(rawCode || '').trim();
    if (!code || processingRef.current) return;

    const now = Date.now();
    if (lastScannedRef.current.code === code && now - lastScannedRef.current.ts < 2200) {
      return;
    }
    lastScannedRef.current = { code, ts: now };
    processingRef.current = true;
    setProcessing(true);

    try {
      const res = await scanReturnParcel(code);
      if (res.success && res.status === 'SCANNED') {
        if (soundOnRef.current) playScanSound('success');
        const item = {
          id: res.order?.id || `${code}_${now}`,
          orderId: res.order?.id,
          code: res.code || code,
          produit: res.restoredProduit || res.order?.marchandise || '—',
          variante: res.restoredVariante || res.order?.variante || 'Standard',
          qty: res.qty || 1,
          client: res.order?.destinataire || '',
          isExchange: Boolean(res.isExchange),
          time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        };
        setLastResult({ type: 'success', message: res.message, item });
        setSessionItems(prev => [item, ...prev]);
        onScanSuccess?.();
      } else if (res.status === 'DUPLICATE') {
        if (soundOnRef.current) playScanSound('duplicate');
        setLastResult({ type: 'duplicate', message: res.message || `Déjà scanné (${code}) !` });
      } else if (res.status === 'ALREADY_DELIVERED') {
        if (soundOnRef.current) playScanSound('delivered');
        setLastResult({ type: 'error', message: res.message || `Colis déjà livré (${code}) !` });
      } else {
        if (soundOnRef.current) playScanSound('error');
        setLastResult({ type: 'error', message: res.message || `Colis "${code}" introuvable.` });
      }
    } catch (err) {
      if (soundOnRef.current) playScanSound('error');
      setLastResult({ type: 'error', message: 'Erreur de connexion au serveur.' });
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  };

  const startCamera = async () => {
    setCameraError('');
    await stopCamera();
    try {
      const html5QrCode = new Html5Qrcode('return-qr-reader', {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.ITF,
          Html5QrcodeSupportedFormats.UPC_A
        ],
        verbose: false
      });
      scannerRef.current = html5QrCode;
      await html5QrCode.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 260, height: 150 },
          aspectRatio: 1.5
        },
        (decodedText) => {
          handleCodeDetected(decodedText);
        },
        () => {}
      );
      setCameraActive(true);
    } catch (err) {
      console.error('Camera start error:', err);
      setCameraError(
        "Impossible d'ouvrir la caméra. Autorisez l'accès caméra dans votre navigateur (Chrome/Safari) ou utilisez la saisie manuelle ci-dessous."
      );
      setCameraActive(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        startCamera();
      }, 200);
      return () => {
        clearTimeout(timer);
        stopCamera();
      };
    } else {
      stopCamera();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    handleCodeDetected(manualCode.trim());
    setManualCode('');
  };

  const handleUndoSessionItem = async (item) => {
    if (!item.orderId) return;
    if (!window.confirm(`Annuler le scan de ${item.code} et retirer +${item.qty} du stock ?`)) return;
    try {
      const res = await undoReturnScan(item.orderId);
      if (res.success) {
        setSessionItems(prev => prev.filter(i => i.orderId !== item.orderId));
        setLastResult({ type: 'duplicate', message: `↩️ Scan annulé pour ${item.code}` });
        onScanSuccess?.();
      }
    } catch {
      // ignore
    }
  };

  if (!isOpen) return null;

  const totalPieces = sessionItems.reduce((s, i) => s + (Number(i.qty) || 1), 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl overflow-hidden max-h-[94vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base">Scanner Retours ➜ Stock</h3>
              <p className="text-[11px] text-slate-400">
                Scannez le code-barres / QR du bon de livraison (Maberr & Forcelog)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => playScanSound('success')}
              title="Tester le son الحمد لله"
              className="px-2.5 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[10px] font-bold cursor-pointer"
            >
              🔊 Test
            </button>
            <button
              type="button"
              onClick={() => setSoundOn(s => !s)}
              title={soundOn ? 'Couper le bip' : 'Activer le bip'}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-rose-400" />}
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {/* Camera Viewport */}
          <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 min-h-[210px] flex items-center justify-center">
            <div id="return-qr-reader" className="w-full" />
            {!cameraActive && !cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
                <Camera className="w-8 h-8 animate-pulse text-emerald-400" />
                <span>Activation de la caméra...</span>
              </div>
            )}
            {cameraError && (
              <div className="p-4 text-center space-y-2">
                <CameraOff className="w-8 h-8 text-rose-400 mx-auto" />
                <p className="text-xs text-rose-300">{cameraError}</p>
                <button
                  type="button"
                  onClick={startCamera}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  Réessayer la caméra
                </button>
              </div>
            )}
          </div>

          {/* Live Feedback Banner */}
          {lastResult && (
            <div
              className={`p-3.5 rounded-2xl border flex items-start gap-2.5 text-xs font-bold ${
                lastResult.type === 'success'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : lastResult.type === 'duplicate'
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              {lastResult.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : lastResult.type === 'duplicate' ? (
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
              )}
              <span>{lastResult.message}</span>
            </div>
          )}

          {/* Manual / USB Barcode Scanner Input */}
          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Keyboard className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Saisie manuelle ou douchette USB (ex: VP372, ASI12)..."
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 font-mono font-bold"
              />
            </div>
            <button
              type="submit"
              disabled={processing || !manualCode.trim()}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {processing ? '...' : 'Valider'}
            </button>
          </form>

          {/* Current Session Summary */}
          <div className="bg-slate-50 rounded-2xl border border-slate-200/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-slate-800">
                Session en cours : {sessionItems.length} colis
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-black">
                +{totalPieces} pièce{totalPieces > 1 ? 's' : ''} en stock
              </span>
            </div>

            {sessionItems.length === 0 ? (
              <p className="text-[11px] text-slate-400 text-center py-2">
                Pointez la caméra sur le code-barres du bon de livraison pour commencer.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {sessionItems.map((it) => (
                  <div
                    key={it.id}
                    className="bg-white rounded-xl border border-slate-200/80 px-3 py-2 flex items-center justify-between text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-black text-slate-900">
                        {it.code}{' '}
                        <span className="font-sans font-bold text-emerald-700">
                          • {it.produit} ({it.variante}) +{it.qty}
                        </span>
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {it.client} • {it.time}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUndoSessionItem(it)}
                      title="Annuler ce scan"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
