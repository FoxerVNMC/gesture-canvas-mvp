import { useEffect, useMemo, useRef, useState } from 'react';
import { connectAsPhone, type PhoneConnection, type SignalingStatus } from './webrtc';

interface ZoomCapability {
  min?: number;
  max?: number;
  step?: number;
}

type ExtendedCapabilities = MediaTrackCapabilities & {
  zoom?: ZoomCapability;
};

async function getWideCameraConstraints(mode: 'user' | 'environment'): Promise<MediaStreamConstraints> {
  const baseVideo: MediaTrackConstraints = {
    width: { ideal: 1280 },
    height: { ideal: 720 },
    frameRate: { ideal: 24, max: 30 },
  };

  // Prefer ultra-wide / wide rear lens if labeled and already permitted
  if (mode === 'environment' && navigator.mediaDevices?.enumerateDevices) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput' && d.label);
      const ultraWide = videoInputs.find((d) =>
        /ultra[\s-]?wide|0\.5x|0\.6x|back.*wide/i.test(d.label),
      );
      if (ultraWide?.deviceId) {
        return {
          video: { ...baseVideo, deviceId: { exact: ultraWide.deviceId } },
          audio: false,
        };
      }
    } catch {
      // Fall back to facingMode
    }
  }

  return {
    video: { ...baseVideo, facingMode: { ideal: mode } },
    audio: false,
  };
}

async function applyWidestFovZoom(track: MediaStreamTrack | undefined): Promise<void> {
  if (!track || typeof track.getCapabilities !== 'function') return;
  try {
    const caps = track.getCapabilities() as ExtendedCapabilities;
    if (caps.zoom && typeof caps.zoom.min === 'number') {
      await track.applyConstraints({
        advanced: [{ zoom: caps.zoom.min } as MediaTrackConstraintSet],
      });
    }
  } catch {
    // Some devices/browsers don't support programmatic zoom changes
  }
}

function getCameraErrorMessage(err: unknown, isSwitch: boolean): string {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Bạn chưa cấp quyền camera. Hãy cho phép camera trong cài đặt trình duyệt.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return isSwitch
      ? 'Thiết bị có thể chỉ có 1 camera hoặc không tìm thấy camera khác.'
      : 'Không tìm thấy camera trên thiết bị này.';
  }
  if (name === 'NotReadableError') {
    return 'Camera đang được ứng dụng khác sử dụng. Hãy thử lại sau vài giây.';
  }
  return isSwitch
    ? 'Không thể đổi camera. Vui lòng thử lại.'
    : 'Không thể mở camera. Vui lòng cấp quyền camera trên trình duyệt.';
}

