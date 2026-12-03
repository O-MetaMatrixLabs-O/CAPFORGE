import { jqProfile } from "@capforge/adapter-jq";
import { sqlite3Profile } from "@capforge/adapter-sqlite3";
import { describe, expect, it } from "vitest";

/** Package limitations are shown in the dashboard and shipped in every forged package. They must not
 *  describe the pre-ADR-0013 process-only sandbox as if it were still the default. */
const STALE =
  /process-level|does not isolate|does not yet isolate|does not block network|ADR-0007 is Planned|real filesystem isolation \(ADR-0007\)/i;

describe("adapter limitation copy (user-facing)", () => {
  it("jq limitations describe bubblewrap and keep the filter guard as defense in depth", () => {
    const text = jqProfile.limitations.join("\n");
    expect(text).not.toMatch(STALE);
    expect(text).toMatch(/bubblewrap/i);
    expect(text).toMatch(/defense in depth/i);
    expect(text).toMatch(/sandbox is off/i);
  });

  it("sqlite3 limitations describe bubblewrap and keep the path guard as confinement when the sandbox is off", () => {
    const text = sqlite3Profile.limitations.join("\n");
    expect(text).not.toMatch(STALE);
    expect(text).toMatch(/bubblewrap/i);
    expect(text).toMatch(/path guard is the only confinement/i);
    expect(text).toMatch(/Windows or macOS/i);
  });
});
