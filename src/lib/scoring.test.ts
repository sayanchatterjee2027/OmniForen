import { describe, expect, it } from "vitest";
import {
  agreementFor,
  blendScore,
  combineModalities,
  confidenceFor,
  realScore,
  verdictFor,
} from "./scoring";

describe("verdict thresholds", () => {
  it("reads below 35 as likely authentic", () => {
    expect(verdictFor(34)).toBe("real");
  });
  it("reads 35 to 64 as suspicious", () => {
    expect(verdictFor(35)).toBe("suspicious");
    expect(verdictFor(64)).toBe("suspicious");
  });
  it("reads 65 and above as likely fake", () => {
    expect(verdictFor(65)).toBe("fake");
  });
});

describe("real score", () => {
  it("is the complement of the fake score", () => {
    expect(realScore(72)).toBe(28);
  });
});

describe("blending AI with on-device checks", () => {
  it("weights the AI estimate by the given share when on-device checks agree or are higher", () => {
    expect(blendScore(60, 90, 0.7)).toBe(69);
  });
  it("lets clean on-device checks lower the AI score by at most 10%", () => {
    expect(blendScore(72, 0, 0.7)).toBe(65);
    expect(blendScore(90, 50, 0.7)).toBe(81);
  });
  it("falls back to the on-device score when AI is unavailable", () => {
    expect(blendScore(null, 42, 0.7)).toBe(42);
  });
});

describe("combined video + audio score", () => {
  it("weights video 60% and audio 40%", () => {
    expect(combineModalities(50, 20)).toBe(38);
  });
  it("keeps the score high when one track is strongly fake", () => {
    expect(combineModalities(10, 90)).toBe(81);
  });
  it("uses the only available track", () => {
    expect(combineModalities(null, 70)).toBe(70);
    expect(combineModalities(30, null)).toBe(30);
  });
});

describe("confidence and agreement", () => {
  it("is zero confidence at 50 and full at the extremes", () => {
    expect(confidenceFor(50)).toBe(0);
    expect(confidenceFor(0)).toBe(100);
    expect(confidenceFor(80)).toBe(60);
  });
  it("measures agreement as 100 minus the gap", () => {
    expect(agreementFor(80, 60)).toBe(80);
  });
});