export default function PhonePage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const connRef = useRef<PhoneConnection | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const facingModeRef = useRef<'user' | 'environment'>('environment');

  const room = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('room') || '';
  }, []);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [cameraActive, setCameraActive] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const [status, setStatus] = useState<SignalingStatus>('waiting');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    facingModeRef.current = facingMode;
  }, [facingMode]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 4500);
  };

  useEffect(() => {
    if (!room) {
      showToast('Thiếu mã phòng (?room=...). Hãy quét lại mã QR trên màn hình máy tính.');
      return;
    }

    connRef.current = connectAsPhone(room, {
      onStatus: setStatus,
      onReadyForOffer: () => {
        connRef.current?.sendMeta({ facingMode: facingModeRef.current });
        if (streamRef.current) {
          void connRef.current?.sendOffer(streamRef.current);
        }
      },
    });

    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      connRef.current?.close();
      connRef.current = null;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [room]);

  const attachPreview = async (stream: MediaStream) => {
    if (!videoRef.current) return;
    videoRef.current.srcObject = stream;
    try {
      await videoRef.current.play();
    } catch {
      // Ignore autoplay errors triggered during rapid switch
    }
  };

  const stopCurrentStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const startCameraWithMode = async (mode: 'user' | 'environment', isSwitch = false) => {
    setToastMsg(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      showToast(
        'Trình duyệt chặn camera do chưa có HTTPS. Hãy mở bằng HTTPS để sử dụng camera điện thoại.',
      );
      return;
    }

    const previousMode = facingMode;
    setIsSwitching(true);

    try {
      // Stop old track BEFORE requesting new stream (required on iOS Safari & Android)
      stopCurrentStream();

      let nextStream: MediaStream;
      try {
        const constraints = await getWideCameraConstraints(mode);
        nextStream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch {
        // Fallback to plain facingMode without deviceId if ultra-wide exact fails
        nextStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 24, max: 30 },
          },
          audio: false,
        });
      }

      const newVideoTrack = nextStream.getVideoTracks()[0];
      await applyWidestFovZoom(newVideoTrack);

      streamRef.current = nextStream;
      setFacingMode(mode);
      connRef.current?.sendMeta({ facingMode: mode });
      await attachPreview(nextStream);

      if (isSwitch && newVideoTrack) {
        const replaced = await connRef.current?.replaceVideoTrack(newVideoTrack);
        if (!replaced) {
          await connRef.current?.sendOffer(nextStream);
        }
      } else {
        await connRef.current?.sendOffer(nextStream);
      }

      setCameraActive(true);
    } catch (err) {
      showToast(getCameraErrorMessage(err, isSwitch));

      if (isSwitch) {
        try {
          const fallbackStream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: previousMode },
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: 24, max: 30 },
            },
            audio: false,
          });
          const fallbackTrack = fallbackStream.getVideoTracks()[0];
          await applyWidestFovZoom(fallbackTrack);
          streamRef.current = fallbackStream;
          setFacingMode(previousMode);
          connRef.current?.sendMeta({ facingMode: previousMode });
          await attachPreview(fallbackStream);
          if (fallbackTrack) {
            const replaced = await connRef.current?.replaceVideoTrack(fallbackTrack);
            if (!replaced) {
              await connRef.current?.sendOffer(fallbackStream);
            }
          }
          setCameraActive(true);
        } catch {
          setCameraActive(false);
        }
      }
    } finally {
      setIsSwitching(false);
    }
  };

  const handleStartCamera = () => {
    if (isSwitching) return;
    void startCameraWithMode(facingMode, false);
  };

  const handleSwitchCamera = () => {
    if (isSwitching) return;
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    if (!cameraActive) {
      setFacingMode(nextMode);
      return;
    }
    void startCameraWithMode(nextMode, true);
  };

  const isConnected = status === 'connected';

  return (
    <div className="relative flex h-[100dvh] w-screen flex-col items-center justify-between overflow-hidden bg-neutral-950 px-5 pt-5 pb-8 text-white">
      {/* Live preview: object-contain to prevent cropping, mirror only on front ('user') camera */}
      <video
        ref={videoRef}
        playsInline
        muted
        className={`absolute inset-0 h-full w-full bg-neutral-950 object-contain transition-transform duration-200 ${
          facingMode === 'user' ? '-scale-x-100' : 'scale-x-100'
        }`}
      />
      <div className="pointer-events-none absolute inset-0 bg-black/20" />

      {/* Top bar: status badge + always-visible quick Switch Camera button */}
      <div className="relative z-10 flex w-full items-center justify-between gap-2">
        <div className="flex items-center gap-2 rounded-full border border-white/15 bg-black/65 px-4 py-2 text-sm font-medium backdrop-blur-md">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              isConnected ? 'bg-emerald-400 shadow-[0_0_10px_#34d399]' : 'bg-amber-400'
            }`}
          />
          <span>{isConnected ? 'Đã kết nối' : 'Đang chờ'}</span>
          {room && <span className="ml-1 font-mono text-xs text-neutral-400">#{room}</span>}
        </div>

        <button
          type="button"
          onClick={handleSwitchCamera}
          disabled={isSwitching}
          aria-label="Switch Camera (Front/Back)"
          className="flex items-center gap-1.5 rounded-full border border-white/25 bg-black/70 px-3.5 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur-md transition active:scale-95 disabled:opacity-60 cursor-pointer"
        >
          {isSwitching ? (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
          ) : (
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
              <path d="M16 16h5v5" />
            </svg>
          )}
          <span>{facingMode === 'user' ? 'Cam trước' : 'Cam sau'}</span>
        </button>
      </div>

      {/* Toast error notification */}
      {toastMsg && (
        <div className="relative z-20 max-w-sm rounded-xl border border-rose-500/45 bg-rose-950/90 px-4 py-2.5 text-center text-xs font-medium text-rose-100 shadow-xl backdrop-blur-md">
          {toastMsg}
        </div>
      )}

      {/* Bottom controls — always rendered inside 100dvh safe area */}
      <div className="relative z-10 flex w-full max-w-sm flex-col gap-3">
        <button
          type="button"
          onClick={handleStartCamera}
          disabled={isSwitching}
          className="w-full rounded-2xl bg-sky-500 py-3.5 text-base font-semibold text-neutral-950 shadow-lg transition active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
        >
          {isSwitching
            ? 'Đang chuyển camera...'
            : cameraActive
              ? 'Camera đang chạy'
              : 'Bắt đầu Camera'}
        </button>

        <button
          type="button"
          onClick={handleSwitchCamera}
          disabled={isSwitching}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/25 bg-black/70 py-3 text-sm font-semibold text-white backdrop-blur-md transition active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
        >
          {isSwitching ? (
            <>
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              <span>Đang đổi camera...</span>
            </>
          ) : (
            <span>
              Switch Camera · Đổi cam ({facingMode === 'user' ? 'Trước → Sau' : 'Sau → Trước'})
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
