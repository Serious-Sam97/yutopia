import { defineConfig, devices } from "@playwright/test";

// e2e against the running local stack (Yutopia's API on :8100 with YUTOPIA_E2E=1,
// world-server :2567, LiveKit :7880, this client on :3100). Uses the demo seed
// accounts, and puts the one world back to a fixture (e2e/worlds) as specs need.
const baseURL = process.env.YUTOPIA_E2E_URL ?? "http://localhost:3100";
export default defineConfig({
  testDir: "./e2e",
  // (e2e/ci is the smoke's: its own config, playwright.ci.config.ts — no local stack)
  testIgnore: ["ci/**"],
  timeout: 90_000,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL,
    // the specs were written against the old UI (the Dock, the old prompt): it's kept for them on the desktop
    // (lib/lamp.ts). The new one (docs/plan/125-the-new-ui.md) has its own: lamp-ui.spec.ts, which clears this.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: new URL(baseURL).origin,
          localStorage: [
            { name: "yutopia:ui", value: "old" },
            // (plan 137 phase 15: YUTOPIA_ANIM=old — plan 58's moves; YUTOPIA_SPEEDS=captured — the captured people's
            // walk and run; YUTOPIA_ROOT=on|stops — the clips' own motion moving my body)
            ...(process.env.YUTOPIA_ANIM === "old" ? [{ name: "yutopia:anim", value: "old" }] : []),
            ...(process.env.YUTOPIA_SPEEDS ? [{ name: "yutopia:speeds", value: process.env.YUTOPIA_SPEEDS }] : []),
            ...(process.env.YUTOPIA_ROOT ? [{ name: "yutopia:root", value: process.env.YUTOPIA_ROOT }] : []),
          ],
        },
      ],
    },
    ...devices["Desktop Chrome"],
    viewport: { width: 1280, height: 800 },
    launchOptions: {
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        "--autoplay-policy=no-user-gesture-required",
      ],
    },
  },
});
