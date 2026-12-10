import { describe, it, expect } from "vitest";

import {
  timeToAgoText,
  timeToRoundedAgoText,
  biomodelsDateToEnglish,
  errorToDisplayString,
} from "../formatUtils";

describe("timeToAgoText", () => {
  it("should say just now when <0", () => {
    expect(timeToAgoText(1)).toBe("Just now");
    expect(timeToAgoText(-1)).toBe("Just now");
    expect(timeToAgoText(-100000)).toBe("Just now");
  });

  it("should say the right amount of time", () => {
    expect(timeToAgoText(1_500)).toBe("Just now");
    expect(timeToAgoText(50_000)).toBe("Just now");
    expect(timeToAgoText(60_000)).toBe("1 minute ago");
    expect(timeToAgoText(61_000)).toBe("1 minute ago");
    expect(timeToAgoText(65_000)).toBe("1 minute ago");
    expect(timeToAgoText(120_000)).toBe("2 minutes ago");
    expect(timeToAgoText(150_000)).toBe("2 minutes ago");
    expect(timeToAgoText(3053_000)).toBe("50 minutes ago");
    expect(timeToAgoText(3600_000)).toBe("1 hour ago");
    expect(timeToAgoText(3653_000)).toBe("1 hour ago");
    expect(timeToAgoText(3713_000)).toBe("1 hour 1 minute ago");
    expect(timeToAgoText(3773_000)).toBe("1 hour 2 minutes ago");
    expect(timeToAgoText(7373_000)).toBe("2 hours 2 minutes ago");
    expect(timeToAgoText(86400_000)).toBe("1 day ago");
    expect(timeToAgoText(86460_000)).toBe("1 day 1 minute ago");
  });
});

describe("biomodelsDateToEnglish", () => {
  it("should work", () => {
    expect(biomodelsDateToEnglish("2024-1")).toEqual("Jan 2024");
    expect(biomodelsDateToEnglish("2024-2")).toEqual("Feb 2024");
    expect(biomodelsDateToEnglish("2024-12")).toEqual("Dec 2024");
  });

  it("should say only month if no month", () => {
    expect(biomodelsDateToEnglish("2024-")).toEqual("2024");
    expect(biomodelsDateToEnglish("2024-")).toEqual("2024");
    expect(biomodelsDateToEnglish("2024-")).toEqual("2024");
  });

  it("should give up if no match", () => {
    expect(biomodelsDateToEnglish("give up")).toEqual("give up");
  });
});

describe("errorToDisplayString", () => {
  it("should display error message", () => {
    expect(errorToDisplayString(new Error("test"))).toEqual("test");
    expect(errorToDisplayString(new DOMException("test"))).toEqual("test");
  });

  it("should display strings as is", () => {
    expect(errorToDisplayString("hey")).toEqual("hey");
  });

  it("should display unknown error for other data types", () => {
    expect(errorToDisplayString({ test: true })).toContain("unknown");
    expect(errorToDisplayString(5)).toContain("unknown");
    expect(errorToDisplayString(false)).toContain("unknown");
  });
});

describe("timeToRoundedAgoText", () => {
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  it("should say just now under a minute or for negative spans", () => {
    expect(timeToRoundedAgoText(59_000)).toBe("Just now");
    expect(timeToRoundedAgoText(-5_000)).toBe("Just now");
  });

  it("should keep only the largest unit, rounded down", () => {
    expect(timeToRoundedAgoText(MINUTE)).toBe("1 minute ago");
    expect(timeToRoundedAgoText(59 * MINUTE + 59_000)).toBe("59 minutes ago");
    expect(timeToRoundedAgoText(HOUR + 59 * MINUTE)).toBe("1 hour ago");
    expect(timeToRoundedAgoText(2 * DAY + 5 * HOUR + 3 * MINUTE)).toBe(
      "2 days ago",
    );
    expect(timeToRoundedAgoText(13 * DAY)).toBe("1 week ago");
    expect(timeToRoundedAgoText(45 * DAY)).toBe("1 month ago");
    expect(timeToRoundedAgoText(800 * DAY)).toBe("2 years ago");
  });
});
