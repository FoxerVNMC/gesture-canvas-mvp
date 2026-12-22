import { useState } from 'react';
import {
  BUILTIN_GESTURES,
  getGestureLabel,
  type CustomGestureDef,
} from './handTracker';
import { EFFECT_OPTIONS, type EffectType } from './effects';
import {
  createHollowPurplePreset,
  type ComboDef,
  type ComboStep,
} from './comboEngine';
import { deleteMediaAsset, putMediaAsset } from './mediaStore';

interface ComboBuilderProps {
  combos: ComboDef[];
  customGestures: CustomGestureDef[];
  onChangeCombos: (next: ComboDef[]) => void;
  onTestCombo: (combo: ComboDef) => void;
}

export default function ComboBuilder({
  combos,
  customGestures,
  onChangeCombos,
  onTestCombo,
}: ComboBuilderProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const allGestureIds = [...BUILTIN_GESTURES, ...customGestures.map((g) => g.id)];

  const handleToggleCombo = (comboId: string, enabled: boolean) => {
    onChangeCombos(combos.map((c) => (c.id === comboId ? { ...c, enabled } : c)));
  };

  const handleAddNewCombo = () => {
    const newCombo: ComboDef = {
      id: `combo_${Date.now()}`,
      name: `Combo mới #${combos.length + 1}`,
      enabled: true,
      steps: [
        {
          id: `step_${Date.now()}_1`,
          gesture: 'pointing_up',
          phaseLabel: 'Bước 1',
          holdMs: 0,
          timeoutMs: 5000,
          effect: 'hp_blue',
          color: '#38bdf8',
          audioVolume: 0.85,
        },
        {
          id: `step_${Date.now()}_2`,
          gesture: 'open_palm',
          phaseLabel: 'Bước 2',
          holdMs: 0,
          timeoutMs: 5000,
          effect: 'fireworks',
          color: '#a855f7',
          audioVolume: 0.9,
        },
      ],
    };
    onChangeCombos([...combos, newCombo]);
    setEditingId(newCombo.id);
  };

  const handleDeleteCombo = (comboId: string) => {
    const target = combos.find((c) => c.id === comboId);
    target?.steps.forEach((s) => {
      if (s.audioAssetId) void deleteMediaAsset(s.audioAssetId);
    });
    onChangeCombos(combos.filter((c) => c.id !== comboId));
    if (editingId === comboId) setEditingId(null);
  };

  const handleResetHollowPurple = () => {
    const exists = combos.some((c) => c.id === 'combo_hollow_purple');
    const preset = createHollowPurplePreset();
    if (exists) {
      onChangeCombos(combos.map((c) => (c.id === 'combo_hollow_purple' ? preset : c)));
    } else {
      onChangeCombos([preset, ...combos]);
    }
  };

  const updateComboName = (comboId: string, name: string) => {
    onChangeCombos(combos.map((c) => (c.id === comboId ? { ...c, name } : c)));
  };

  const updateStep = <K extends keyof ComboStep>(
    comboId: string,
    stepId: string,
    field: K,
    value: ComboStep[K],
  ) => {
    onChangeCombos(
      combos.map((c) =>
        c.id !== comboId
          ? c
          : {
              ...c,
              steps: c.steps.map((s) => (s.id === stepId ? { ...s, [field]: value } : s)),
            },
      ),
    );
  };

  const addStep = (comboId: string) => {
    onChangeCombos(
      combos.map((c) =>
        c.id !== comboId
          ? c
          : {
              ...c,
              steps: [
                ...c.steps,
                {
                  id: `step_${Date.now()}`,
                  gesture: 'open_palm',
                  phaseLabel: `Bước ${c.steps.length + 1}`,
                  holdMs: 0,
                  timeoutMs: 5000,
                  effect: 'shockwave',
                  color: '#a855f7',
                  audioVolume: 0.85,
                },
              ],
            },
      ),
    );
  };

  const removeStep = (comboId: string, stepId: string) => {
    onChangeCombos(
      combos.map((c) => {
        if (c.id !== comboId || c.steps.length <= 1) return c;
        const removed = c.steps.find((s) => s.id === stepId);
        if (removed?.audioAssetId) void deleteMediaAsset(removed.audioAssetId);
        return { ...c, steps: c.steps.filter((s) => s.id !== stepId) };
      }),
    );
  };

  const handleUploadStepAudio = async (
    comboId: string,
    step: ComboStep,
    file: File | undefined,
  ) => {
    if (!file) return;
    setUploadError(null);
    if (!file.type.startsWith('audio/')) {
      setUploadError('Chỉ hỗ trợ file âm thanh MP3/WAV/OGG.');
      return;
    }
    try {
      const saved = await putMediaAsset(file);
      if (step.audioAssetId) void deleteMediaAsset(step.audioAssetId);
      onChangeCombos(
        combos.map((c) =>
          c.id !== comboId
            ? c
            : {
                ...c,
                steps: c.steps.map((s) =>
                  s.id === step.id
                    ? { ...s, audioAssetId: saved.id, audioName: saved.name }
                    : s,
                ),
              },
        ),
      );
    } catch {
      setUploadError('Không thể lưu file âm thanh vào IndexedDB.');
    }
  };

  const handleRemoveStepAudio = (comboId: string, step: ComboStep) => {
    if (step.audioAssetId) void deleteMediaAsset(step.audioAssetId);
    onChangeCombos(
      combos.map((c) =>
        c.id !== comboId
          ? c
          : {
              ...c,
              steps: c.steps.map((s) =>
                s.id === step.id
                  ? { ...s, audioAssetId: undefined, audioName: undefined }
                  : s,
              ),
            },
      ),
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleAddNewCombo}
          className="flex-1 rounded-xl border border-violet-400/50 bg-violet-500/20 py-2 text-xs font-semibold text-violet-100 hover:bg-violet-500/30 cursor-pointer"
        >
          + Tạo Combo mới
        </button>
        <button
          type="button"
          onClick={handleResetHollowPurple}
          className="rounded-xl border border-white/15 bg-white/10 px-2.5 py-2 text-[11px] font-medium text-neutral-200 hover:bg-white/20 cursor-pointer"
          title="Khôi phục preset Hư Thức Tử (Hollow Purple)"
        >
          Khôi phục Tử
        </button>
      </div>

      {uploadError && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/80 px-3 py-1.5 text-[11px] text-rose-100">
          {uploadError}
        </div>
      )}

      {combos.map((combo) => {
        const isEditing = editingId === combo.id;
        return (
          <div
            key={combo.id}
            className={`space-y-2.5 rounded-xl border p-3 transition ${
              combo.enabled
                ? 'border-violet-400/25 bg-violet-500/[0.06]'
                : 'border-white/5 bg-white/[0.015] opacity-60'
            }`}
          >
            {/* Header row */}
            <div className="flex items-center justify-between gap-2">
              <label className="flex min-w-0 items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={combo.enabled}
                  onChange={(e) => handleToggleCombo(combo.id, e.target.checked)}
                  className="h-3.5 w-3.5 shrink-0 accent-violet-400"
                />
                <span className="truncate">{combo.name}</span>
              </label>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => onTestCombo(combo)}
                  className="rounded-md border border-violet-400/40 bg-violet-500/20 px-2 py-0.5 text-[10px] font-medium text-violet-100 hover:bg-violet-500/35 cursor-pointer"
                >
                  Test
                </button>
                <button
                  type="button"
                  onClick={() => setEditingId(isEditing ? null : combo.id)}
                  className="rounded-md border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] text-white hover:bg-white/20 cursor-pointer"
                >
                  {isEditing ? 'Xong' : 'Sửa'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteCombo(combo.id)}
                  className="rounded-md border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[10px] text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                >
                  Xóa
                </button>
              </div>
            </div>

            {/* Compact sequence chips */}
            <div className="flex flex-wrap items-center gap-1 text-[10px] text-neutral-300">
              {combo.steps.map((s, idx) => (
                <span key={s.id} className="flex items-center gap-1">
                  <span
                    className="rounded-full border border-white/15 bg-black/45 px-2 py-0.5"
                    style={{ borderColor: `${s.color}66` }}
                  >
                    {idx + 1}. {s.phaseLabel}
                  </span>
                  {idx < combo.steps.length - 1 && <span className="text-neutral-500">→</span>}
                </span>
              ))}
            </div>

            {/* Expanded editor */}
            {isEditing && (
              <div className="space-y-2.5 border-t border-white/10 pt-2.5">
                <input
                  type="text"
                  value={combo.name}
                  onChange={(e) => updateComboName(combo.id, e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-neutral-900 px-2.5 py-1.5 text-xs text-white focus:border-violet-400 focus:outline-none"
                />

                {combo.steps.map((step, idx) => (
                  <div
                    key={step.id}
                    className="space-y-1.5 rounded-lg border border-white/10 bg-black/35 p-2 text-[10px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-violet-200">Bước {idx + 1}</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={step.color}
                          onChange={(e) => updateStep(combo.id, step.id, 'color', e.target.value)}
                          className="h-5 w-6 cursor-pointer rounded border border-white/20 bg-transparent p-0"
                        />
                        {combo.steps.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeStep(combo.id, step.id)}
                            className="text-rose-300 hover:underline cursor-pointer"
                          >
                            Xóa bước
                          </button>
                        )}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={step.phaseLabel}
                      onChange={(e) => updateStep(combo.id, step.id, 'phaseLabel', e.target.value)}
                      placeholder="Tên pha (VD: Blue, Red, Purple...)"
                      className="w-full rounded border border-white/15 bg-neutral-900 px-2 py-1 text-[10px] text-white"
                    />

                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={step.gesture}
                        onChange={(e) => updateStep(combo.id, step.id, 'gesture', e.target.value)}
                        className="rounded border border-white/15 bg-neutral-900 px-1.5 py-1 text-[10px] text-white"
                      >
                        {allGestureIds.map((gId) => (
                          <option key={gId} value={gId}>
                            {getGestureLabel(gId, customGestures)}
                          </option>
                        ))}
                      </select>

                      <select
                        value={step.effect}
                        onChange={(e) =>
                          updateStep(combo.id, step.id, 'effect', e.target.value as EffectType)
                        }
                        className="rounded border border-white/15 bg-neutral-900 px-1.5 py-1 text-[10px] text-white"
                      >
                        {EFFECT_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-neutral-400">
                      <label className="flex flex-col gap-0.5">
                        <span>Hold: {step.holdMs}ms</span>
                        <input
                          type="range"
                          min={0}
                          max={1200}
                          step={50}
                          value={step.holdMs}
                          onChange={(e) =>
                            updateStep(combo.id, step.id, 'holdMs', Number(e.target.value))
                          }
                          className="accent-violet-400"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span>Timeout: {(step.timeoutMs / 1000).toFixed(1)}s</span>
                        <input
                          type="range"
                          min={1500}
                          max={10000}
                          step={500}
                          value={step.timeoutMs}
                          onChange={(e) =>
                            updateStep(combo.id, step.id, 'timeoutMs', Number(e.target.value))
                          }
                          className="accent-violet-400"
                        />
                      </label>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <label className="cursor-pointer rounded border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-100 hover:bg-violet-500/25">
                        + SFX bước này
                        <input
                          type="file"
                          accept="audio/*"
                          className="hidden"
                          onChange={(e) => {
                            void handleUploadStepAudio(combo.id, step, e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {step.audioName ? (
                        <div className="flex min-w-0 items-center gap-1">
                          <span className="truncate text-[10px] text-emerald-300">
                            {step.audioName}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveStepAudio(combo.id, step)}
                            className="shrink-0 text-rose-300 hover:underline cursor-pointer"
                          >
                            Xóa
                          </button>
                        </div>
                      ) : (
                        <span className="text-[10px] text-neutral-500">Không có SFX</span>
                      )}
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => addStep(combo.id)}
                  className="w-full rounded-lg border border-dashed border-white/25 py-1.5 text-[10px] text-neutral-300 hover:bg-white/10 cursor-pointer"
                >
                  + Thêm bước
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
