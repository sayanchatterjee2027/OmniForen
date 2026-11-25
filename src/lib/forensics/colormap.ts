/** Heat colour ramp used for forensic overlays: blue → cyan → green → yellow → red. */
const STOPS: [number, number, number, number][] = [
  [0, 20, 40, 160],
  [0.25, 0, 190, 230],
  [0.5, 40, 220, 120],
  [0.75, 250, 210, 40],
  [1, 240, 50, 40],
];

export function heatColor(v: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, v));
  for (let i = 1; i < STOPS.length; i++) {
    const a = STOPS[i - 1]!;
    const b = STOPS[i]!;
    if (x <= b[0]) {
      const t = (x - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
    }
  }
  const last = STOPS[STOPS.length - 1]!;
  return [last[1], last[2], last[3]];
}

/** Dark-to-bright ramp for spectrograms. */
export function spectroColor(v: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, v));
  const r = Math.min(255, 30 + 400 * x * x);
  const g = Math.min(255, 10 + 260 * Math.pow(x, 1.8));
  const b = Math.min(255, 50 + 160 * Math.sin(Math.PI * x * 0.9));
  return [r, g, b];
}
