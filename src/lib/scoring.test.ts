import { describe, expect, it } from "vitest";
import { agreementFor, combineModalities, confidenceFor, realScore, verdictFor, verifiedModelScore } from "./scoring";

describe("original binary verdict", () => {
  it("uses the backend threshold without rounding", () => {
    expect(verdictFor(49.999)).toBe("real");
    expect(verdictFor(50)).toBe("fake");
    expect(verdictFor(65)).toBe("fake");
  });
});
describe("unadjusted model probabilities", () => {
  it("keeps real and fake complementary", () => {
    expect(realScore(72.25)).toBeCloseTo(27.75);
  });
  it("uses strict 60/40 fusion even with a strongly fake track", () => {
    expect(combineModalities(50, 20)).toBe(38);
    expect(combineModalities(10, 90)).toBe(42);
    expect(combineModalities(90, 10)).toBe(58);
  });
  it("preserves raw single-modality scores and precision", () => {
    expect(combineModalities(null, 70.125)).toBe(70.125);
    expect(combineModalities(30.125, null)).toBe(30.125);
    expect(combineModalities(49.99, 49.99)).toBeCloseTo(49.99);
  });
  it("never fabricates a zero when inference is unavailable", () => {
    expect(() => combineModalities(null, null)).toThrow();
  });
  it("uses the backend final probability and rejects adjusted or missing results", () => {
    expect(verifiedModelScore(10, 90, 42)).toBe(42);
    expect(verifiedModelScore(49.999, null, 49.999)).toBe(49.999);
    expect(() => verifiedModelScore(10, 90, 81)).toThrow();
    expect(() => verifiedModelScore(10, 90, undefined)).toThrow();
  });
});
describe("supporting metrics only", () => {
  it("measures distance from the decision boundary", () => {
    expect(confidenceFor(50)).toBe(0);
    expect(confidenceFor(80)).toBe(60);
  });
  it("measures agreement independently", () => {
    expect(agreementFor(80, 60)).toBe(80);
  });
});
