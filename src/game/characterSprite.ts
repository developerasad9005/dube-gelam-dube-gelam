export const CHARACTER_IMAGE_PATH = '/assets/aistudio/character_7ab00e85.png';

export interface ArticulatedCharacterSprite {
  width: number;
  height: number;
  body: HTMLCanvasElement;
  leftArm: HTMLCanvasElement;
  rightArm: HTMLCanvasElement;
  leftLeg: HTMLCanvasElement;
  rightLeg: HTMLCanvasElement;
  leftShoulder: { x: number; y: number };
  rightShoulder: { x: number; y: number };
  leftHip: { x: number; y: number };
  rightHip: { x: number; y: number };
}

function createSegmentCanvas(
  source: HTMLCanvasElement,
  w: number,
  h: number,
  clipFn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): HTMLCanvasElement {
  const seg = document.createElement('canvas');
  seg.width = w;
  seg.height = h;
  const sctx = seg.getContext('2d');
  if (sctx) {
    sctx.save();
    sctx.beginPath();
    clipFn(sctx, w, h);
    sctx.closePath();
    sctx.clip();
    sctx.drawImage(source, 0, 0, w, h);
    sctx.restore();
  }
  return seg;
}

/**
 * Loads the full-body character PNG, masks out the white exterior background
 * (and tiny stray dust specks), and segments arms/legs at shoulder & hip pivots.
 */
export function loadArticulatedCharacterSprite(
  onReady: (sprite: ArticulatedCharacterSprite) => void
): void {
  if (typeof window === 'undefined') return;

  const img = new Image();
  img.onload = () => {
    const w = 320;
    const h = 480; // Matches 1024x1536 (2:3) aspect ratio
    const base = document.createElement('canvas');
    base.width = w;
    base.height = h;
    const ctx = base.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;
    const total = w * h;

    const visited = new Uint8Array(total);
    const removed = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const isNearWhite = (idx: number): boolean => {
      const o = idx * 4;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      const minC = Math.min(r, g, b);
      const maxC = Math.max(r, g, b);
      return minC >= 226 && maxC - minC <= 26;
    };

    const enqueue = (idx: number) => {
      if (visited[idx]) return;
      visited[idx] = 1;
      if (isNearWhite(idx)) {
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      enqueue(x);
      enqueue((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      enqueue(y * w);
      enqueue(y * w + (w - 1));
    }

    while (head < tail) {
      const idx = queue[head++];
      removed[idx] = 1;
      data[idx * 4 + 3] = 0;

      const x = idx % w;
      const y = (idx - x) / w;

      if (x > 0) enqueue(idx - 1);
      if (x < w - 1) enqueue(idx + 1);
      if (y > 0) enqueue(idx - w);
      if (y < h - 1) enqueue(idx + w);
    }

    // Soften 1px anti-aliased bright fringe adjacent to removed background
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (removed[idx]) continue;

        const touchesBg =
          removed[idx - 1] ||
          removed[idx + 1] ||
          removed[idx - w] ||
          removed[idx + w];
        if (!touchesBg) continue;

        const o = idx * 4;
        const r = data[o];
        const g = data[o + 1];
        const b = data[o + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        if (minC > 185 && maxC - minC < 34) {
          const avg = (r + g + b) / 3;
          const fade = Math.max(0, Math.min(1, (238 - avg) / 53));
          data[o + 3] = Math.round(data[o + 3] * fade);
        }
      }
    }

    // Clear tiny isolated dust specks in outer air (e.g. near right sleeve)
    for (let y = Math.floor(h * 0.25); y < Math.floor(h * 0.42); y++) {
      for (let x = Math.floor(w * 0.78); x < Math.floor(w * 0.87); x++) {
        const idx = y * w + x;
        if (!removed[idx] && data[idx * 4 + 3] > 0) {
          // Check if surrounded by empty space within 5px radius
          let solidNeighbors = 0;
          for (let dy = -4; dy <= 4; dy++) {
            for (let dx = -4; dx <= 4; dx++) {
              const nIdx = (y + dy) * w + (x + dx);
              if (nIdx >= 0 && nIdx < total && !removed[nIdx]) {
                solidNeighbors++;
              }
            }
          }
          if (solidNeighbors < 18) {
            data[idx * 4 + 3] = 0;
          }
        }
      }
    }

    ctx.putImageData(imageData, 0, 0);

    // Segment into torso+head, leftArm, rightArm, leftLeg, rightLeg
    const body = createSegmentCanvas(base, w, h, (c, cw, ch) => {
      c.moveTo(cw * 0.26, 0);
      c.lineTo(cw * 0.74, 0);
      c.lineTo(cw * 0.73, ch * 0.26);
      c.lineTo(cw * 0.70, ch * 0.37);
      c.lineTo(cw * 0.72, ch * 0.56);
      c.quadraticCurveTo(cw * 0.5, ch * 0.61, cw * 0.28, ch * 0.56);
      c.lineTo(cw * 0.315, ch * 0.335);
      c.lineTo(cw * 0.265, ch * 0.245);
    });

    const leftArm = createSegmentCanvas(base, w, h, (c, cw, ch) => {
      c.moveTo(0, ch * 0.2);
      c.lineTo(cw * 0.295, ch * 0.22);
      c.lineTo(cw * 0.33, ch * 0.34);
      c.lineTo(cw * 0.27, ch * 0.45);
      c.lineTo(0, ch * 0.45);
    });

    const rightArm = createSegmentCanvas(base, w, h, (c, cw, ch) => {
      c.moveTo(cw * 0.715, ch * 0.23);
      c.lineTo(cw, ch * 0.23);
      c.lineTo(cw, ch * 0.49);
      c.lineTo(cw * 0.73, ch * 0.49);
      c.lineTo(cw * 0.695, ch * 0.375);
    });

    const leftLeg = createSegmentCanvas(base, w, h, (c, cw, ch) => {
      c.moveTo(0, ch * 0.51);
      c.lineTo(cw * 0.495, ch * 0.54);
      c.lineTo(cw * 0.505, ch);
      c.lineTo(0, ch);
    });

    const rightLeg = createSegmentCanvas(base, w, h, (c, cw, ch) => {
      c.moveTo(cw * 0.495, ch * 0.54);
      c.lineTo(cw, ch * 0.51);
      c.lineTo(cw, ch);
      c.lineTo(cw * 0.505, ch);
    });

    onReady({
      width: w,
      height: h,
      body,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      leftShoulder: { x: 0.295, y: 0.29 },
      rightShoulder: { x: 0.715, y: 0.32 },
      leftHip: { x: 0.37, y: 0.565 },
      rightHip: { x: 0.615, y: 0.565 },
    });
  };
  img.src = CHARACTER_IMAGE_PATH;
}
