import { describe, expect, it } from "vitest";
import { formatPageRange, parsePageRange } from "@/lib/page-range";

const pages = (text: string, total = 12) => {
  const result = parsePageRange(text, total);
  return result.ok ? result.pages : result.error;
};

describe("page ranges", () => {
  it.each([
    ["1-3, 5, 8-10", [1, 2, 3, 5, 8, 9, 10]],
    ["", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
    ["11-", [11, 12]],
    ["5-3", [5, 4, 3]],
    ["2,2,1-3", [2, 1, 3]],
    [" 4 – 6 ; 1,", [4, 5, 6, 1]],
  ])("reads %j", (text, expected) => expect(pages(text)).toEqual(expected));
  it.each([
    ["0", "Pages start at 1."],
    ["10-13", "This PDF ends at page 12."],
    ["a", "“a” isn't a page or a range. Write it like 1-3, 5."],
    ["1-2-3", "“1-2-3” isn't a page or a range. Write it like 1-3, 5."],
    ["-3", "“-3” isn't a page or a range. Write it like 1-3, 5."],
    [",", "Name at least one page."],
  ])("explains what is wrong with %j", (text, error) => expect(pages(text)).toBe(error));
  it("knows a PDF with one page", () => expect(pages("2", 1)).toBe("This PDF has only one page."));
  it("writes pages the short way, and reads its own writing", () => {
    expect(formatPageRange([3, 1, 2, 5, 9, 8])).toBe("1-3, 5, 8, 9");
    expect(pages(formatPageRange([1, 4, 5, 6, 12]))).toEqual([1, 4, 5, 6, 12]);
    expect(formatPageRange([])).toBe("");
  });
});
