import { describe, expect, it } from "vitest";
import { missingIntakeFields } from "./format";
import { sampleIntake } from "../test/fixtures";

describe("missingIntakeFields", () => {
  it("returns no missing fields for a complete intake", () => {
    expect(missingIntakeFields(sampleIntake)).toEqual([]);
  });

  it("reports destination, start date and days in order", () => {
    expect(
      missingIntakeFields({ ...sampleIntake, destination: null, start_date: "", days: 0 }),
    ).toEqual(["destination", "start_date", "days"]);
  });

  it("tracks local edits without waiting for the server", () => {
    expect(missingIntakeFields({ ...sampleIntake, destination: null })).toEqual(["destination"]);
    expect(missingIntakeFields({ ...sampleIntake, destination: "成都" })).toEqual([]);
  });
});
