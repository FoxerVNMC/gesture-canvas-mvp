import { useState } from 'react';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  BUILTIN_GESTURES,
  getGestureLabel,
  type CustomGestureDef,
} from './handTracker';
import {
  EFFECT_OPTIONS,
  PARTICLE_SHAPES,
  type GestureEffectConfig,
  type GestureSettings,
  type ParticleShape,
} from './effects';
import { deleteMediaAsset, putMediaAsset } from './mediaStore';
import type { AudioTriggerMode } from './audioEngine';
import type { ComboDef } from './comboEngine';
import type { DomainConfig } from './domainEngine';
import GestureBuilder from './GestureBuilder';
import ComboBuilder from './ComboBuilder';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  settings: GestureSettings;
  customGestures: CustomGestureDef[];
  combos: ComboDef[];
  domainConfig: DomainConfig;
  muted: boolean;
  onToggleMute: () => void;
  onUpdateSetting: <K extends keyof GestureEffectConfig>(
    gestureId: string,
    field: K,
    value: GestureEffectConfig[K],
  ) => void;
  onResetDefaults: () => void;
  getLatestLandmarks: () => NormalizedLandmark[] | null;
  onSaveCustomGesture: (gesture: CustomGestureDef) => void;
  onDeleteCustomGesture: (gestureId: string) => void;
  onTestGesture: (gestureId: string) => void;
  onChangeCombos: (next: ComboDef[]) => void;
  onTestCombo: (combo: ComboDef) => void;
  onChangeDomainConfig: (next: DomainConfig) => void;
  onTriggerDomain: () => void;
}

