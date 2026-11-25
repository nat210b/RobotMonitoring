import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import app from "../../package.json";

/** App version and build shown in the Settings drawer. */
export type BuildInfo = { version: string; buildId: string };

/** Next.js writes the build ID to .next/BUILD_ID (the folder is absent before the first build or dev run). */
function readBuildId() {
  try {
    return readFileSync(join(process.cwd(), ".next", "BUILD_ID"), "utf8").trim();
  } catch {
    return "dev";
  }
}

export const BUILD_INFO: BuildInfo = { version: app.version, buildId: readBuildId() };
