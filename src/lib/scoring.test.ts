import { describe, expect, it } from "vitest";
import { agreementFor, confidenceFor, realScore, verdictFor } from "./scoring";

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
  it("classifies each track independently even when scores disagree", () => {
    expect(verdictFor(10)).toBe("real");
    expect(verdictFor(90)).toBe("fake");
    expect(verdictFor(49.999)).toBe("real");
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
