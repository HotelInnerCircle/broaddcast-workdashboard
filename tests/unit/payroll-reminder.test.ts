import { describe, it, expect } from "vitest";
import { closedPeriodFor } from "@/lib/jobs/payroll-reminder";

/**
 * The reminder fires about the period that has just CLOSED, in the days right
 * after it closes - the sharp edges are the year rollover and the off-calendar
 * cycles (payrollStartDay 26), both derived from the same period rules payroll
 * itself computes with.
 */
describe("closedPeriodFor - calendar months (startDay 1)", () => {
  it("the day after a month closes, that month is due", () => {
    const r = closedPeriodFor(1, "2026-12-01");
    expect(r.closedKey).toBe("2026-11");
    expect(r.daysSinceClose).toBe(1);
    expect(r.due).toBe(true);
  });

  it("rolls the year: early January reminds about December", () => {
    const r = closedPeriodFor(1, "2027-01-03");
    expect(r.closedKey).toBe("2026-12");
    expect(r.due).toBe(true);
  });

  it("goes quiet after the window, so an old period is never announced as news", () => {
    const r = closedPeriodFor(1, "2026-12-20");
    expect(r.closedKey).toBe("2026-11");
    expect(r.due).toBe(false);
  });

  it("is not due on the closing day itself - the period is still open until midnight", () => {
    const r = closedPeriodFor(1, "2026-11-30");
    expect(r.closedKey).toBe("2026-10");
    expect(r.due).toBe(false);
  });
});

describe("closedPeriodFor - 26th-to-25th cycle (startDay 26)", () => {
  it("the 26th opens a new period, so the one ending the 25th is due", () => {
    const r = closedPeriodFor(26, "2026-12-26");
    // 2026-12-26 falls in the 2027-01 payroll month; the closed one is 2026-12 (26 Nov - 25 Dec).
    expect(r.closedKey).toBe("2026-12");
    expect(r.period.to).toBe("2026-12-25");
    expect(r.daysSinceClose).toBe(1);
    expect(r.due).toBe(true);
  });

  it("mid-cycle is within the window only near the close", () => {
    expect(closedPeriodFor(26, "2026-12-30").due).toBe(true); // 5 days after the 25th
    expect(closedPeriodFor(26, "2027-01-10").due).toBe(false); // 16 days after
  });
});
