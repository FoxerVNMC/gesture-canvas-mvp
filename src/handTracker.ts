import {
  FilesetResolver,
  HandLandmarker,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';

export type BuiltinGesture =
  | 'open_palm'
  | 'fist'
  | 'pointing_up'
  | 'middle_up'
  | 'converge_fingers'
  | 'snap_flick'
  | 'victory'
  | 'thumbs_up'
  | 'pinch';

export type GestureId = 'none' | BuiltinGesture | string;

export const BUILTIN_GESTURES: BuiltinGesture[] = [
  'open_palm',
  'fist',
  'pointing_up',
  'middle_up',
  'converge_fingers',
  'snap_flick',
  'victory',
  'thumbs_up',
  'pinch',
];

export const BUILTIN_GESTURE_LABELS: Record<BuiltinGesture, string> = {
  open_palm: '✋ Xòe tay (Open Palm)',
  fist: '✊ Nắm tay (Fist)',
  pointing_up: '☝️ Ngón trỏ (Blue / Thương)',
  middle_up: '🖕 Ngón giữa (Red / Hách)',
  converge_fingers: '🤞 Chụm trỏ+giữa (Purple)',
  snap_flick: '🫰 Búng/Gập (Snap & Detonate)',
  victory: '✌️ Chữ V (Victory)',
  thumbs_up: '👍 Ngón cái (Thumbs Up)',
  pinch: '🤏 Chụm ngón (Pinch)',
};

export interface CustomGestureDef {
  id: string;
  name: string;
  featureVector: number[];
  threshold: number; // cosine similarity threshold (0.70 - 0.98)
  samplesCount: number;
}

export interface VideoRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasPoint {
  x: number;
  y: number;
  z: number;
}

export type FitMode = 'contain' | 'cover';

export const CUSTOM_GESTURES_STORAGE_KEY = 'gesture-canvas-custom-gestures-v1';

/**
 * Compute exact object-contain or object-cover rect in Canvas CSS pixels.
 * Shared single source of truth for video rendering and landmark mapping.
 */
export function getVideoRect(
  vw: number,
  vh: number,
  cw: number,
  ch: number,
  fitMode: FitMode,
): VideoRect {
  const videoRatio = vw / vh;
  const canvasRatio = cw / ch;
  const useWidthFit = fitMode === 'contain' ? videoRatio > canvasRatio : videoRatio < canvasRatio;
  if (useWidthFit) {
    const width = cw;
    const height = cw / videoRatio;
    return { x: 0, y: (ch - height) / 2, width, height };
  }
  const height = ch;
  const width = ch * videoRatio;
  return { x: (cw - width) / 2, y: 0, width, height };
}

/**
 * Single coordinate-mapping function converting normalized MediaPipe landmark (0..1)
 * to Canvas CSS pixels, matching exact letterbox/pillarbox videoRect and mirror flag.
 */
export function mapLandmarkToCanvas(
  lm: NormalizedLandmark,
  videoRect: VideoRect,
  mirrored: boolean,
): CanvasPoint {
  const nx = mirrored ? 1 - lm.x : lm.x;
  return {
    x: videoRect.x + nx * videoRect.width,
    y: videoRect.y + lm.y * videoRect.height,
    z: lm.z,
  };
}

export function mapLandmarksToCanvas(
  landmarks: NormalizedLandmark[],
  videoRect: VideoRect,
  mirrored: boolean,
): CanvasPoint[] {
  const out = new Array<CanvasPoint>(landmarks.length);
  for (let i = 0; i < landmarks.length; i++) {
    out[i] = mapLandmarkToCanvas(landmarks[i], videoRect, mirrored);
  }
  return out;
}

export function loadCustomGestures(): CustomGestureDef[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_GESTURES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (g): g is CustomGestureDef =>
        g &&
        typeof g.id === 'string' &&
        typeof g.name === 'string' &&
        Array.isArray(g.featureVector) &&
        typeof g.threshold === 'number',
    );
  } catch {
    return [];
  }
}

export function saveCustomGestures(gestures: CustomGestureDef[]): void {
  try {
    window.localStorage.setItem(CUSTOM_GESTURES_STORAGE_KEY, JSON.stringify(gestures));
  } catch {
    // Ignore storage quota errors
  }
}

export function getGestureLabel(gestureId: GestureId, customGestures: CustomGestureDef[]): string {
  if (gestureId === 'none') return 'Chưa nhận diện';
  if (gestureId in BUILTIN_GESTURE_LABELS) {
    return BUILTIN_GESTURE_LABELS[gestureId as BuiltinGesture];
  }
  const found = customGestures.find((g) => g.id === gestureId);
  return found ? `✨ ${found.name}` : 'Chưa nhận diện';
}

