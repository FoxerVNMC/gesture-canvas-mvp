import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import type { HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  classifyGesture,
  drawHandSkeleton,
  GESTURE_LABELS,
  loadHandLandmarker,
  type GestureType,
  type HandDetection,
} from './handTracker';
import { EffectsEngine } from './effects';
import {
  connectAsStage,
  createRoomId,
  type SignalingStatus,
  type StageConnection,
} from './webrtc';

type SourceMode = 'none' | 'webcam' | 'phone';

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
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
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

  // Main 60fps render & MediaPipe detection loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastHands: HandDetection[] = [];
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
        mode !== 'none' && video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0;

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

        // Run MediaPipe detection when a new video frame arrives
        const landmarker = landmarkerRef.current;
        if (landmarker && video.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = video.currentTime;
          const result = landmarker.detectForVideo(video, now);
          lastHands = (result.landmarks ?? []).map((raw) => {
            const mapped = mapLandmarksToCanvas(raw, dx, dy, dw, dh, width, height, true);
            return {
              landmarks: mapped,
              gesture: classifyGesture(raw),
            };
          });

          const primaryGesture = lastHands[0]?.gesture ?? 'none';
          if (primaryGesture !== lastGestureShown) {
            lastGestureShown = primaryGesture;
            setGesture(primaryGesture);
          }
        }
      } else if (lastHands.length > 0) {
        lastHands = [];
        if (lastGestureShown !== 'none') {
          lastGestureShown = 'none';
          setGesture('none');
        }
      }

      // Render 2D Canvas effects (coordinates already mapped & mirrored to canvas)
      effectsRef.current.updateAndRender(ctx, width, height, lastHands, now, false);

      // Optional hand skeleton overlay
      if (showSkeletonRef.current) {
        for (const hand of lastHands) {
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
      <video ref={videoRef} playsInline muted className="pointer-events-none fixed opacity-0 w-px h-px" />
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

      {/* Top-right: 2 simple camera source buttons */}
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

      {/* Subtle bottom legend of the 4 fixed gestures */}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-10 hidden -translate-x-1/2 items-center gap-4 rounded-full border border-white/10 bg-black/45 px-5 py-1.5 text-xs text-neutral-300 backdrop-blur-md sm:flex">
        <span>✋ Xòe tay: Hạt sáng</span>
        <span>✊ Nắm tay: Hút hạt</span>
        <span>☝️ 1 ngón: Vệt neon</span>
        <span>✌️ Chữ V: Sóng xung kích</span>
      </div>

      {/* QR Code modal for connecting phone */}
      {qrOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-neutral-900 p-6 text-center shadow-2xl">
            <h2 className="text-lg font-semibold text-white">Kết nối camera điện thoại</h2>
            <p className="mt-1 text-xs text-neutral-400">
              Quét mã QR bằng điện thoại cùng mạng Wi-Fi (phòng <span className="font-mono text-white">{roomId}</span>)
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
