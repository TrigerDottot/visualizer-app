import { describe, expect, it } from "vitest";
import { getFinalPreviewRange, getInitialPreviewRange, validateAudioRange } from "./audioService";

describe("audio range", () => {
  it("accepts the default range from zero to the duration", () => {
    expect(validateAudioRange({ start: 0, end: 120 }, 120)).toBeNull();
  });

  it("rejects an end before the start", () => {
    expect(validateAudioRange({ start: 8, end: 4 }, 120)).toContain("posterior");
  });

  it("previews the last ten seconds without going before the range", () => {
    expect(getFinalPreviewRange({ start: 30, end: 120 })).toEqual({ start: 110, end: 120 });
    expect(getFinalPreviewRange({ start: 0, end: 5 })).toEqual({ start: 0, end: 5 });
  });

  it("previews the first five seconds without exceeding the range", () => {
    expect(getInitialPreviewRange({ start: 10, end: 120 })).toEqual({ start: 10, end: 15 });
    expect(getInitialPreviewRange({ start: 10, end: 12 })).toEqual({ start: 10, end: 12 });
  });
});
