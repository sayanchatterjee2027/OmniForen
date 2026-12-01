import { describe, expect, it } from "vitest";
import { audioTimeTicks } from "@/components/deepsentry/results/AudioPanel";

describe("audio visualization time axis", () => {
  it("labels a five-second clip with one-second intervals", () => {
    expect(audioTimeTicks(5).map(tick => tick.label)).toEqual(["0s", "1s", "2s", "3s", "4s", "5s"]);
    expect(audioTimeTicks(5).map(tick => tick.position)).toEqual([0, 20, 40, 60, 80, 100]);
  });

  it("uses the analyzed 30-second interval for longer audio", () => {
    expect(audioTimeTicks(90).map(tick => tick.label)).toEqual(["0s", "6s", "12s", "18s", "24s", "30s"]);
  });

  it("keeps distinct fractional labels on short clips", () => {
    const ticks = audioTimeTicks(0.25);
    expect(ticks.map(tick => tick.label)).toEqual(["0s", "0.05s", "0.1s", "0.15s", "0.2s", "0.25s"]);
  });

  it.each([0, -1, NaN, Infinity])("omits invalid durations: %s", duration => {
    expect(audioTimeTicks(duration)).toEqual([]);
  });
});
