import { describe, it, expect } from "vitest";
import {
  parseMaxOutputTokens,
  MIN_MAX_OUTPUT_TOKENS,
  MAX_MAX_OUTPUT_TOKENS,
  AVAILABLE_MODELS,
  PROVIDERS,
  DEFAULT_MODEL,
  getModelProvider,
} from "../chat";

describe("parseMaxOutputTokens", () => {
  it("should treat empty input as the default (null)", () => {
    expect(parseMaxOutputTokens("")).toEqual({ value: null });
    expect(parseMaxOutputTokens("   ")).toEqual({ value: null });
  });

  it("should accept whole numbers, ignoring thousands separators", () => {
    expect(parseMaxOutputTokens("4096")).toEqual({ value: 4096 });
    expect(parseMaxOutputTokens("32,000")).toEqual({ value: 32000 });
    expect(parseMaxOutputTokens(" 8_192 ")).toEqual({ value: 8192 });
  });

  it("should reject non-integers", () => {
    expect(parseMaxOutputTokens("abc")).toHaveProperty("error");
    expect(parseMaxOutputTokens("1024.5")).toHaveProperty("error");
    expect(parseMaxOutputTokens("-500")).toHaveProperty("error");
  });

  it("should reject values outside the allowed range", () => {
    expect(
      parseMaxOutputTokens(String(MIN_MAX_OUTPUT_TOKENS - 1)),
    ).toHaveProperty("error");
    expect(
      parseMaxOutputTokens(String(MAX_MAX_OUTPUT_TOKENS + 1)),
    ).toHaveProperty("error");
    expect(parseMaxOutputTokens(String(MIN_MAX_OUTPUT_TOKENS))).toEqual({
      value: MIN_MAX_OUTPUT_TOKENS,
    });
    expect(parseMaxOutputTokens(String(MAX_MAX_OUTPUT_TOKENS))).toEqual({
      value: MAX_MAX_OUTPUT_TOKENS,
    });
  });
});

describe("model catalog", () => {
  it("should have unique model ids", () => {
    const ids = AVAILABLE_MODELS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("should list at least one model for every provider", () => {
    for (const p of PROVIDERS) {
      expect(AVAILABLE_MODELS.some((m) => m.provider === p.id)).toBe(true);
    }
  });

  it("should use a default model that is in the catalog", () => {
    expect(AVAILABLE_MODELS.some((m) => m.id === DEFAULT_MODEL)).toBe(true);
  });

  it("should tag every model with a relative cost", () => {
    for (const m of AVAILABLE_MODELS) {
      expect(m.name).toMatch(/\(\$+\)$/);
    }
  });

  it("should resolve providers from the catalog, then by id prefix", () => {
    expect(getModelProvider("claude-opus-5-5")).toBe("anthropic");
    expect(getModelProvider("gemini-4-hydrogen")).toBe("google");
    expect(getModelProvider("gpt-6-luna")).toBe("openai");
    expect(getModelProvider("claude-some-future-model")).toBe("anthropic");
    expect(getModelProvider("gemini-9-future")).toBe("google");
    expect(getModelProvider("unknown-model")).toBe("openai");
  });
});
