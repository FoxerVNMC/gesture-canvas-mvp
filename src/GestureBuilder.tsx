import { useState } from 'react';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  averageFeatureVectors,
  extractLandmarkFeature,
  type CustomGestureDef,
} from './handTracker';

interface GestureBuilderProps {
  customGestures: CustomGestureDef[];
  getLatestLandmarks: () => NormalizedLandmark[] | null;
  onSaveGesture: (gesture: CustomGestureDef) => void;
  onDeleteGesture: (gestureId: string) => void;
  onTestGesture: (gestureId: string) => void;
}

const TARGET_SAMPLES = 5;

export default function GestureBuilder({
  customGestures,
  getLatestLandmarks,
  onSaveGesture,
  onDeleteGesture,
  onTestGesture,
}: GestureBuilderProps) {
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [threshold, setThreshold] = useState(0.88);
  const [samples, setSamples] = useState<number[][]>([]);
  const [hint, setHint] = useState<string | null>(null);

  const resetForm = () => {
    setCreating(false);
    setEditingId(null);
    setName('');
    setThreshold(0.88);
    setSamples([]);
    setHint(null);
  };

  const handleStartNew = () => {
    resetForm();
    setCreating(true);
  };

  const handleStartEdit = (g: CustomGestureDef) => {
    setCreating(true);
    setEditingId(g.id);
    setName(g.name);
    setThreshold(g.threshold);
    setSamples([]);
    setHint('Bạn có thể sửa tên/ngưỡng hoặc chụp lại mẫu mới.');
  };

  const handleCapture = () => {
    const lm = getLatestLandmarks();
    if (!lm || lm.length < 21) {
      setHint('Chưa thấy bàn tay! Hãy đưa tay vào trước camera rồi bấm Capture.');
      return;
    }
    const vec = extractLandmarkFeature(lm);
    setSamples((prev) => {
      const next = [...prev, vec].slice(-TARGET_SAMPLES);
      setHint(
        next.length < TARGET_SAMPLES
          ? `Đã chụp ${next.length}/${TARGET_SAMPLES} mẫu. Giữ tư thế và bấm tiếp.`
          : `Đủ ${TARGET_SAMPLES}/${TARGET_SAMPLES} mẫu! Bấm Lưu cử chỉ.`,
      );
      return next;
    });
  };

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setHint('Vui lòng nhập tên cho cử chỉ.');
      return;
    }

    if (editingId) {
      const existing = customGestures.find((g) => g.id === editingId);
      if (!existing) return;
      const featureVector =
        samples.length >= 1 ? averageFeatureVectors(samples) : existing.featureVector;
      onSaveGesture({
        ...existing,
        name: trimmed,
        threshold,
        featureVector,
        samplesCount: samples.length >= 1 ? samples.length : existing.samplesCount,
      });
      resetForm();
      return;
    }

    if (samples.length < 3) {
      setHint('Hãy chụp tối thiểu 3 mẫu để nhận diện ổn định hơn.');
      return;
    }

    onSaveGesture({
      id: `custom_${Date.now()}`,
      name: trimmed,
      featureVector: averageFeatureVectors(samples),
      threshold,
      samplesCount: samples.length,
    });
    resetForm();
  };

  return (
    <div className="space-y-3">
      {!creating ? (
        <button
          type="button"
          onClick={handleStartNew}
          className="w-full rounded-xl border border-sky-400/50 bg-sky-500/20 py-2.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/30 cursor-pointer"
        >
          + New Gesture (Tạo cử chỉ mới)
        </button>
      ) : (
        <div className="space-y-3 rounded-xl border border-sky-400/35 bg-sky-500/[0.06] p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-200">
              {editingId ? 'Chỉnh sửa cử chỉ' : 'Ghi mẫu cử chỉ mới'}
            </span>
            <button
              type="button"
              onClick={resetForm}
              className="text-[11px] text-neutral-400 hover:text-white cursor-pointer"
            >
              Hủy
            </button>
          </div>

          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ví dụ: Bắn tim, OK, Rock..."
            className="w-full rounded-lg border border-white/15 bg-neutral-900 px-2.5 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:border-sky-400 focus:outline-none"
          />

          <label className="flex flex-col gap-1 text-[11px] text-neutral-300">
            <span>Độ giống tối thiểu (Similarity Threshold): {Math.round(threshold * 100)}%</span>
            <input
              type="range"
              min={0.7}
              max={0.97}
              step={0.01}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="accent-sky-400"
            />
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCapture}
              className="flex-1 rounded-lg bg-sky-500 py-2 text-xs font-semibold text-neutral-950 hover:bg-sky-400 cursor-pointer"
            >
              Capture ({samples.length}/{TARGET_SAMPLES})
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex-1 rounded-lg border border-emerald-400/50 bg-emerald-500/25 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/35 cursor-pointer"
            >
              Lưu cử chỉ
            </button>
          </div>

          {/* Sample progress dots */}
          <div className="flex items-center justify-center gap-1.5">
            {Array.from({ length: TARGET_SAMPLES }).map((_, i) => (
              <span
                key={i}
                className={`h-2 w-2 rounded-full ${
                  i < samples.length ? 'bg-sky-400 shadow-[0_0_8px_#38bdf8]' : 'bg-white/15'
                }`}
              />
            ))}
          </div>

          {hint && <p className="text-[11px] text-amber-200">{hint}</p>}
        </div>
      )}

      {/* Existing custom gestures list */}
      {customGestures.length === 0 ? (
        <p className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-center text-[11px] text-neutral-400">
          Chưa có cử chỉ tùy chỉnh nào. Bấm <b>New Gesture</b> để tự tạo và lưu bằng camera.
        </p>
      ) : (
        <div className="space-y-2">
          {customGestures.map((g) => (
            <div
              key={g.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-white/[0.04] p-2.5"
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">✨ {g.name}</p>
                <p className="text-[10px] text-neutral-400">
                  {g.samplesCount} mẫu · Ngưỡng {Math.round(g.threshold * 100)}%
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => onTestGesture(g.id)}
                  className="rounded-md border border-white/15 bg-white/10 px-2 py-1 text-[10px] text-white hover:bg-white/20 cursor-pointer"
                >
                  Test
                </button>
                <button
                  type="button"
                  onClick={() => handleStartEdit(g)}
                  className="rounded-md border border-sky-400/35 bg-sky-500/15 px-2 py-1 text-[10px] text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                >
                  Sửa
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteGesture(g.id)}
                  className="rounded-md border border-rose-500/35 bg-rose-500/15 px-2 py-1 text-[10px] text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                >
                  Xóa
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
