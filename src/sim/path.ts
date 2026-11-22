import { PATH, type Pt } from '../config/map';

const segLen: number[] = [];
let total = 0;
for (let i = 0; i < PATH.length - 1; i++) {
  const l = Math.hypot(PATH[i + 1].x - PATH[i].x, PATH[i + 1].y - PATH[i].y);
  segLen.push(l);
  total += l;
}

export const PATH_LEN = total;

export interface PathPos extends Pt { dx: number; dy: number }

/** Position and unit direction at a distance along the road. */
export function posAt(dist: number): PathPos {
  let d = Math.max(0, Math.min(dist, total));
  for (let i = 0; i < segLen.length; i++) {
    if (d <= segLen[i] || i === segLen.length - 1) {
      const a = PATH[i], b = PATH[i + 1];
      const t = segLen[i] === 0 ? 0 : d / segLen[i];
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        dx: (b.x - a.x) / segLen[i],
        dy: (b.y - a.y) / segLen[i],
      };
    }
    d -= segLen[i];
  }
  const last = PATH[PATH.length - 1];
  return { x: last.x, y: last.y, dx: 1, dy: 0 };
}
