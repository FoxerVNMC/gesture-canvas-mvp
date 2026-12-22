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
  pointing_up: '☝️ Ngón trỏ (Pointing Up / Blue)',
  middle_up: '🖕 Ngón giữa (Middle Up / Red)',
  converge_fingers: '🤞 Chụm trỏ+giữa (Converge / Purple)',
  snap_flick: '🫰 Búng/Gập (Snap & Flick)',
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

export const CUSTOM_GESTURES_STORAGE_KEY = 'gesture-canvas-custom-gestures-v1';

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
  landmarks: NormalizedLandmark[];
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
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      } catch {
        return await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      }
    })();
  }
  return landmarkerPromise;
}

function dist(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Extract a translation- and scale-invariant feature vector from 21 hand landmarks.
 * Positions are relative to wrist (0) and divided by palm size (wrist -> middle MCP).
 */
export function extractLandmarkFeature(landmarks: NormalizedLandmark[]): number[] {
  const wrist = landmarks[0];
  const palmSize = Math.max(0.05, dist(wrist, landmarks[9]));
  const vec: number[] = [];

  for (let i = 0; i < landmarks.length; i++) {
    vec.push((landmarks[i].x - wrist.x) / palmSize);
    vec.push((landmarks[i].y - wrist.y) / palmSize);
  }

  // Append normalized fingertip-to-wrist distances for extra pose discriminability
  const tips = [4, 8, 12, 16, 20];
  for (const tipIdx of tips) {
    vec.push(dist(landmarks[tipIdx], wrist) / palmSize);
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
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

/**
 * Match saved custom gestures first (using normalized landmark similarity),
 * then fall back to the 6 built-in rule-based gestures.
 */
export function classifyGesture(
  landmarks: NormalizedLandmark[],
  customGestures: CustomGestureDef[] = [],
): { gesture: GestureId; confidence: number } {
  if (customGestures.length > 0) {
    const feature = extractLandmarkFeature(landmarks);
    let bestId: string | null = null;
    let bestScore = 0;

    for (const custom of customGestures) {
      const score = cosineSimilarity(feature, custom.featureVector);
      if (score >= custom.threshold && score > bestScore) {
        bestScore = score;
        bestId = custom.id;
      }
    }

    if (bestId) {
      return { gesture: bestId, confidence: bestScore };
    }
  }

  const wrist = landmarks[0];
  const indexMcp = landmarks[5];
  const pinkyMcp = landmarks[17];
  const handScale = Math.max(0.08, dist(wrist, landmarks[9]));

  const isFingerExtended = (tipIdx: number, pipIdx: number) =>
    dist(landmarks[tipIdx], wrist) > dist(landmarks[pipIdx], wrist) * 1.12;

  const thumbExtended = dist(landmarks[4], pinkyMcp) > dist(landmarks[3], pinkyMcp) * 1.14;
  const indexExtended = isFingerExtended(8, 6);
  const middleExtended = isFingerExtended(12, 10);
  const ringExtended = isFingerExtended(16, 14);
  const pinkyExtended = isFingerExtended(20, 18);

  const pinchDistance = dist(landmarks[4], landmarks[8]);
  const indexMiddleDist = dist(landmarks[8], landmarks[12]);

  // Converge (Purple): index & middle raised and pinched/close together
  if (
    indexExtended &&
    middleExtended &&
    !ringExtended &&
    !pinkyExtended &&
    indexMiddleDist < handScale * 0.46
  ) {
    return { gesture: 'converge_fingers', confidence: 0.92 };
  }

  // Victory (V): index & middle raised and clearly spread apart
  if (indexExtended && middleExtended && !ringExtended && !pinkyExtended) {
    return { gesture: 'victory', confidence: 0.9 };
  }

  // Middle Up (Red): only middle finger raised
  if (!indexExtended && middleExtended && !ringExtended && !pinkyExtended) {
    return { gesture: 'middle_up', confidence: 0.92 };
  }

  // Pinch: thumb tip (4) very close to index tip (8)
  if (pinchDistance < handScale * 0.34 && (middleExtended || ringExtended || !indexExtended)) {
    return { gesture: 'pinch', confidence: 0.9 };
  }

  const nonThumbExtended =
    Number(indexExtended) + Number(middleExtended) + Number(ringExtended) + Number(pinkyExtended);

  const thumbUpward =
    thumbExtended &&
    landmarks[4].y < landmarks[2].y - handScale * 0.08 &&
    dist(landmarks[4], indexMcp) > handScale * 0.45;
  if (thumbUpward && nonThumbExtended === 0) {
    return { gesture: 'thumbs_up', confidence: 0.9 };
  }

  if (indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
    return { gesture: 'pointing_up', confidence: 0.9 };
  }
  if (nonThumbExtended >= 4) {
    return { gesture: 'open_palm', confidence: 0.9 };
  }
  if (nonThumbExtended === 0) {
    return { gesture: 'fist', confidence: 0.9 };
  }

  return { gesture: 'none', confidence: 0 };
}

export function getPalmCenter(landmarks: NormalizedLandmark[]): { x: number; y: number } {
  const ids = [0, 5, 9, 13, 17];
  let x = 0;
  let y = 0;
  for (const id of ids) {
    x += landmarks[id].x;
    y += landmarks[id].y;
  }
  return { x: x / ids.length, y: y / ids.length };
}

export function lerpHands(
  current: HandDetection[],
  target: HandDetection[],
  alpha = 0.34,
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
          visibility: tLm.visibility,
        };
      }),
    };
  });
}

export function drawHandSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[],
  width: number,
  height: number,
  mirrored = true,
): void {
  const toX = (nx: number) => (mirrored ? (1 - nx) * width : nx * width);
  const toY = (ny: number) => ny * height;

  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
  ctx.beginPath();
  for (const [start, end] of HAND_CONNECTIONS) {
    const a = landmarks[start];
    const b = landmarks[end];
    ctx.moveTo(toX(a.x), toY(a.y));
    ctx.lineTo(toX(b.x), toY(b.y));
  }
  ctx.stroke();

  for (let i = 0; i < landmarks.length; i++) {
    const pt = landmarks[i];
    const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
    ctx.beginPath();
    ctx.arc(toX(pt.x), toY(pt.y), isTip ? 5 : 3, 0, Math.PI * 2);
    ctx.fillStyle = isTip ? '#38bdf8' : '#ffffff';
    ctx.fill();
  }
  ctx.restore();
}
