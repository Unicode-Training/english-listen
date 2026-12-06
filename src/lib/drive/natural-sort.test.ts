import { describe, expect, it } from "vitest";
import { naturalCompare } from "./natural-sort";

describe("naturalCompare", () => {
  it("2.mp3 trước 10.mp3", () => {
    expect(["10.mp3", "2.mp3", "1.mp3"].sort(naturalCompare)).toEqual(["1.mp3", "2.mp3", "10.mp3"]);
  });
  it("Unit 1 trước Unit 12", () => {
    expect(["Unit 12 - B.mp3", "Unit 2 - A.mp3", "Unit 1 - C.mp3"].sort(naturalCompare)).toEqual([
      "Unit 1 - C.mp3",
      "Unit 2 - A.mp3",
      "Unit 12 - B.mp3",
    ]);
  });
  it("không phân biệt hoa thường", () => {
    expect(naturalCompare("a.mp3", "A.mp3")).toBe(0);
  });
});
