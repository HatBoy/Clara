import { describe, expect, it } from "vitest";
import type { Recurrence } from "../data/tasks";
import { parseRrule, toRrule } from "./rrule";

describe("rrule round-trip", () => {
  it("round-trips daily, monthly and weekly rules without loss", () => {
    const daily: Recurrence = { freq: "daily" };
    expect(toRrule(daily)).toBe("FREQ=DAILY");
    expect(parseRrule(toRrule(daily))).toEqual({ freq: "daily", until: undefined });

    const monthly: Recurrence = { freq: "monthly", until: "2026-12-31" };
    expect(toRrule(monthly)).toBe("FREQ=MONTHLY;UNTIL=20261231T235959");
    expect(parseRrule(toRrule(monthly))).toEqual(monthly);

    const weekly: Recurrence = { freq: "weekly", weekdays: [5, 1, 3], until: "2027-01-15" };
    expect(toRrule(weekly)).toBe("FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20270115T235959");
    expect(parseRrule(toRrule(weekly))).toEqual({
      freq: "weekly",
      weekdays: [1, 3, 5],
      until: "2027-01-15",
    });
  });

  it("returns null for empty, unsupported, malformed or superset RRULE strings", () => {
    expect(parseRrule(null)).toBeNull();
    expect(parseRrule(undefined)).toBeNull();
    expect(parseRrule("")).toBeNull();
    expect(parseRrule("NOT_A_PAIR")).toBeNull();
    expect(parseRrule("FREQ=YEARLY")).toBeNull();
    expect(parseRrule("FREQ=WEEKLY")).toBeNull();
    expect(parseRrule("FREQ=WEEKLY;BYDAY=XX")).toBeNull();
    expect(parseRrule("FREQ=DAILY;INTERVAL=2")).toBeNull();
    expect(parseRrule("FREQ=DAILY;COUNT=5")).toBeNull();
    expect(parseRrule("FREQ=DAILY;UNTIL=20261231")).toBeNull();
  });

  it("serializes null/undefined as null", () => {
    expect(toRrule(null)).toBeNull();
    expect(toRrule(undefined)).toBeNull();
  });
});
