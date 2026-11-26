import type { ModelAttribution, Region } from "../analysis-types";
import { heatColor } from "./colormap";

/** Group adjacent high-activation cells; no fabricated boxes or fake probability labels. */
export function activationRegions(map: number[][], box: ModelAttribution["box"], threshold: number, label: string): Region[] {
  const rows = map.length, cols = map[0]?.length ?? 0;
  if (!rows || !cols) return [];
  const seen = new Set<number>();
  const regions: Region[] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const index = y * cols + x;
    if (seen.has(index) || map[y]![x]! < threshold) continue;
    const todo = [index]; seen.add(index);
    let left = x, right = x, top = y, bottom = y, peak = 0;
    while (todo.length) {
      const i = todo.pop()!;
      const cx = i % cols, cy = Math.floor(i / cols);
      left = Math.min(left, cx); right = Math.max(right, cx);
      top = Math.min(top, cy); bottom = Math.max(bottom, cy);
      peak = Math.max(peak, map[cy]![cx]!);
      for (const [nx, ny] of [[cx-1,cy],[cx+1,cy],[cx,cy-1],[cx,cy+1]] as const) {
        const n = ny * cols + nx;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen.has(n) || map[ny]![nx]! < threshold) continue;
        seen.add(n); todo.push(n);
      }
    }
    regions.push({ x: box.x + left / cols * box.w, y: box.y + top / rows * box.h,
      w: (right-left+1) / cols * box.w, h: (bottom-top+1) / rows * box.h, label, score: peak * 100 });
  }
  return regions.sort((a,b) => b.score-a.score).slice(0,6);
}

/** Transparent, interpolated model overlay mapped back to the exact analysed face. */
export function renderModelAttribution(attribution: ModelAttribution, width: number, height: number): string {
  const { map, box } = attribution;
  const grid = document.createElement("canvas");
  grid.width = map[0]!.length; grid.height = map.length;
  const ctx = grid.getContext("2d")!;
  const data = ctx.createImageData(grid.width, grid.height);
  for (let y=0; y<grid.height; y++) for (let x=0; x<grid.width; x++) {
    const v = map[y]![x]!;
    const [r,g,b] = heatColor(v);
    const i = (y*grid.width+x)*4;
    data.data[i]=r; data.data[i+1]=g; data.data[i+2]=b;
    data.data[i+3]=Math.round(220*v);
  }
  ctx.putImageData(data,0,0);
  const out = document.createElement("canvas");
  out.width=width; out.height=height;
  const painter = out.getContext("2d")!;
  painter.imageSmoothingEnabled = true;
  painter.imageSmoothingQuality = "high";
  painter.drawImage(grid,box.x*width,box.y*height,box.w*width,box.h*height);
  return out.toDataURL("image/png");
}