export interface HandDetection {
  /** Mapped directly in Canvas CSS pixels (single source of truth). */
  landmarks: CanvasPoint[];
  gesture: GestureId;
  confidence?: number;
}

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';

let landmarkerPromise: Promise<HandLandmarker> | null = null;

export async function loadHandLandmarker(): Promise<HandLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
      try {
        return await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.45,
          minHandPresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });
      } catch {
        return await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.45,
          minHandPresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });
      }
    })();
  }
  return landmarkerPromise;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function dist2D(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: (a.z ?? 0) - (b.z ?? 0) };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function mag(v: Vec3): number {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

function cosAngle(a: Vec3, b: Vec3): number {
  const denom = mag(a) * mag(b);
  return denom > 1e-6 ? dot(a, b) / denom : 0;
}

type FingerState = 'extended' | 'relaxed' | 'curled';

/**
 * Scale- and rotation-invariant finger curl detector using dot-product bone angles
 * (wrist->MCP->PIP->TIP) combined with wrist-relative distance ratios.
 */
function getFingerState(
  landmarks: NormalizedLandmark[],
  mcpIdx: number,
  pipIdx: number,
  dipIdx: number,
  tipIdx: number,
  palmSize: number,
): FingerState {
  const wrist = landmarks[0];
  const mcp = landmarks[mcpIdx];
  const pip = landmarks[pipIdx];
  const dip = landmarks[dipIdx];
  const tip = landmarks[tipIdx];

  const v1 = sub(pip, mcp);
  const v2 = sub(dip, pip);
  const v3 = sub(tip, dip);

  // Dot-product alignment along the finger chain (1 = straight, < 0 = sharply curled)
  const align1 = cosAngle(v1, v2);
  const align2 = cosAngle(v2, v3);
  const straightness = (align1 + align2) * 0.5;

  const tipToWrist = mag(sub(tip, wrist));
  const pipToWrist = mag(sub(pip, wrist));
  const wristRatio = tipToWrist / Math.max(1e-5, pipToWrist);
  const tipToMcpRatio = mag(sub(tip, mcp)) / palmSize;

  if (straightness > 0.42 && wristRatio > 1.1 && tipToMcpRatio > 0.72) {
    return 'extended';
  }
  if (straightness < 0.08 || wristRatio < 0.98 || tipToMcpRatio < 0.52) {
    return 'curled';
  }
  return 'relaxed';
}

function getThumbState(landmarks: NormalizedLandmark[], palmSize: number): FingerState {
  const cmc = landmarks[1];
  const mcp = landmarks[2];
  const ip = landmarks[3];
  const tip = landmarks[4];
  const pinkyMcp = landmarks[17];

  const straightness = cosAngle(sub(ip, mcp), sub(tip, ip));
  const baseAlign = cosAngle(sub(mcp, cmc), sub(tip, mcp));
  const tipSpread = dist2D(tip, pinkyMcp) / palmSize;
  const ipSpread = dist2D(ip, pinkyMcp) / palmSize;

  if (tipSpread > ipSpread * 1.12 && straightness > 0.3 && baseAlign > 0.25) {
    return 'extended';
  }
  if (tipSpread < ipSpread * 1.02 || straightness < 0.0) {
    return 'curled';
  }
  return 'relaxed';
}

/**
 * Extract a translation- and scale-invariant feature vector from 21 hand landmarks.
 */
export function extractLandmarkFeature(landmarks: NormalizedLandmark[]): number[] {
  const wrist = landmarks[0];
  const palmSize = Math.max(0.05, dist2D(wrist, landmarks[9]));
  const vec: number[] = [];

  for (let i = 0; i < landmarks.length; i++) {
    vec.push((landmarks[i].x - wrist.x) / palmSize);
    vec.push((landmarks[i].y - wrist.y) / palmSize);
  }

  const tips = [4, 8, 12, 16, 20];
  for (const tipIdx of tips) {
    vec.push(dist2D(landmarks[tipIdx], wrist) / palmSize);
  }

  return vec;
}

export function averageFeatureVectors(samples: number[][]): number[] {
  if (samples.length === 0) return [];
  const len = samples[0].length;
  const avg = new Array<number>(len).fill(0);
  for (const sample of samples) {
    for (let i = 0; i < len; i++) {
      avg[i] += sample[i];
    }
  }
  for (let i = 0; i < len; i++) {
    avg[i] /= samples.length;
  }
  return avg;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dotP = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dotP += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dotP / denom : 0;
}

/**
 * Match saved custom gestures first, then classify built-in poses using
 * rotation- and scale-invariant dot-product curl detection with hysteresis support.
 */
export function classifyGesture(
  landmarks: NormalizedLandmark[],
  customGestures: CustomGestureDef[] = [],
  prevGesture: GestureId = 'none',
): { gesture: GestureId; confidence: number } {
  if (customGestures.length > 0) {
    const feature = extractLandmarkFeature(landmarks);
    let bestId: string | null = null;
    let bestScore = 0;

    for (const custom of customGestures) {
      const score = cosineSimilarity(feature, custom.featureVector);
      const exitBonus = prevGesture === custom.id ? 0.04 : 0;
      if (score + exitBonus >= custom.threshold && score > bestScore) {
        bestScore = score;
        bestId = custom.id;
      }
    }

    if (bestId) {
      return { gesture: bestId, confidence: bestScore };
    }
  }

  const wrist = landmarks[0];
  const palmSize = Math.max(0.06, dist2D(wrist, landmarks[9]));

  const thumb = getThumbState(landmarks, palmSize);
  const index = getFingerState(landmarks, 5, 6, 7, 8, palmSize);
  const middle = getFingerState(landmarks, 9, 10, 11, 12, palmSize);
  const ring = getFingerState(landmarks, 13, 14, 15, 16, palmSize);
  const pinky = getFingerState(landmarks, 17, 18, 19, 20, palmSize);

  const indexMiddleDist = dist2D(landmarks[8], landmarks[12]);
  const pinchDist = dist2D(landmarks[4], landmarks[8]);

  // Forgiving Blue (index) extension check tolerating wrist/camera tilt and foreshortening
  const indexVec1 = sub(landmarks[6], landmarks[5]);
  const indexVec2 = sub(landmarks[7], landmarks[6]);
  const indexVec3 = sub(landmarks[8], landmarks[7]);
  const indexStraight = (cosAngle(indexVec1, indexVec2) + cosAngle(indexVec2, indexVec3)) * 0.5;
  const indexWristRatio = mag(sub(landmarks[8], wrist)) / Math.max(1e-5, mag(sub(landmarks[6], wrist)));
  const indexTipToMcp = mag(sub(landmarks[8], landmarks[5])) / palmSize;
  const indexExtendedForgiving =
    index === 'extended' || (indexStraight > 0.25 && indexWristRatio > 1.03 && indexTipToMcp > 0.58);

  // Generous Converge (Purple) threshold: dist(8,12) < 0.55 * palmSize (0.62 exit hysteresis)
  const convergeThreshold =
    prevGesture === 'converge_fingers' ? palmSize * 0.62 : palmSize * 0.55;

  // Step 3 — Converge (Purple): index + middle both raised/non-curled and within generous distance
  if (
    index !== 'curled' &&
    middle !== 'curled' &&
    ring !== 'extended' &&
    pinky !== 'extended' &&
    (indexExtendedForgiving || middle === 'extended') &&
    indexMiddleDist < convergeThreshold
  ) {
    return { gesture: 'converge_fingers', confidence: 0.94 };
  }

  // Victory (V): index + middle extended and spread apart
  if (
    indexExtendedForgiving &&
    middle === 'extended' &&
    ring !== 'extended' &&
    pinky !== 'extended'
  ) {
    return { gesture: 'victory', confidence: 0.91 };
  }

  // Step 2 — Middle Up (Red): middle extended, index/ring/pinky curled or relaxed
  if (
    middle === 'extended' &&
    index !== 'extended' &&
    ring !== 'extended' &&
    pinky !== 'extended'
  ) {
    return { gesture: 'middle_up', confidence: 0.93 };
  }

  // Step 1 — Pointing Up (Blue): very forgiving — tolerates thumb/ring/pinky splay & camera tilt
  if (
    indexExtendedForgiving &&
    middle !== 'extended' &&
    ring !== 'extended' &&
    pinky !== 'extended'
  ) {
    return { gesture: 'pointing_up', confidence: 0.93 };
  }

  // Pinch: thumb tip (4) & index tip (8) close together
  const pinchThreshold = prevGesture === 'pinch' ? palmSize * 0.42 : palmSize * 0.34;
  if (pinchDist < pinchThreshold && (middle === 'extended' || ring === 'extended')) {
    return { gesture: 'pinch', confidence: 0.9 };
  }

  const extendedCount =
    Number(index === 'extended') +
    Number(middle === 'extended') +
    Number(ring === 'extended') +
    Number(pinky === 'extended');

  const curledCount =
    Number(index === 'curled') +
    Number(middle === 'curled') +
    Number(ring === 'curled') +
    Number(pinky === 'curled');

  // Thumbs Up: thumb extended away from index MCP while other 4 fingers are curled/relaxed
  const thumbAway = dist2D(landmarks[4], landmarks[5]) > palmSize * 0.55;
  if (thumb === 'extended' && extendedCount === 0 && curledCount >= 2 && thumbAway) {
    return { gesture: 'thumbs_up', confidence: 0.9 };
  }

  // Open Palm
  if (extendedCount >= 4 || (extendedCount === 3 && ring !== 'curled' && pinky !== 'curled')) {
    return { gesture: 'open_palm', confidence: 0.92 };
  }

  // Fist (also serves as forgiving snap/curl)
  if (extendedCount === 0 && curledCount >= 3) {
    return { gesture: 'fist', confidence: 0.92 };
  }

  return { gesture: 'none', confidence: 0 };
}

export function getPalmCenter(landmarks: { x: number; y: number }[]): { x: number; y: number } {
  const ids = [0, 5, 9, 13, 17];
  let x = 0;
  let y = 0;
  for (const id of ids) {
    x += landmarks[id].x;
    y += landmarks[id].y;
  }
  return { x: x / ids.length, y: y / ids.length };
}

/**
 * Detect Sukuna's Malevolent Shrine two-hand sign (prayer / interlocked palms near center).
 * Scale- and rotation-invariant across camera distances.
 */
export function detectShrineHandSign(rawHands: NormalizedLandmark[][]): boolean {
  if (rawHands.length < 2) return false;
  const a = rawHands[0];
  const b = rawHands[1];

  const palmSizeA = Math.max(0.05, dist2D(a[0], a[9]));
  const palmSizeB = Math.max(0.05, dist2D(b[0], b[9]));
  const avgPalm = (palmSizeA + palmSizeB) * 0.5;

  const palmA = getPalmCenter(a);
  const palmB = getPalmCenter(b);
  const palmGap = dist2D(palmA, palmB);
  const wristGap = dist2D(a[0], b[0]);
  const tipsGap = dist2D(a[12], b[12]);

  // Hands brought close together (prayer/clasp/interlocked base)
  const palmsClose = palmGap < avgPalm * 1.45;
  const wristsClose = wristGap < avgPalm * 1.65;
  const fingersNearOrAbove = tipsGap < avgPalm * 1.85;

  return palmsClose && (wristsClose || fingersNearOrAbove);
}

/**
 * Fast linear interpolation on CSS-pixel landmarks between throttled (~18 FPS) detections.
 */
export function lerpHands(
  current: HandDetection[],
  target: HandDetection[],
  alpha = 0.42,
): HandDetection[] {
  if (target.length === 0) return [];
  return target.map((tHand, idx) => {
    const prevHand = current[idx];
    if (!prevHand || prevHand.landmarks.length !== tHand.landmarks.length) {
      return {
        gesture: tHand.gesture,
        confidence: tHand.confidence,
        landmarks: tHand.landmarks.map((lm) => ({ ...lm })),
      };
    }
    return {
      gesture: tHand.gesture,
      confidence: tHand.confidence,
      landmarks: tHand.landmarks.map((tLm, i) => {
        const pLm = prevHand.landmarks[i];
        return {
          x: pLm.x + (tLm.x - pLm.x) * alpha,
          y: pLm.y + (tLm.y - pLm.y) * alpha,
          z: pLm.z + (tLm.z - pLm.z) * alpha,
        };
      }),
    };
  });
}

/**
 * Draw hand skeleton from already-mapped CSS pixel coordinates.
 */
export function drawHandSkeleton(ctx: CanvasRenderingContext2D, landmarks: CanvasPoint[]): void {
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.beginPath();
  for (const [start, end] of HAND_CONNECTIONS) {
    const a = landmarks[start];
    const b = landmarks[end];
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();

  for (let i = 0; i < landmarks.length; i++) {
    const pt = landmarks[i];
    const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, isTip ? 4.5 : 2.8, 0, Math.PI * 2);
    ctx.fillStyle = isTip ? '#38bdf8' : '#ffffff';
    ctx.fill();
  }
  ctx.restore();
}
