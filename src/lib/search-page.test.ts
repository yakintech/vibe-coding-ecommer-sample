import { describe, expect, it } from "vitest";
import {
  SEARCH_PARAM,
  SEARCH_PATH,
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_QUERY_MIN_LENGTH,
  parseSearchParam,
  searchInputValue,
  searchNotice,
  type SearchPageState,
} from "./search-page";

describe("parseSearchParam", () => {
  it("runs a search with the trimmed text", () => {
    expect(parseSearchParam("  basic  ")).toEqual({ status: "ok", query: "basic", input: "basic" });
  });

  it("runs a search with Turkish text and regex characters as they are", () => {
    expect(parseSearchParam("tişört")).toEqual({ status: "ok", query: "tişört", input: "tişört" });
    expect(parseSearchParam(".*")).toEqual({ status: "ok", query: ".*", input: ".*" });
    expect(parseSearchParam("((")).toEqual({ status: "ok", query: "((", input: "((" });
  });

  it("runs a search at the shortest and the longest allowed length", () => {
    const shortest = "a".repeat(SEARCH_QUERY_MIN_LENGTH);
    const longest = "ş".repeat(SEARCH_QUERY_MAX_LENGTH);
    expect(parseSearchParam(shortest)).toEqual({ status: "ok", query: shortest, input: shortest });
    expect(parseSearchParam(` ${longest} `)).toEqual({ status: "ok", query: longest, input: longest });
  });

  it.each([
    ["a missing parameter", undefined],
    ["an empty string", ""],
    ["only whitespace", "   \t "],
    ["an array from a repeated ?q=", ["basic", "tişört"]],
    ["an array with a single item", ["basic"]],
    ["an empty array", []],
    ["an operator object", { $ne: null }],
    ["a regex operator object", { $regex: ".*" }],
    ["a number", 42],
    ["null", null],
  ])("treats %s as no search", (_label, value) => {
    expect(parseSearchParam(value)).toEqual({ status: "empty" });
  });

  it.each([
    ["one character", "a"],
    ["one Turkish character", "ı"],
    ["one character with spaces around it", "  ş  "],
  ])("rejects %s as too short and keeps it for the box", (_label, value) => {
    expect(parseSearchParam(value)).toEqual({ status: "too-short", input: value.trim() });
  });

  it("rejects text one character over the limit as too long and cuts it for the box", () => {
    const tooLong = "ğ".repeat(SEARCH_QUERY_MAX_LENGTH + 1);
    expect(parseSearchParam(tooLong)).toEqual({
      status: "too-long",
      input: "ğ".repeat(SEARCH_QUERY_MAX_LENGTH),
    });
  });

  it("cuts very long text for the box after trimming", () => {
    const state = parseSearchParam(`   ${"b".repeat(5000)}`);
    expect(state).toEqual({ status: "too-long", input: "b".repeat(SEARCH_QUERY_MAX_LENGTH) });
  });

  it.each([
    ["a NUL byte", "ba\u0000sic"],
    ["a line break", "basic\ntişört"],
    ["a carriage return", "basic\r\ntişört"],
  ])("rejects text with %s without running a search", (_label, value) => {
    const state = parseSearchParam(value);
    expect(state.status).not.toBe("ok");
    expect(state.status).not.toBe("empty");
    expect(searchNotice(state)).not.toBeNull();
  });
});

describe("searchNotice", () => {
  it("gives distinct Turkish notices for too short, too long and invalid text", () => {
    const short = searchNotice({ status: "too-short", input: "a" });
    const long = searchNotice({ status: "too-long", input: "a" });
    const invalid = searchNotice({ status: "invalid", input: "a" });

    expect(short).toContain(String(SEARCH_QUERY_MIN_LENGTH));
    expect(short).toMatch(/en az/);
    expect(long).toContain(String(SEARCH_QUERY_MAX_LENGTH));
    expect(long).toMatch(/en fazla/);
    expect(invalid).toEqual(expect.any(String));
    expect(new Set([short, long, invalid]).size).toBe(3);
  });

  it.each([
    ["no search", { status: "empty" }],
    ["a search that runs", { status: "ok", query: "basic", input: "basic" }],
  ] as [string, SearchPageState][])("gives no notice for %s", (_label, state) => {
    expect(searchNotice(state)).toBeNull();
  });

  it("does not echo the visitor's text", () => {
    const text = "gizli-metin";
    for (const status of ["too-short", "too-long", "invalid"] as const) {
      expect(searchNotice({ status, input: text })).not.toContain(text);
    }
  });
});

describe("searchInputValue", () => {
  it("leaves the box empty when no search was asked for", () => {
    expect(searchInputValue(parseSearchParam(undefined))).toBe("");
    expect(searchInputValue(parseSearchParam(["basic", "tişört"]))).toBe("");
    expect(searchInputValue(parseSearchParam({ $ne: null }))).toBe("");
  });

  it.each([
    ["a search that runs", "  basic  ", "basic"],
    ["too short text", "a", "a"],
    ["text with a line break", "basic\ntişört", "basic\ntişört"],
  ])("refills the box with the visitor's text for %s", (_label, value, expected) => {
    expect(searchInputValue(parseSearchParam(value))).toBe(expected);
  });

  it("refills the box with at most the maximum length", () => {
    const value = searchInputValue(parseSearchParam("x".repeat(SEARCH_QUERY_MAX_LENGTH + 10)));
    expect(value).toBe("x".repeat(SEARCH_QUERY_MAX_LENGTH));
  });
});

describe("search address", () => {
  it("points at /ara with the q parameter", () => {
    expect(SEARCH_PATH).toBe("/ara");
    expect(SEARCH_PARAM).toBe("q");
  });
});
