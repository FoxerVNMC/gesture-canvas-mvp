import { useEffect, useMemo, useRef, useState } from 'react';
import { connectAsPhone, type PhoneConnection, type SignalingStatus } from './webrtc';

export default function PhonePage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const connRef = useRef<PhoneConnection | null>(null);

  const room = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('room') || '';
  }, []);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [cameraActive, setCameraActive] = useState(false);
  const [status, setStatus] = useState<SignalingStatus>('waiting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!room) {
      setErrorMsg('Thiếu mã phòng (?room=...). Hãy quét lại mã QR trên màn hình máy tính.');
      return;
    }

    connRef.current = connectAsPhone(room, {
      onStatus: setStatus,
      onReadyForOffer: () => {
        if (streamRef.current) {
          void connRef.current?.sendOffer(streamRef.current);
        }
      },
    });

    return () => {
      connRef.current?.close();
      connRef.current = null;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [room]);

  const startCameraWithMode = async (mode: 'user' | 'environment') => {
    setErrorMsg(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        'Trình duyệt chặn camera do chưa có HTTPS. Hãy mở bằng HTTPS (xem hướng dẫn trong README.md).',
      );
      return;
    }

    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: mode }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });

      const oldStream = streamRef.current;
      streamRef.current = nextStream;

      if (videoRef.current) {
        videoRef.current.srcObject = nextStream;
        await videoRef.current.play();
      }

      const newVideoTrack = nextStream.getVideoTracks()[0];
      if (cameraActive && newVideoTrack) {
        await connRef.current?.replaceVideoTrack(newVideoTrack);
      } else {
        await connRef.current?.sendOffer(nextStream);
      }

      oldStream?.getTracks().forEach((t) => t.stop());
      setCameraActive(true);
    } catch {
      setErrorMsg('Không thể mở camera. Vui lòng cấp quyền camera trên trình duyệt.');
    }
  };

  const handleStartCamera = () => {
    void startCameraWithMode(facingMode);
  };

  const handleSwitchCamera = () => {
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    if (cameraActive) {
      void startCameraWithMode(nextMode);
    }
  };

  const isConnected = status === 'connected';

  return (
    <div className="relative flex h-screen w-screen flex-col items-center justify-between bg-neutral-950 p-6 text-white">
      {/* Live preview */}
      <video
        ref={videoRef}
        playsInline
        muted
        className={`absolute inset-0 h-full w-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
      />
      <div className="absolute inset-0 bg-black/35" />

      {/* Top status line */}
      <div className="relative z-10 flex items-center gap-2 rounded-full border border-white/15 bg-black/60 px-4 py-2 text-sm font-medium backdrop-blur-md">
        <span
          className={`h-2.5 w-2.5 rounded-full ${
            isConnected ? 'bg-emerald-400 shadow-[0_0_10px_#34d399]' : 'bg-amber-400'
          }`}
        />
        <span>{isConnected ? 'Đã kết nối' : 'Đang chờ'}</span>
        {room && <span className="ml-1 font-mono text-xs text-neutral-400">#{room}</span>}
      </div>

      {/* Error message if any */}
      {errorMsg && (
        <div className="relative z-10 max-w-sm rounded-xl border border-rose-500/40 bg-rose-950/90 px-4 py-3 text-center text-sm text-rose-100 backdrop-blur-md">
          {errorMsg}
        </div>
      )}

      {/* Bottom controls */}
      <div className="relative z-10 flex w-full max-w-sm flex-col gap-3">
        <button
          type="button"
          onClick={handleStartCamera}
          className="w-full rounded-2xl bg-sky-500 py-3.5 text-base font-semibold text-neutral-950 shadow-lg active:scale-[0.99] cursor-pointer"
        >
          {cameraActive ? 'Camera đang chạy' : 'Bắt đầu Camera'}
        </button>

        <button
          type="button"
          onClick={handleSwitchCamera}
          className="w-full rounded-2xl border border-white/20 bg-black/65 py-3 text-sm font-medium text-white backdrop-blur-md active:scale-[0.99] cursor-pointer"
        >
          Đổi cam trước/sau ({facingMode === 'user' ? 'Cam trước' : 'Cam sau'})
        </button>
      </div>
    </div>
  );
}
