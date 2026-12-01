import { describe, expect, it } from "vitest";
import { AMPLITUDE_TICKS, FREQUENCY_TICKS, audioTimeTicks } from "@/components/deepsentry/results/AudioPanel";

describe("audio visualization time axis", () => {
  it("labels a five-second clip with one-second intervals", () => {
    expect(audioTimeTicks(5).map(tick => tick.label)).toEqual(["0s", "1s", "2s", "3s", "4s", "5s"]);
    expect(audioTimeTicks(5).map(tick => tick.position)).toEqual([0, 20, 40, 60, 80, 100]);
  });

  it("uses the analyzed 30-second interval for longer audio", () => {
    expect(audioTimeTicks(90).map(tick => tick.label)).toEqual(["0s", "5s", "10s", "15s", "20s", "25s", "30s"]);
  });

  it("keeps round ticks at their true positions for fractional durations", () => {
    const ticks = audioTimeTicks(5.3);
    expect(ticks.map(tick => tick.label)).toEqual(["0s", "1s", "2s", "3s", "4s", "5s"]);
    expect(ticks.at(-1)!.position).toBeCloseTo(500 / 5.3);
    expect(audioTimeTicks(12).map(tick => tick.label)).toEqual(["0s", "2s", "4s", "6s", "8s", "10s", "12s"]);
  });

  it("keeps distinct fractional labels on short clips", () => {
    const ticks = audioTimeTicks(0.25);
    expect(ticks.map(tick => tick.label)).toEqual(["0s", "0.05s", "0.1s", "0.15s", "0.2s", "0.25s"]);
  });

  it.each([0, -1, NaN, Infinity])("omits invalid durations: %s", duration => {
    expect(audioTimeTicks(duration)).toEqual([]);
  });
});

describe("audio visualization value axes", () => {
  it("uses a zero-based normalized peak amplitude scale", () => {
    expect(AMPLITUDE_TICKS).toEqual([
      { position: 0, label: "1" },
      { position: 50, label: "0.5" },
      { position: 100, label: "0" },
    ]);
  });

  it("uses the analysis sample rate for the spectrogram frequency scale", () => {
    expect(FREQUENCY_TICKS.map(tick => tick.label)).toEqual(["16", "12", "8", "4", "0"]);
    expect(FREQUENCY_TICKS.map(tick => tick.position)).toEqual([0, 25, 50, 75, 100]);
  });
});
