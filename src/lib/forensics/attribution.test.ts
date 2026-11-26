import { describe, it, expect } from "vitest";
import { activationRegions } from "./attribution";
describe("actual activation flags", () => {
  it("does not fabricate regions for a zero or weak heatmap", () => {
    expect(activationRegions([[0,.2],[.1,.6]],{x:0,y:0,w:1,h:1},.7,"High activation")).toEqual([]);
  });
  it("maps adjacent hot cells into the actual analysed face", () => {
    expect(activationRegions([[0,.8],[0,1]],{x:.2,y:.1,w:.4,h:.6},.7,"High activation"))
      .toEqual([{x:.4,y:.1,w:.2,h:.6,label:"High activation",score:100}]);
  });
});
