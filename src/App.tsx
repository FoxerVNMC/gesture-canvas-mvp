import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import type { HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  BUILTIN_GESTURES,
  classifyGesture,
  detectShrineHandSign,
  drawHandSkeleton,
  getGestureLabel,
  getPalmCenter,
  getVideoRect,
  lerpHands,
  loadCustomGestures,
  loadHandLandmarker,
  mapLandmarksToCanvas,
  saveCustomGestures,
  type CustomGestureDef,
  type FitMode,
  type GestureId,
  type HandDetection,
} from './handTracker';
import {
  cloneDefaultSettings,
  createDefaultCustomEffectConfig,
  EFFECT_OPTIONS,
  EffectsEngine,
  loadSettings,
  saveSettings,
  type GestureEffectConfig,
  type GestureSettings,
} from './effects';
import {
  ComboEngine,
  loadCombos,
  saveCombos,
  type ComboDef,
  type ComboProgressState,
} from './comboEngine';
import {
  DomainEngine,
  loadDomainConfig,
  saveDomainConfig,
  type DomainConfig,
  type DomainHudState,
} from './domainEngine';
import { AudioEngine } from './audioEngine';
import { deleteMediaAsset } from './mediaStore';
import {
  connectAsStage,
  createRoomId,
  type SignalingStatus,
  type StageConnection,
} from './webrtc';
import SettingsDrawer from './SettingsDrawer';

type SourceMode = 'none' | 'webcam' | 'phone';

