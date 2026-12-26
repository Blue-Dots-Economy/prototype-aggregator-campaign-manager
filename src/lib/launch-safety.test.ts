import { describe, expect, it } from "vitest";
import { detectRegionFromFilename, languageMismatch, languageOf, parseCsv } from "./launch-safety";

describe("parseCsv", () => {
  it("strips the BOM, keeps quoted commas, drops blank lines", () => {
    expect(parseCsv('﻿contact_name,phone\r\n"Sharma, Ravi",9876543210\r\n\r\n')).toEqual({
      headers: ["contact_name", "phone"],
      rows: [["Sharma, Ravi", "9876543210"]],
    });
  });
  it("unescapes doubled quotes", () => {
    expect(parseCsv('a,b\n"x ""y""",2')).toEqual({ headers: ["a", "b"], rows: [['x "y"', "2"]] });
  });
  it("keeps a quote inside an unquoted field as text, without swallowing the next rows", () => {
    expect(parseCsv('name,phone\nRavi "Raju" Kumar,9876543210\nSita,9876543211')).toEqual({
      headers: ["name", "phone"],
      rows: [['Ravi "Raju" Kumar', "9876543210"], ["Sita", "9876543211"]],
    });
  });
  it("returns empty for empty text", () => {
    expect(parseCsv("")).toEqual({ headers: [], rows: [] });
  });
});

describe("detectRegionFromFilename", () => {
  it("matches whole words only", () => {
    expect(detectRegionFromFilename("kkb_jaipur_kamla.csv")).toBeNull();
    expect(detectRegionFromFilename("KKB_Hubli_day3.csv")).toBe("KA");
    expect(detectRegionFromFilename("gzb-hindi-batch.csv")).toBe("GZB");
    expect(detectRegionFromFilename("kkb_up_day1.csv")).toBe("GZB");
  });
});

describe("language checks", () => {
  it("reads the bot language from its name", () => {
    expect(languageOf("KKB Hindi Signals")).toBe("Hindi");
    expect(languageOf("KKB English test")).toBeNull();
  });
  it("flags a bot whose language does not fit the region", () => {
    expect(languageMismatch("Hindi", "KA")).toBe(true);
    expect(languageMismatch("Kannada", "GZB")).toBe(true);
    expect(languageMismatch("Kannada", "KA")).toBe(false);
    expect(languageMismatch(null, "KA")).toBe(false);
    expect(languageMismatch("Hindi", null)).toBe(false);
  });
});
