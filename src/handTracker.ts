import {
  FilesetResolver,
  HandLandmarker,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';

export type ConfigurableGesture =
  | 'open_palm'
  | 'fist'
  | 'pointing_up'
  | 'victory'
  | 'thumbs_up'
  | 'pinch';

export type GestureType = 'none' | ConfigurableGesture;

export const CONFIGURABLE_GESTURES: ConfigurableGesture[] = [
  'open_palm',
  'fist',
  'pointing_up',
  'victory',
  'thumbs_up',
  'pinch',
];

export const GESTURE_LABELS: Record<GestureType, string> = {
  none: 'Chưa nhận diện',
  open_palm: '✋ Xòe tay (Open Palm)',
  fist: '✊ Nắm tay (Fist)',
  pointing_up: '☝️ Giơ 1 ngón trỏ (Pointing Up)',
  victory: '✌️ Chữ V (Victory)',
  thumbs_up: '👍 Ngón cái (Thumbs Up)',
  pinch: '🤏 Chụm ngón (Pinch)',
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
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Simple landmark-based classifier for the 6 gestures:
 * Open Palm, Fist, Pointing Up, Victory, Thumbs Up, Pinch.
 */
export function classifyGesture(landmarks: NormalizedLandmark[]): GestureType {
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

  // Pinch: thumb tip (4) very close to index tip (8)
  const pinchDistance = dist(landmarks[4], landmarks[8]);
  if (pinchDistance < handScale * 0.34 && (middleExtended || ringExtended || !indexExtended)) {
    return 'pinch';
  }

  const nonThumbExtended =
    Number(indexExtended) + Number(middleExtended) + Number(ringExtended) + Number(pinkyExtended);

  // Thumbs up: thumb clearly extended upward away from index MCP while other 4 fingers are folded
  const thumbUpward =
    thumbExtended &&
    landmarks[4].y < landmarks[2].y - handScale * 0.08 &&
    dist(landmarks[4], indexMcp) > handScale * 0.45;
  if (thumbUpward && nonThumbExtended === 0) {
    return 'thumbs_up';
  }

  if (indexExtended && middleExtended && !ringExtended && !pinkyExtended) {
    return 'victory';
  }
  if (indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
    return 'pointing_up';
  }
  if (nonThumbExtended >= 4) {
    return 'open_palm';
  }
  if (nonThumbExtended === 0) {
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

/**
 * Smoothly interpolate detected hand landmarks toward the latest target frame
 * so the 60fps Canvas render loop looks fluid between throttled ~22fps detections.
 */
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
        landmarks: tHand.landmarks.map((lm) => ({ ...lm })),
      };
    }
    return {
      gesture: tHand.gesture,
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
