export const WIDTH = 960;
export const HEIGHT = 600;
export const ROAD_WIDTH = 44;

export interface Pt { x: number; y: number }

// Creatures walk this polyline from the first point (spawn) to the last (gate).
export const PATH: Pt[] = [
  { x: -20, y: 100 },
  { x: 780, y: 100 },
  { x: 780, y: 300 },
  { x: 180, y: 300 },
  { x: 180, y: 500 },
  { x: 980, y: 500 },
];

// Fixed tower spots. Each sits 100 px from at least two stretches of road.
export const SPOTS: Pt[] = [
  { x: 280, y: 200 },
  { x: 480, y: 200 },
  { x: 680, y: 200 },
  { x: 880, y: 300 },
  { x: 80, y: 400 },
  { x: 330, y: 400 },
  { x: 530, y: 400 },
  { x: 730, y: 400 },
];

export const SPOT_RADIUS = 24;
