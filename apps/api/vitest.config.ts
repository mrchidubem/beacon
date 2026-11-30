import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    // one process, one file at a time: every file shares the one test database
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
    globalSetup: "./test/global-setup.ts",
  },
});