export default function SettingsDrawer({
  open,
  onClose,
  settings,
  customGestures,
  combos,
  domainConfig,
  muted,
  onToggleMute,
  onUpdateSetting,
  onResetDefaults,
  getLatestLandmarks,
  onSaveCustomGesture,
  onDeleteCustomGesture,
  onTestGesture,
  onChangeCombos,
  onTestCombo,
  onChangeDomainConfig,
  onTriggerDomain,
}: SettingsDrawerProps) {
  const [tab, setTab] = useState<'effects' | 'combos' | 'gestures'>('effects');
  const [uploadError, setUploadError] = useState<string | null>(null);

  if (!open) return null;

  const allGestureIds = [...BUILTIN_GESTURES, ...customGestures.map((g) => g.id)];

  const handleUploadVisual = async (gestureId: string, file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      setUploadError('Chỉ hỗ trợ ảnh, GIF hoặc video ngắn.');
      return;
    }
    try {
      const oldId = settings[gestureId]?.mediaAssetId;
      const saved = await putMediaAsset(file);
      onUpdateSetting(gestureId, 'mediaAssetId', saved.id);
      onUpdateSetting(gestureId, 'mediaName', saved.name);
      onUpdateSetting(gestureId, 'mediaMime', saved.mimeType);
      onUpdateSetting(gestureId, 'effect', 'custom_media');
      if (oldId) void deleteMediaAsset(oldId);
    } catch {
      setUploadError('Không thể lưu file vào IndexedDB.');
    }
  };

  const handleRemoveVisual = (gestureId: string) => {
    const oldId = settings[gestureId]?.mediaAssetId;
    if (oldId) void deleteMediaAsset(oldId);
    onUpdateSetting(gestureId, 'mediaAssetId', undefined);
    onUpdateSetting(gestureId, 'mediaName', undefined);
    onUpdateSetting(gestureId, 'mediaMime', undefined);
  };

  const handleUploadAudio = async (gestureId: string, file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    if (!file.type.startsWith('audio/')) {
      setUploadError('Chỉ hỗ trợ file âm thanh MP3/WAV/OGG.');
      return;
    }
    try {
      const oldId = settings[gestureId]?.audioAssetId;
      const saved = await putMediaAsset(file);
      onUpdateSetting(gestureId, 'audioAssetId', saved.id);
      onUpdateSetting(gestureId, 'audioName', saved.name);
      onUpdateSetting(gestureId, 'audioMime', saved.mimeType);
      if (oldId) void deleteMediaAsset(oldId);
    } catch {
      setUploadError('Không thể lưu âm thanh vào IndexedDB.');
    }
  };

  const handleRemoveAudio = (gestureId: string) => {
    const oldId = settings[gestureId]?.audioAssetId;
    if (oldId) void deleteMediaAsset(oldId);
    onUpdateSetting(gestureId, 'audioAssetId', undefined);
    onUpdateSetting(gestureId, 'audioName', undefined);
    onUpdateSetting(gestureId, 'audioMime', undefined);
  };

  return (
    <aside className="fixed right-4 top-16 bottom-4 z-30 flex w-[calc(100vw-2rem)] max-w-md flex-col overflow-hidden rounded-2xl border border-white/15 bg-neutral-950/94 shadow-2xl backdrop-blur-xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Cài đặt cử chỉ, hiệu ứng & âm thanh</h2>
          <p className="text-[11px] text-neutral-400">
            Cấu hình lưu localStorage · Ảnh/Video/Audio lưu IndexedDB
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleMute}
            className={`rounded-lg border px-2 py-1 text-[11px] font-medium cursor-pointer ${
              muted
                ? 'border-rose-500/40 bg-rose-500/20 text-rose-200'
                : 'border-white/15 bg-white/10 text-neutral-200 hover:bg-white/20'
            }`}
          >
            {muted ? '🔇 Tắt tiếng' : '🔊 Âm thanh'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xs text-neutral-300 hover:bg-white/10 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-white/10 bg-white/[0.02] p-1.5 text-xs font-medium">
        <button
          type="button"
          onClick={() => setTab('effects')}
          className={`rounded-lg py-1.5 transition cursor-pointer ${
            tab === 'effects' ? 'bg-sky-500/25 text-sky-100' : 'text-neutral-400 hover:text-white'
          }`}
        >
          Hiệu ứng
        </button>
        <button
          type="button"
          onClick={() => setTab('combos')}
          className={`rounded-lg py-1.5 transition cursor-pointer ${
            tab === 'combos'
              ? 'bg-violet-500/25 text-violet-100'
              : 'text-neutral-400 hover:text-white'
          }`}
        >
          Combos ({combos.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('gestures')}
          className={`rounded-lg py-1.5 transition cursor-pointer ${
            tab === 'gestures' ? 'bg-sky-500/25 text-sky-100' : 'text-neutral-400 hover:text-white'
          }`}
        >
          Cử chỉ ({customGestures.length})
        </button>
      </div>

      {uploadError && (
        <div className="mx-4 mt-3 rounded-lg border border-rose-500/40 bg-rose-950/80 px-3 py-1.5 text-[11px] text-rose-100">
          {uploadError}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {tab === 'combos' ? (
          <div className="space-y-4">
            {/* Sukuna Domain Expansion: Malevolent Shrine Config */}
            <div className="space-y-2 rounded-xl border border-rose-500/35 bg-rose-950/25 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 font-semibold text-rose-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={domainConfig.enabled}
                    onChange={(e) =>
                      onChangeDomainConfig({ ...domainConfig, enabled: e.target.checked })
                    }
                    className="h-3.5 w-3.5 accent-rose-500"
                  />
                  <span>⛩️ Phục Ma Ngự Trù Tử (Domain)</span>
                </label>
                <button
                  type="button"
                  onClick={onTriggerDomain}
                  className="rounded-md border border-rose-400/50 bg-rose-600/35 px-2.5 py-0.5 text-[10px] font-semibold text-rose-50 hover:bg-rose-600/55 cursor-pointer"
                >
                  Test (D)
                </button>
              </div>
              <p className="text-[10px] text-rose-200/75">
                Chắp 2 tay giữ ~{(domainConfig.holdMs / 1000).toFixed(2)}s hoặc bấm nút Domain / phím <b>D</b>.
              </p>
              <div className="grid grid-cols-2 gap-2 text-[10px] text-neutral-300">
                <label className="flex flex-col gap-1">
                  <span>Thời lượng: {(domainConfig.durationMs / 1000).toFixed(1)}s</span>
                  <input
                    type="range"
                    min={5000}
                    max={8000}
                    step={500}
                    value={domainConfig.durationMs}
                    onChange={(e) =>
                      onChangeDomainConfig({ ...domainConfig, durationMs: Number(e.target.value) })
                    }
                    className="accent-rose-500"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span>Giữ tay: {domainConfig.holdMs}ms</span>
                  <input
                    type="range"
                    min={250}
                    max={1000}
                    step={50}
                    value={domainConfig.holdMs}
                    onChange={(e) =>
                      onChangeDomainConfig({ ...domainConfig, holdMs: Number(e.target.value) })
                    }
                    className="accent-rose-500"
                  />
                </label>
              </div>
              <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px]">
                <label className="cursor-pointer rounded border border-rose-400/40 bg-rose-500/20 px-2 py-0.5 text-rose-100 hover:bg-rose-500/30">
                  + Shrine BGM/SFX
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      try {
                        const saved = await putMediaAsset(file);
                        if (domainConfig.audioAssetId) void deleteMediaAsset(domainConfig.audioAssetId);
                        onChangeDomainConfig({
                          ...domainConfig,
                          audioAssetId: saved.id,
                          audioName: saved.name,
                        });
                      } catch {
                        setUploadError('Không thể lưu Shrine audio vào IndexedDB.');
                      }
                    }}
                  />
                </label>
                {domainConfig.audioName ? (
                  <div className="flex min-w-0 items-center gap-1">
                    <span className="truncate text-emerald-300">{domainConfig.audioName}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (domainConfig.audioAssetId) void deleteMediaAsset(domainConfig.audioAssetId);
                        onChangeDomainConfig({
                          ...domainConfig,
                          audioAssetId: undefined,
                          audioName: undefined,
                        });
                      }}
                      className="shrink-0 text-rose-300 hover:underline cursor-pointer"
                    >
                      Xóa
                    </button>
                  </div>
                ) : (
                  <span className="text-neutral-500">Chưa có SFX</span>
                )}
              </div>
            </div>

            <ComboBuilder
              combos={combos}
              customGestures={customGestures}
              onChangeCombos={onChangeCombos}
              onTestCombo={onTestCombo}
            />
          </div>
        ) : tab === 'gestures' ? (
          <GestureBuilder
            customGestures={customGestures}
            getLatestLandmarks={getLatestLandmarks}
            onSaveGesture={onSaveCustomGesture}
            onDeleteGesture={onDeleteCustomGesture}
            onTestGesture={onTestGesture}
          />
        ) : (
          allGestureIds.map((gestureId) => {
            const cfg = settings[gestureId];
            if (!cfg) return null;
            const isCustom = !BUILTIN_GESTURES.includes(gestureId as (typeof BUILTIN_GESTURES)[number]);

            return (
              <div
                key={gestureId}
                className={`space-y-2.5 rounded-xl border p-3 transition ${
                  cfg.enabled
                    ? 'border-white/12 bg-white/[0.04]'
                    : 'border-white/5 bg-white/[0.015] opacity-60'
                }`}
              >
                {/* Row 1: Toggle + Name + Test + Color */}
                <div className="flex items-center justify-between gap-2">
                  <label className="flex min-w-0 items-center gap-2 text-xs font-medium text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cfg.enabled}
                      onChange={(e) => onUpdateSetting(gestureId, 'enabled', e.target.checked)}
                      className="h-3.5 w-3.5 shrink-0 accent-sky-400"
                    />
                    <span className="truncate">{getGestureLabel(gestureId, customGestures)}</span>
                  </label>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onTestGesture(gestureId)}
                      className="rounded-md border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-white/20 cursor-pointer"
                    >
                      Test
                    </button>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={() => onDeleteCustomGesture(gestureId)}
                        className="rounded-md border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[10px] text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                      >
                        Xóa
                      </button>
                    )}
                    <input
                      type="color"
                      value={cfg.color}
                      aria-label={`Màu cho ${getGestureLabel(gestureId, customGestures)}`}
                      onChange={(e) => onUpdateSetting(gestureId, 'color', e.target.value)}
                      className="h-6 w-7 cursor-pointer rounded border border-white/20 bg-transparent p-0"
                    />
                  </div>
                </div>

                {/* Row 2: Effect dropdown */}
                <select
                  value={cfg.effect}
                  onChange={(e) =>
                    onUpdateSetting(gestureId, 'effect', e.target.value as GestureEffectConfig['effect'])
                  }
                  className="w-full rounded-lg border border-white/15 bg-neutral-900 px-2.5 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                >
                  {EFFECT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                {/* Conditional: Custom Particle Preset Controls */}
                {cfg.effect === 'custom_particle' && (
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-white/10 bg-black/30 p-2 text-[10px] text-neutral-300">
                    <label className="flex flex-col gap-1">
                      <span>Hình dạng</span>
                      <select
                        value={cfg.particleShape ?? 'star'}
                        onChange={(e) =>
                          onUpdateSetting(
                            gestureId,
                            'particleShape',
                            e.target.value as ParticleShape,
                          )
                        }
                        className="rounded border border-white/15 bg-neutral-900 px-1 py-1 text-[10px] text-white"
                      >
                        {PARTICLE_SHAPES.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span>Tốc độ: {(cfg.particleSpeed ?? 1).toFixed(1)}x</span>
                      <input
                        type="range"
                        min={0.5}
                        max={2.5}
                        step={0.1}
                        value={cfg.particleSpeed ?? 1}
                        onChange={(e) =>
                          onUpdateSetting(gestureId, 'particleSpeed', Number(e.target.value))
                        }
                        className="accent-sky-400"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span>Kích thước: {(cfg.particleSize ?? 1).toFixed(1)}x</span>
                      <input
                        type="range"
                        min={0.5}
                        max={2.5}
                        step={0.1}
                        value={cfg.particleSize ?? 1}
                        onChange={(e) =>
                          onUpdateSetting(gestureId, 'particleSize', Number(e.target.value))
                        }
                        className="accent-sky-400"
                      />
                    </label>
                  </div>
                )}

                {/* Conditional: Custom Visual Media Upload (Image/GIF/Video) */}
                {cfg.effect === 'custom_media' && (
                  <div className="space-y-2 rounded-lg border border-white/10 bg-black/30 p-2 text-[11px] text-neutral-300">
                    <div className="flex items-center justify-between gap-2">
                      <label className="cursor-pointer rounded-md border border-sky-400/40 bg-sky-500/20 px-2.5 py-1 text-[10px] font-medium text-sky-100 hover:bg-sky-500/30">
                        Tải Ảnh / GIF / Video
                        <input
                          type="file"
                          accept="image/*,video/*"
                          className="hidden"
                          onChange={(e) => {
                            void handleUploadVisual(gestureId, e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {cfg.mediaName ? (
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-[10px] text-emerald-300">
                            {cfg.mediaName}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveVisual(gestureId)}
                            className="shrink-0 text-[10px] text-rose-300 hover:underline cursor-pointer"
                          >
                            Xóa
                          </button>
                        </div>
                      ) : (
                        <span className="text-[10px] text-neutral-500">Chưa có file</span>
                      )}
                    </div>
                    <label className="flex items-center gap-2 text-[10px]">
                      <span className="shrink-0">Tỉ lệ: {(cfg.mediaScale ?? 1).toFixed(1)}x</span>
                      <input
                        type="range"
                        min={0.4}
                        max={2.2}
                        step={0.1}
                        value={cfg.mediaScale ?? 1}
                        onChange={(e) =>
                          onUpdateSetting(gestureId, 'mediaScale', Number(e.target.value))
                        }
                        className="w-full accent-sky-400"
                      />
                    </label>
                  </div>
                )}

                {/* Intensity & Cooldown */}
                <div className="grid grid-cols-2 gap-3 text-[11px] text-neutral-400">
                  <label className="flex flex-col gap-1">
                    <span>Cường độ: {cfg.intensity.toFixed(1)}x</span>
                    <input
                      type="range"
                      min={0.4}
                      max={2}
                      step={0.1}
                      value={cfg.intensity}
                      onChange={(e) =>
                        onUpdateSetting(gestureId, 'intensity', Number(e.target.value))
                      }
                      className="accent-sky-400"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span>Cooldown: {cfg.cooldownMs}ms</span>
                    <input
                      type="range"
                      min={0}
                      max={2000}
                      step={40}
                      value={cfg.cooldownMs}
                      onChange={(e) =>
                        onUpdateSetting(gestureId, 'cooldownMs', Number(e.target.value))
                      }
                      className="accent-sky-400"
                    />
                  </label>
                </div>

                {/* Audio / Sound Effect Upload per gesture */}
                <div className="space-y-2 rounded-lg border border-white/10 bg-black/25 p-2 text-[10px] text-neutral-300">
                  <div className="flex items-center justify-between gap-2">
                    <label className="cursor-pointer rounded-md border border-violet-400/40 bg-violet-500/20 px-2 py-1 font-medium text-violet-100 hover:bg-violet-500/30">
                      + Audio (MP3/WAV/OGG)
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) => {
                          void handleUploadAudio(gestureId, e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {cfg.audioName ? (
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-violet-200">{cfg.audioName}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveAudio(gestureId)}
                          className="shrink-0 text-rose-300 hover:underline cursor-pointer"
                        >
                          Xóa
                        </button>
                      </div>
                    ) : (
                      <span className="text-neutral-500">Không có âm thanh</span>
                    )}
                  </div>

                  {cfg.audioAssetId && (
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={cfg.audioMode ?? 'once'}
                        onChange={(e) =>
                          onUpdateSetting(
                            gestureId,
                            'audioMode',
                            e.target.value as AudioTriggerMode,
                          )
                        }
                        className="rounded border border-white/15 bg-neutral-900 px-1.5 py-1 text-[10px] text-white"
                      >
                        <option value="once">Play Once</option>
                        <option value="hold">Loop While Held</option>
                        <option value="toggle">Toggle On-Off</option>
                      </select>
                      <label className="flex items-center gap-1.5">
                        <span>Vol: {Math.round((cfg.audioVolume ?? 0.8) * 100)}%</span>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={cfg.audioVolume ?? 0.8}
                          onChange={(e) =>
                            onUpdateSetting(gestureId, 'audioVolume', Number(e.target.value))
                          }
                          className="w-full accent-violet-400"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-white/10 p-3">
        <button
          type="button"
          onClick={onResetDefaults}
          className="w-full rounded-xl border border-white/15 bg-white/10 py-2 text-xs font-medium text-white hover:bg-white/20 cursor-pointer"
        >
          Đặt lại mặc định (Reset to Defaults)
        </button>
      </div>
    </aside>
  );
}
