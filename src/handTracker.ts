import {
  FilesetResolver,
  HandLandmarker,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';

export type GestureType = 'none' | 'open_palm' | 'fist' | 'pointing_up' | 'victory';

export const GESTURE_LABELS: Record<GestureType, string> = {
  none: 'Chưa nhận diện',
  open_palm: 'Xòe tay (Open Palm)',
  fist: 'Nắm tay (Fist)',
  pointing_up: 'Giơ 1 ngón trỏ (Pointing Up)',
  victory: 'Chữ V (Victory)',
};

export interface HandDetection {
  landmarks: NormalizedLandmark[];
  gesture: GestureType;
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
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * Simple landmark-based classifier for the 4 fixed gestures:
 * 1. Open Palm  2. Fist  3. Pointing Up  4. Victory (V)
 */
export function classifyGesture(landmarks: NormalizedLandmark[]): GestureType {
  const wrist = landmarks[0];
  const pinkyMcp = landmarks[17];

  const isFingerExtended = (tipIdx: number, pipIdx: number) =>
    dist(landmarks[tipIdx], wrist) > dist(landmarks[pipIdx], wrist) * 1.12;

  const thumbExtended = dist(landmarks[4], pinkyMcp) > dist(landmarks[3], pinkyMcp) * 1.12;
  const indexExtended = isFingerExtended(8, 6);
  const middleExtended = isFingerExtended(12, 10);
  const ringExtended = isFingerExtended(16, 14);
  const pinkyExtended = isFingerExtended(20, 18);

  const extendedCount =
    Number(indexExtended) + Number(middleExtended) + Number(ringExtended) + Number(pinkyExtended);

  if (indexExtended && middleExtended && !ringExtended && !pinkyExtended) {
    return 'victory';
  }
  if (indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
    return 'pointing_up';
  }
  if (extendedCount >= 4 && (thumbExtended || extendedCount === 4)) {
    return 'open_palm';
  }
  if (extendedCount === 0 && !thumbExtended) {
    return 'fist';
  }
  if (extendedCount === 0) {
    return 'fist';
  }

  return 'none';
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
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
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