// Throttle MediaPipe detection to ~18 FPS (55ms) so 60fps Canvas loop stays silky smooth
const DETECT_INTERVAL_MS = 55;

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const effectsRef = useRef(new EffectsEngine());
  const audioRef = useRef(new AudioEngine());
  const comboEngineRef = useRef(new ComboEngine());
  const domainEngineRef = useRef(new DomainEngine());
  const localStreamRef = useRef<MediaStream | null>(null);
  const stageConnRef = useRef<StageConnection | null>(null);
  const lastVideoTimeRef = useRef(-1);
  const latestRawLandmarksRef = useRef<NormalizedLandmark[] | null>(null);
  const showSkeletonRef = useRef(true);
  const sourceModeRef = useRef<SourceMode>('none');
  const fitModeRef = useRef<FitMode>('contain');
  const phoneFacingModeRef = useRef<'user' | 'environment'>('environment');
  const testComboTimersRef = useRef<number[]>([]);
  const domainHudRef = useRef<DomainHudState>({
    active: false,
    chargeProgress: 0,
    remainingMs: 0,
    elapsedMs: 0,
    durationMs: 6500,
  });

  const [sourceMode, setSourceMode] = useState<SourceMode>('none');
  const [fitMode, setFitMode] = useState<FitMode>('contain');
  const [gesture, setGesture] = useState<GestureId>('none');
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [muted, setMuted] = useState(false);
  const [comboHud, setComboHud] = useState<ComboProgressState | null>(null);
  const [domainHud, setDomainHud] = useState<DomainHudState>(domainHudRef.current);
  const [modelStatus, setModelStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Settings, custom gestures, combos & domain persisted in localStorage
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<GestureSettings>(() => loadSettings());
  const [customGestures, setCustomGestures] = useState<CustomGestureDef[]>(() =>
    loadCustomGestures(),
  );
  const [combos, setCombos] = useState<ComboDef[]>(() => loadCombos());
  const [domainConfig, setDomainConfig] = useState<DomainConfig>(() => loadDomainConfig());

  const settingsRef = useRef<GestureSettings>(settings);
  const customGesturesRef = useRef<CustomGestureDef[]>(customGestures);
  const combosRef = useRef<ComboDef[]>(combos);
  const domainConfigRef = useRef<DomainConfig>(domainConfig);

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
    fitModeRef.current = fitMode;
  }, [fitMode]);

  useEffect(() => {
    audioRef.current.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    settingsRef.current = settings;
    saveSettings(settings);
    audioRef.current.preload(settings);
  }, [settings]);

  useEffect(() => {
    customGesturesRef.current = customGestures;
    saveCustomGestures(customGestures);
  }, [customGestures]);

  useEffect(() => {
    combosRef.current = combos;
    saveCombos(combos);
  }, [combos]);

  useEffect(() => {
    domainConfigRef.current = domainConfig;
    saveDomainConfig(domainConfig);
  }, [domainConfig]);

  const handleTriggerDomain = () => {
    const now = performance.now();
    const ok = domainEngineRef.current.activate(domainConfigRef.current, now);
    if (ok && domainConfigRef.current.audioAssetId) {
      void audioRef.current.testPlay(
        domainConfigRef.current.audioAssetId,
        domainConfigRef.current.audioVolume,
      );
    }
  };

  const handleFireHollowPurple = () => {
    const now = performance.now();
    const width = window.innerWidth;
    const height = window.innerHeight;
    const ev = comboEngineRef.current.forceCompleteHollowPurple(combosRef.current, now);
    if (ev) {
      const lm = latestRawLandmarksRef.current;
      const ax = width / 2;
      const ay = lm ? height * 0.48 : height / 2;
      effectsRef.current.triggerComboStep(
        'hp_detonate',
        ev.step.color,
        ax,
        ay,
        0,
        -2,
        width,
        height,
        now,
      );
      if (ev.step.audioAssetId) {
        void audioRef.current.testPlay(ev.step.audioAssetId, ev.step.audioVolume ?? 1);
      }
      setComboHud(comboEngineRef.current.getActiveHud());
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleFireHollowPurple();
      } else if (e.key === 'd' || e.key === 'D') {
        handleTriggerDomain();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const updateGestureSetting = <K extends keyof GestureEffectConfig>(
    gestureId: string,
    field: K,
    value: GestureEffectConfig[K],
  ) => {
    setSettings((prev) => ({
      ...prev,
      [gestureId]: {
        ...(prev[gestureId] ?? createDefaultCustomEffectConfig()),
        [field]: value,
      },
    }));
  };

  const handleSaveCustomGesture = (nextGesture: CustomGestureDef) => {
    setCustomGestures((prev) => {
      const exists = prev.some((g) => g.id === nextGesture.id);
      return exists ? prev.map((g) => (g.id === nextGesture.id ? nextGesture : g)) : [...prev, nextGesture];
    });
    setSettings((prev) =>
      prev[nextGesture.id]
        ? prev
        : { ...prev, [nextGesture.id]: createDefaultCustomEffectConfig() },
    );
  };

  const handleDeleteCustomGesture = (gestureId: string) => {
    const cfg = settingsRef.current[gestureId];
    if (cfg?.mediaAssetId) void deleteMediaAsset(cfg.mediaAssetId);
    if (cfg?.audioAssetId) void deleteMediaAsset(cfg.audioAssetId);

    setCustomGestures((prev) => prev.filter((g) => g.id !== gestureId));
    setSettings((prev) => {
      const next = { ...prev };
      delete next[gestureId];
      return next;
    });
  };

  const handleResetSettings = () => {
    const defaults = cloneDefaultSettings();
    setSettings(() => {
      const next: GestureSettings = { ...defaults };
      for (const cg of customGesturesRef.current) {
        next[cg.id] = createDefaultCustomEffectConfig();
      }
      return next;
    });
  };

  const handleTestGesture = (gestureId: string) => {
    const cfg = settingsRef.current[gestureId];
    if (!cfg) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    effectsRef.current.triggerTest(gestureId, cfg, width, height, performance.now());
    if (cfg.audioAssetId) {
      void audioRef.current.testPlay(cfg.audioAssetId, cfg.audioVolume ?? 0.8);
    }
  };

  const handleTestCombo = (combo: ComboDef) => {
    testComboTimersRef.current.forEach((id) => window.clearTimeout(id));
    testComboTimersRef.current = [];
    const width = window.innerWidth;
    const height = window.innerHeight;

    combo.steps.forEach((step, idx) => {
      const timer = window.setTimeout(() => {
        const now = performance.now();
        const isLast = idx === combo.steps.length - 1;
        setComboHud({
          comboId: combo.id,
          comboName: combo.name,
          currentStepIndex: isLast ? combo.steps.length : idx + 1,
          totalSteps: combo.steps.length,
          stepLabels: combo.steps.map((s) => s.phaseLabel),
          expiresAt: now + (isLast ? 2000 : 1200),
          completedAt: isLast ? now : undefined,
        });
        effectsRef.current.triggerComboStep(
          step.effect,
          step.color,
          width / 2,
          height / 2,
          0,
          -1,
          width,
          height,
          now,
        );
        if (step.audioAssetId) {
          void audioRef.current.testPlay(step.audioAssetId, step.audioVolume ?? 0.9);
        }
        if (isLast) {
          const clearTimer = window.setTimeout(() => setComboHud(null), 2000);
          testComboTimersRef.current.push(clearTimer);
        }
      }, idx * 720);
      testComboTimersRef.current.push(timer);
    });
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
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 24, max: 30 },
        },
        audio: false,
      });
      localStreamRef.current = stream;
      lastVideoTimeRef.current = -1;
      await attachStreamToVideo(stream);
      setSourceMode('webcam');
      effectsRef.current.clear();
      comboEngineRef.current.reset();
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
      onMeta: (meta) => {
        if (meta.facingMode) {
          phoneFacingModeRef.current = meta.facingMode;
        }
      },
      onStream: async (stream) => {
        lastVideoTimeRef.current = -1;
        await attachStreamToVideo(stream);
        setSourceMode('phone');
        effectsRef.current.clear();
        comboEngineRef.current.reset();
        await ensureModelLoaded();
      },
      onPeerLeft: () => {
        if (sourceModeRef.current === 'phone') {
          setSourceMode('none');
          setGesture('none');
          setComboHud(null);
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

  // Decoupled 60fps Canvas render loop + throttled (~18fps) MediaPipe detection with lerp smoothing
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let cssW = window.innerWidth;
    let cssH = window.innerHeight;
    let targetHands: HandDetection[] = [];
    let smoothedHands: HandDetection[] = [];
    let lastDetectTime = 0;
    let lastGestureShown: GestureId = 'none';
    let lastHudKey = '';

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cssW = window.innerWidth;
      cssH = window.innerHeight;
      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const loop = (now: number) => {
      const width = cssW;
      const height = cssH;

      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, width, height);

      // Apply damped screen shake during Hollow Purple charge & detonation
      const shake = effectsRef.current.getScreenShakeOffset();
      ctx.save();
      ctx.translate(shake.x, shake.y);

      const video = videoRef.current;
      const mode = sourceModeRef.current;
      const mirrored =
        mode === 'webcam' || (mode === 'phone' && phoneFacingModeRef.current === 'user');
      const hasVideo =
        mode !== 'none' &&
        video &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0;

      if (hasVideo && video) {
        const videoRect = getVideoRect(
          video.videoWidth,
          video.videoHeight,
          width,
          height,
          fitModeRef.current,
        );

        ctx.save();
        ctx.globalAlpha = 0.52;
        if (mirrored) {
          ctx.translate(width, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(
            video,
            width - (videoRect.x + videoRect.width),
            videoRect.y,
            videoRect.width,
            videoRect.height,
          );
        } else {
          ctx.drawImage(video, videoRect.x, videoRect.y, videoRect.width, videoRect.height);
        }
        ctx.restore();

        ctx.fillStyle = 'rgba(9, 9, 11, 0.25)';
        ctx.fillRect(0, 0, width, height);

        const landmarker = landmarkerRef.current;
        if (
          landmarker &&
          now - lastDetectTime >= DETECT_INTERVAL_MS &&
          video.currentTime !== lastVideoTimeRef.current
        ) {
          lastDetectTime = now;
          lastVideoTimeRef.current = video.currentTime;
          const result = landmarker.detectForVideo(video, now);
          const rawHands = result.landmarks ?? [];
          latestRawLandmarksRef.current = rawHands[0] ?? null;

          targetHands = rawHands.map((raw, idx) => {
            const mapped = mapLandmarksToCanvas(raw, videoRect, mirrored);
            const prevG = targetHands[idx]?.gesture ?? 'none';
            const classified = classifyGesture(raw, customGesturesRef.current, prevG);
            return {
              landmarks: mapped,
              gesture: classified.gesture,
              confidence: classified.confidence,
            };
          });

          const activeSet = new Set<string>(
            targetHands.map((h) => h.gesture).filter((g) => g !== 'none'),
          );
          audioRef.current.syncGestures(activeSet, settingsRef.current, now);

          const primaryHand = targetHands[0];
          const primaryGesture = primaryHand?.gesture ?? 'none';
          if (primaryGesture !== lastGestureShown) {
            lastGestureShown = primaryGesture;
            setGesture(primaryGesture);
          }

          // Update Gesture Sequence / Combo Engine using exact CSS-pixel coordinates + palm size
          const palm = primaryHand ? getPalmCenter(primaryHand.landmarks) : { x: width / 2, y: height / 2 };
          const palmSizePx = primaryHand
            ? Math.hypot(
                primaryHand.landmarks[0].x - primaryHand.landmarks[9].x,
                primaryHand.landmarks[0].y - primaryHand.landmarks[9].y,
              )
            : 0;
          const { triggered, hud } = comboEngineRef.current.update(
            combosRef.current,
            primaryGesture,
            palm.x,
            palm.y,
            palmSizePx,
            now,
          );

          for (const ev of triggered) {
            let ax = palm.x;
            let ay = palm.y;
            if (primaryHand) {
              if (ev.step.effect === 'hp_blue') {
                ax = primaryHand.landmarks[8].x;
                ay = primaryHand.landmarks[8].y;
              } else if (ev.step.effect === 'hp_red') {
                ax = primaryHand.landmarks[12].x;
                ay = primaryHand.landmarks[12].y;
              } else if (ev.step.effect === 'hp_purple' || ev.step.effect === 'hp_detonate') {
                ax = (primaryHand.landmarks[8].x + primaryHand.landmarks[12].x) * 0.5;
                ay = (primaryHand.landmarks[8].y + primaryHand.landmarks[12].y) * 0.5;
              }
            }

            effectsRef.current.triggerComboStep(
              ev.step.effect,
              ev.step.color,
              ax,
              ay,
              ev.vx,
              ev.vy,
              width,
              height,
              now,
            );
            if (ev.step.audioAssetId) {
              void audioRef.current.testPlay(ev.step.audioAssetId, ev.step.audioVolume ?? 0.9);
            }
          }

          const hudKey = hud ? `${hud.comboId}:${hud.currentStepIndex}:${Boolean(hud.completedAt)}` : '';
          if (hudKey !== lastHudKey) {
            lastHudKey = hudKey;
            setComboHud(hud);
          }

          // Detect two-hand Malevolent Shrine sign (held ~400ms with grace frames)
          const shrineSign = detectShrineHandSign(rawHands);
          const domainRes = domainEngineRef.current.update(shrineSign, domainConfigRef.current, now);
          domainHudRef.current = domainRes.hud;
          if (domainRes.justActivated && domainConfigRef.current.audioAssetId) {
            void audioRef.current.testPlay(
              domainConfigRef.current.audioAssetId,
              domainConfigRef.current.audioVolume,
            );
          }
          setDomainHud(domainRes.hud);
        }

        // Fast lerp keeps 60fps skeleton & orb tracking silky smooth between 18fps detections
        smoothedHands = lerpHands(smoothedHands, targetHands, 0.42);
      } else if (targetHands.length > 0 || smoothedHands.length > 0) {
        latestRawLandmarksRef.current = null;
        targetHands = [];
        smoothedHands = [];
        audioRef.current.syncGestures(new Set(), settingsRef.current, now);
        if (lastGestureShown !== 'none') {
          lastGestureShown = 'none';
          setGesture('none');
        }
      }

      // Keep active Domain Expansion timer smooth even without new hand-detection frames
      if (domainEngineRef.current.isActive(now)) {
        const res = domainEngineRef.current.update(false, domainConfigRef.current, now);
        domainHudRef.current = res.hud;
        if (Math.floor(now / 120) !== Math.floor((now - 16) / 120)) {
          setDomainHud(res.hud);
        }
      } else if (domainHudRef.current.active) {
        const res = domainEngineRef.current.update(false, domainConfigRef.current, now);
        domainHudRef.current = res.hud;
        setDomainHud(res.hud);
      }

      effectsRef.current.updateAndRender(
        ctx,
        width,
        height,
        smoothedHands,
        now,
        settingsRef.current,
        domainHudRef.current,
      );

      if (showSkeletonRef.current) {
        for (const hand of smoothedHands) {
          drawHandSkeleton(ctx, hand.landmarks);
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      testComboTimersRef.current.forEach((id) => window.clearTimeout(id));
      stopLocalWebcam();
      stopPhoneConnection();
      audioRef.current.stopAll();
    };
  }, []);

  const statusText: Record<SignalingStatus, string> = {
    connecting: 'Đang kết nối signaling...',
    waiting: 'Đang chờ điện thoại quét mã...',
    connected: 'Đã kết nối điện thoại',
    disconnected: 'Mất kết nối signaling',
    error: 'Lỗi kết nối WebSocket',
  };

  const legendGestureIds = [...BUILTIN_GESTURES, ...customGestures.map((g) => g.id)].filter(
    (id) => settings[id]?.enabled && settings[id]?.effect !== 'none',
  );

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-neutral-950 text-white">
      <video
        ref={videoRef}
        playsInline
        muted
        className="pointer-events-none fixed h-px w-px opacity-0"
      />
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Top-left: Gesture badge + Skeleton toggle + Fit/Fill + Mute */}
      <div className="fixed left-4 top-4 z-20 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 rounded-full border border-white/15 bg-black/55 px-4 py-2 text-sm font-medium backdrop-blur-md">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              gesture === 'none' ? 'bg-neutral-500' : 'bg-sky-400 shadow-[0_0_10px_#38bdf8]'
            }`}
          />
          <span>{getGestureLabel(gesture, customGestures)}</span>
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

        <button
          type="button"
          onClick={() => setFitMode((v) => (v === 'contain' ? 'cover' : 'contain'))}
          title="Chuyển chế độ khung hình Fit (không cắt góc) / Fill (tràn màn hình)"
          className="rounded-full border border-white/15 bg-black/55 px-3 py-2 text-xs font-medium text-neutral-200 backdrop-blur-md hover:bg-white/10 cursor-pointer"
        >
          {fitMode === 'contain' ? 'Khung: Fit' : 'Khung: Fill'}
        </button>

        <button
          type="button"
          onClick={() => setMuted((v) => !v)}
          className={`rounded-full border px-3 py-2 text-xs font-medium backdrop-blur-md transition cursor-pointer ${
            muted
              ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
              : 'border-white/15 bg-black/55 text-neutral-300 hover:bg-white/10'
          }`}
        >
          {muted ? '🔇 Tắt tiếng' : '🔊 Âm thanh'}
        </button>

        <button
          type="button"
          onClick={handleTriggerDomain}
          title="Kích hoạt Lãnh Địa: Phục Ma Ngự Trù Tử (hoặc phím D / chắp 2 tay)"
          className={`rounded-full border px-3 py-2 text-xs font-semibold backdrop-blur-md transition cursor-pointer ${
            domainHud.active
              ? 'border-rose-400 bg-rose-600/45 text-white shadow-[0_0_16px_rgba(239,68,68,0.65)]'
              : 'border-rose-500/40 bg-rose-950/55 text-rose-200 hover:bg-rose-900/65'
          }`}
        >
          ⛩️ Domain (D)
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
          title="Cài đặt cử chỉ, hiệu ứng, combos & âm thanh"
          aria-label="Cài đặt cử chỉ, hiệu ứng, combos & âm thanh"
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

      {/* Active Malevolent Shrine Domain Expansion Banner */}
      {domainHud.active && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-20 -translate-x-1/2 rounded-2xl border border-rose-500/65 bg-black/80 px-5 py-2 text-center shadow-[0_0_28px_rgba(220,38,38,0.55)] backdrop-blur-md">
          <div className="text-sm font-bold tracking-wider text-rose-200">
            領域展開 · 伏魔御廚子
          </div>
          <div className="mt-0.5 text-[11px] font-medium text-rose-100/90">
            Malevolent Shrine (Phục Ma Ngự Trù Tử) · {(domainHud.remainingMs / 1000).toFixed(1)}s
          </div>
        </div>
      )}

      {/* Live Combo Progress HUD (shown when a sequence is active) */}
      {comboHud && !domainHud.active && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-20 -translate-x-1/2 rounded-2xl border border-violet-400/45 bg-black/75 px-4 py-2.5 shadow-[0_0_25px_rgba(168,85,247,0.35)] backdrop-blur-md">
          <div className="flex items-center justify-center gap-2 text-xs font-semibold text-violet-200">
            <span>🟣 {comboHud.comboName}</span>
            <span className="rounded-full bg-violet-500/30 px-2 py-0.5 text-[10px] text-white">
              {comboHud.currentStepIndex}/{comboHud.totalSteps}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1 text-[10px]">
            {comboHud.stepLabels.map((label, idx) => {
              const done = idx < comboHud.currentStepIndex;
              const current = idx === comboHud.currentStepIndex;
              return (
                <span key={idx} className="flex items-center gap-1">
                  <span
                    className={`rounded-full px-2 py-0.5 font-medium transition ${
                      done
                        ? 'bg-violet-500/80 text-white'
                        : current
                          ? 'border border-sky-400/80 bg-sky-500/25 text-sky-100'
                          : 'bg-white/10 text-neutral-400'
                    }`}
                  >
                    {idx + 1}/{comboHud.totalSteps} {label}
                  </span>
                  {idx < comboHud.stepLabels.length - 1 && (
                    <span className="text-neutral-500">→</span>
                  )}
                </span>
              );
            })}
          </div>
          {comboHud.isPurpleCharged && (
            <p className="mt-1.5 text-center text-[10px] font-medium text-fuchsia-200">
              ⚡ Đẩy tay / Open Palm / Fist / phím Space để bắn!
            </p>
          )}
        </div>
      )}

      {/* Empty state center prompt */}
      {sourceMode === 'none' && !qrOpen && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col items-center justify-center px-6 text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-white/95 sm:text-4xl">
            GestureCanvas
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

      {/* Subtle bottom legend */}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-10 hidden max-w-[92vw] -translate-x-1/2 items-center gap-3 overflow-hidden whitespace-nowrap rounded-full border border-white/10 bg-black/45 px-5 py-1.5 text-xs text-neutral-300 backdrop-blur-md lg:flex">
        {legendGestureIds.slice(0, 6).map((id) => {
          const label = getGestureLabel(id, customGestures).split(' (')[0];
          const effLabel =
            EFFECT_OPTIONS.find((o) => o.value === settings[id]?.effect)?.label.split(' (')[0] ?? '';
          return (
            <span key={id}>
              {label}: <span className="text-white/85">{effLabel}</span>
            </span>
          );
        })}
      </div>

      {/* Settings Drawer (Effects + Combos + Domain + Custom Gesture Builder) */}
      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        customGestures={customGestures}
        combos={combos}
        domainConfig={domainConfig}
        muted={muted}
        onToggleMute={() => setMuted((v) => !v)}
        onUpdateSetting={updateGestureSetting}
        onResetDefaults={handleResetSettings}
        getLatestLandmarks={() => latestRawLandmarksRef.current}
        onSaveCustomGesture={handleSaveCustomGesture}
        onDeleteCustomGesture={handleDeleteCustomGesture}
        onTestGesture={handleTestGesture}
        onChangeCombos={setCombos}
        onTestCombo={handleTestCombo}
        onChangeDomainConfig={setDomainConfig}
        onTriggerDomain={handleTriggerDomain}
      />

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
