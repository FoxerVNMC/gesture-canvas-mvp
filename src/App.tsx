import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import type { HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  classifyGesture,
  CONFIGURABLE_GESTURES,
  drawHandSkeleton,
  GESTURE_LABELS,
  lerpHands,
  loadHandLandmarker,
  type ConfigurableGesture,
  type GestureType,
  type HandDetection,
} from './handTracker';
import {
  cloneDefaultSettings,
  EFFECT_OPTIONS,
  EffectsEngine,
  loadSettings,
  saveSettings,
  type GestureEffectConfig,
  type GestureSettings,
} from './effects';
import {
  connectAsStage,
  createRoomId,
  type SignalingStatus,
  type StageConnection,
} from './webrtc';

type SourceMode = 'none' | 'webcam' | 'phone';

// Throttle MediaPipe detection to ~22 FPS so the 60fps Canvas loop stays smooth
const DETECT_INTERVAL_MS = 45;

function getCoverRect(vw: number, vh: number, cw: number, ch: number) {
  const videoRatio = vw / vh;
  const canvasRatio = cw / ch;
  if (videoRatio > canvasRatio) {
    const dh = ch;
    const dw = ch * videoRatio;
    return { dx: (cw - dw) / 2, dy: 0, dw, dh };
  }
  const dw = cw;
  const dh = cw / videoRatio;
  return { dx: 0, dy: (ch - dh) / 2, dw, dh };
}

