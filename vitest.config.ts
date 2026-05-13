import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["src/_v1-archive/**", "tests/_v1-archive/**"],
    environment: "node",
    coverage: { provider: "v8", reporter: ["text", "html"] },
  },
});