function mapLandmarksToCanvas(
  landmarks: NormalizedLandmark[],
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  cw: number,
  ch: number,
  mirrored: boolean,
): NormalizedLandmark[] {
  return landmarks.map((lm) => {
    const px = mirrored ? dx + (1 - lm.x) * dw : dx + lm.x * dw;
    const py = dy + lm.y * dh;
    return { x: px / cw, y: py / ch, z: lm.z, visibility: lm.visibility };
  });
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const effectsRef = useRef(new EffectsEngine());
  const localStreamRef = useRef<MediaStream | null>(null);
  const stageConnRef = useRef<StageConnection | null>(null);
  const lastVideoTimeRef = useRef(-1);
  const showSkeletonRef = useRef(true);
  const sourceModeRef = useRef<SourceMode>('none');

  const [sourceMode, setSourceMode] = useState<SourceMode>('none');
  const [gesture, setGesture] = useState<GestureType>('none');
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [modelStatus, setModelStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Settings drawer state (persisted in localStorage)
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<GestureSettings>(() => loadSettings());
  const settingsRef = useRef<GestureSettings>(settings);

  // Phone QR modal state
  const [qrOpen, setQrOpen] = useState(false);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [phoneUrl, setPhoneUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [signalingStatus, setSignalingStatus] = useState<SignalingStatus>('waiting');

  useEffect(() => {
    showSkeletonRef.current = showSkeleton;
  }, [showSkeleton]);

  useEffect(() => {
    sourceModeRef.current = sourceMode;
  }, [sourceMode]);

  useEffect(() => {
    settingsRef.current = settings;
    saveSettings(settings);
  }, [settings]);

  const updateGestureSetting = <K extends keyof GestureEffectConfig>(
    gestureKey: ConfigurableGesture,
    field: K,
    value: GestureEffectConfig[K],
  ) => {
    setSettings((prev) => ({
      ...prev,
      [gestureKey]: {
        ...prev[gestureKey],
        [field]: value,
      },
    }));
  };

  const handleResetSettings = () => {
    setSettings(cloneDefaultSettings());
  };

  const stopLocalWebcam = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
  };

  const stopPhoneConnection = () => {
    stageConnRef.current?.close();
    stageConnRef.current = null;
  };

  const ensureModelLoaded = async () => {
    if (landmarkerRef.current) return landmarkerRef.current;
    setModelStatus('loading');
    try {
      const lm = await loadHandLandmarker();
      landmarkerRef.current = lm;
      setModelStatus('ready');
      return lm;
    } catch {
      setModelStatus('error');
      setErrorMsg('Không thể tải mô hình MediaPipe. Vui lòng kiểm tra kết nối mạng.');
      return null;
    }
  };

  const attachStreamToVideo = async (stream: MediaStream) => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    try {
      await video.play();
    } catch {
      // Autoplay fallback: user already clicked a button
    }
  };

  const handleUseWebcam = async () => {
    setErrorMsg(null);
    stopPhoneConnection();
    setQrOpen(false);
    stopLocalWebcam();

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Trình duyệt không hỗ trợ camera hoặc đang thiếu HTTPS.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 24, max: 30 },
        },
        audio: false,
      });
      localStreamRef.current = stream;
      lastVideoTimeRef.current = -1;
      await attachStreamToVideo(stream);
      setSourceMode('webcam');
      effectsRef.current.clear();
      await ensureModelLoaded();
    } catch {
      setErrorMsg('Không thể mở webcam. Hãy cấp quyền camera cho trình duyệt.');
    }
  };

  const handleConnectPhone = async () => {
    setErrorMsg(null);
    stopLocalWebcam();
    stopPhoneConnection();

    const nextRoom = createRoomId();
    setRoomId(nextRoom);
    setQrOpen(true);
    setSignalingStatus('connecting');

    let origin = window.location.origin;
    const isLocalHttp =
      window.location.protocol === 'http:' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    if (isLocalHttp) {
      try {
        const res = await fetch('/api/lan-ip');
        const data = (await res.json()) as { ip?: string | null };
        if (data.ip) {
          const port = window.location.port ? `:${window.location.port}` : '';
          origin = `${window.location.protocol}//${data.ip}${port}`;
        }
      } catch {
        // Fallback to current origin
      }
    }

    const url = `${origin}/phone?room=${nextRoom}`;
    setPhoneUrl(url);
    try {
      const dataUrl = await QRCode.toDataURL(url, {
        width: 240,
        margin: 2,
        color: { dark: '#09090b', light: '#ffffff' },
      });
      setQrDataUrl(dataUrl);
    } catch {
      setQrDataUrl('');
    }

    stageConnRef.current = connectAsStage(nextRoom, {
      onStatus: (status) => {
        setSignalingStatus(status);
        if (status === 'connected') {
          setQrOpen(false);
        }
      },
      onStream: async (stream) => {
        lastVideoTimeRef.current = -1;
        await attachStreamToVideo(stream);
        setSourceMode('phone');
        effectsRef.current.clear();
        await ensureModelLoaded();
      },
      onPeerLeft: () => {
        if (sourceModeRef.current === 'phone') {
          setSourceMode('none');
          setGesture('none');
        }
      },
    });
  };

  const handleCloseQr = () => {
    setQrOpen(false);
    if (signalingStatus !== 'connected') {
      stopPhoneConnection();
    }
  };

  // Decoupled 60fps Canvas render loop + throttled (~22fps) MediaPipe detection with lerp smoothing
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let targetHands: HandDetection[] = [];
    let smoothedHands: HandDetection[] = [];
    let lastDetectTime = 0;
    let lastGestureShown: GestureType = 'none';

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const loop = (now: number) => {
      const width = canvas.width;
      const height = canvas.height;

      // Clear background
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, width, height);

      const video = videoRef.current;
      const mode = sourceModeRef.current;
      const hasVideo =
        mode !== 'none' &&
        video &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0;

      if (hasVideo && video) {
        const { dx, dy, dw, dh } = getCoverRect(video.videoWidth, video.videoHeight, width, height);

        // Draw subtle mirrored video backdrop so hand positions feel natural
        ctx.save();
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
        ctx.globalAlpha = 0.42;
        ctx.drawImage(video, width - (dx + dw), dy, dw, dh);
        ctx.restore();

        // Slight dark vignette to make neon effects pop
        ctx.fillStyle = 'rgba(9, 9, 11, 0.35)';
        ctx.fillRect(0, 0, width, height);

        // Run MediaPipe detection on throttled interval (~22 FPS)
        const landmarker = landmarkerRef.current;
        if (
          landmarker &&
          now - lastDetectTime >= DETECT_INTERVAL_MS &&
          video.currentTime !== lastVideoTimeRef.current
        ) {
          lastDetectTime = now;
          lastVideoTimeRef.current = video.currentTime;
          const result = landmarker.detectForVideo(video, now);
          targetHands = (result.landmarks ?? []).map((raw) => {
            const mapped = mapLandmarksToCanvas(raw, dx, dy, dw, dh, width, height, true);
            return {
              landmarks: mapped,
              gesture: classifyGesture(raw),
            };
          });

          const primaryGesture = targetHands[0]?.gesture ?? 'none';
          if (primaryGesture !== lastGestureShown) {
            lastGestureShown = primaryGesture;
            setGesture(primaryGesture);
          }
        }

        // Smoothly interpolate landmarks toward latest target every 60fps frame
        smoothedHands = lerpHands(smoothedHands, targetHands, 0.34);
      } else if (targetHands.length > 0 || smoothedHands.length > 0) {
        targetHands = [];
        smoothedHands = [];
        if (lastGestureShown !== 'none') {
          lastGestureShown = 'none';
          setGesture('none');
        }
      }

      // Render 2D Canvas effects using live settings ref
      effectsRef.current.updateAndRender(
        ctx,
        width,
        height,
        smoothedHands,
        now,
        settingsRef.current,
        false,
      );

      // Optional hand skeleton overlay
      if (showSkeletonRef.current) {
        for (const hand of smoothedHands) {
          drawHandSkeleton(ctx, hand.landmarks, width, height, false);
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      stopLocalWebcam();
      stopPhoneConnection();
    };
  }, []);

  const statusText: Record<SignalingStatus, string> = {
    connecting: 'Đang kết nối signaling...',
    waiting: 'Đang chờ điện thoại quét mã...',
    connected: 'Đã kết nối điện thoại',
    disconnected: 'Mất kết nối signaling',
    error: 'Lỗi kết nối WebSocket',
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-neutral-950 text-white">
      <video
        ref={videoRef}
        playsInline
        muted
        className="pointer-events-none fixed h-px w-px opacity-0"
      />
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Top-left: Gesture badge + Skeleton toggle */}
      <div className="fixed left-4 top-4 z-20 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 rounded-full border border-white/15 bg-black/55 px-4 py-2 text-sm font-medium backdrop-blur-md">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              gesture === 'none' ? 'bg-neutral-500' : 'bg-sky-400 shadow-[0_0_10px_#38bdf8]'
            }`}
          />
          <span>{GESTURE_LABELS[gesture]}</span>
          {modelStatus === 'loading' && (
            <span className="ml-1 text-xs text-amber-300">(Đang tải AI...)</span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowSkeleton((v) => !v)}
          className={`rounded-full border px-3.5 py-2 text-xs font-medium backdrop-blur-md transition cursor-pointer ${
            showSkeleton
              ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
              : 'border-white/15 bg-black/55 text-neutral-300 hover:bg-white/10'
          }`}
        >
          Khung xương: {showSkeleton ? 'Bật' : 'Tắt'}
        </button>
      </div>

      {/* Top-right: 2 camera source buttons + Settings gear button */}
      <div className="fixed right-4 top-4 z-20 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={handleUseWebcam}
          className={`rounded-full border px-4 py-2 text-sm font-medium backdrop-blur-md transition cursor-pointer ${
            sourceMode === 'webcam'
              ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-100'
              : 'border-white/20 bg-black/60 text-white hover:bg-white/15'
          }`}
        >
          Dùng Webcam máy tính
        </button>

        <button
          type="button"
          onClick={handleConnectPhone}
          className={`rounded-full border px-4 py-2 text-sm font-medium backdrop-blur-md transition cursor-pointer ${
            sourceMode === 'phone'
              ? 'border-violet-400/60 bg-violet-500/25 text-violet-100'
              : 'border-white/20 bg-black/60 text-white hover:bg-white/15'
          }`}
        >
          Kết nối điện thoại
        </button>

        <button
          type="button"
          onClick={() => setSettingsOpen((v) => !v)}
          title="Cài đặt cử chỉ & hiệu ứng"
          aria-label="Cài đặt cử chỉ & hiệu ứng"
          className={`flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md transition cursor-pointer ${
            settingsOpen
              ? 'border-sky-400/60 bg-sky-500/25 text-sky-100'
              : 'border-white/20 bg-black/60 text-neutral-200 hover:bg-white/15'
          }`}
        >
          <svg
            className="h-4 w-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </div>

      {/* Empty state center prompt */}
      {sourceMode === 'none' && !qrOpen && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col items-center justify-center px-6 text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-white/95 sm:text-4xl">
            GestureCanvas MVP
          </h1>
          <p className="mt-2 max-w-md text-sm text-neutral-400">
            Chọn <span className="text-white">Dùng Webcam máy tính</span> hoặc{' '}
            <span className="text-white">Kết nối điện thoại</span> ở góc trên bên phải để bắt đầu.
          </p>
        </div>
      )}

      {/* Subtle error toast */}
      {errorMsg && (
        <div className="fixed bottom-14 left-1/2 z-30 -translate-x-1/2 rounded-xl border border-rose-500/40 bg-rose-950/85 px-4 py-2 text-sm text-rose-100 backdrop-blur-md">
          {errorMsg}
        </div>
      )}

      {/* Subtle bottom legend of enabled gestures */}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-10 hidden max-w-[92vw] -translate-x-1/2 items-center gap-3 overflow-hidden whitespace-nowrap rounded-full border border-white/10 bg-black/45 px-5 py-1.5 text-xs text-neutral-300 backdrop-blur-md lg:flex">
        {CONFIGURABLE_GESTURES.filter((g) => settings[g].enabled && settings[g].effect !== 'none').map(
          (g) => {
            const label = GESTURE_LABELS[g].split(' (')[0];
            const effLabel =
              EFFECT_OPTIONS.find((o) => o.value === settings[g].effect)?.label.split(' (')[0] ??
              '';
            return (
              <span key={g}>
                {label}: <span className="text-white/85">{effLabel}</span>
              </span>
            );
          },
        )}
      </div>

      {/* Collapsible Settings Drawer */}
      {settingsOpen && (
        <aside className="fixed right-4 top-16 bottom-4 z-30 flex w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-white/15 bg-neutral-950/92 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Cài đặt cử chỉ & hiệu ứng</h2>
              <p className="text-[11px] text-neutral-400">Tự động lưu trên trình duyệt (localStorage)</p>
            </div>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="rounded-lg px-2 py-1 text-xs text-neutral-300 hover:bg-white/10 cursor-pointer"
            >
              Đóng
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {CONFIGURABLE_GESTURES.map((g) => {
              const cfg = settings[g];
              return (
                <div
                  key={g}
                  className={`rounded-xl border p-3 transition ${
                    cfg.enabled
                      ? 'border-white/12 bg-white/[0.04]'
                      : 'border-white/5 bg-white/[0.015] opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-medium text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cfg.enabled}
                        onChange={(e) => updateGestureSetting(g, 'enabled', e.target.checked)}
                        className="h-3.5 w-3.5 accent-sky-400"
                      />
                      <span>{GESTURE_LABELS[g]}</span>
                    </label>
                    <input
                      type="color"
                      value={cfg.color}
                      aria-label={`Màu cho ${GESTURE_LABELS[g]}`}
                      onChange={(e) => updateGestureSetting(g, 'color', e.target.value)}
                      className="h-6 w-8 cursor-pointer rounded border border-white/20 bg-transparent p-0"
                    />
                  </div>

                  <div className="mt-2.5">
                    <select
                      value={cfg.effect}
                      onChange={(e) =>
                        updateGestureSetting(g, 'effect', e.target.value as GestureEffectConfig['effect'])
                      }
                      className="w-full rounded-lg border border-white/15 bg-neutral-900 px-2.5 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                    >
                      {EFFECT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mt-2.5 grid grid-cols-2 gap-3 text-[11px] text-neutral-400">
                    <label className="flex flex-col gap-1">
                      <span>Cường độ: {cfg.intensity.toFixed(1)}x</span>
                      <input
                        type="range"
                        min={0.4}
                        max={2}
                        step={0.1}
                        value={cfg.intensity}
                        onChange={(e) =>
                          updateGestureSetting(g, 'intensity', Number(e.target.value))
                        }
                        className="accent-sky-400"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span>Cooldown: {cfg.cooldownMs}ms</span>
                      <input
                        type="range"
                        min={0}
                        max={1200}
                        step={40}
                        value={cfg.cooldownMs}
                        onChange={(e) =>
                          updateGestureSetting(g, 'cooldownMs', Number(e.target.value))
                        }
                        className="accent-sky-400"
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="border-t border-white/10 p-3">
            <button
              type="button"
              onClick={handleResetSettings}
              className="w-full rounded-xl border border-white/15 bg-white/10 py-2 text-xs font-medium text-white hover:bg-white/20 cursor-pointer"
            >
              Đặt lại mặc định (Reset to Defaults)
            </button>
          </div>
        </aside>
      )}

      {/* QR Code modal for connecting phone */}
      {qrOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-neutral-900 p-6 text-center shadow-2xl">
            <h2 className="text-lg font-semibold text-white">Kết nối camera điện thoại</h2>
            <p className="mt-1 text-xs text-neutral-400">
              Quét mã QR bằng điện thoại (phòng <span className="font-mono text-white">{roomId}</span>)
            </p>

            <div className="mx-auto my-5 flex h-60 w-60 items-center justify-center rounded-xl bg-white p-2">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="QR kết nối điện thoại" className="h-full w-full rounded-lg" />
              ) : (
                <span className="text-xs text-neutral-500">Đang tạo mã QR...</span>
              )}
            </div>

            {phoneUrl && (
              <p className="break-all rounded-lg bg-black/50 px-3 py-2 font-mono text-xs text-sky-300">
                {phoneUrl}
              </p>
            )}

            <p className="mt-3 text-xs text-neutral-300">{statusText[signalingStatus]}</p>

            <button
              type="button"
              onClick={handleCloseQr}
              className="mt-5 w-full rounded-xl border border-white/15 bg-white/10 py-2.5 text-sm font-medium text-white hover:bg-white/20 cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
