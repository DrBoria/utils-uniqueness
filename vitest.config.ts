import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		// Tests import the page models from `tests/Model` by package alias: a relative
		// `../Model/...` is not allowed, and the package export map only points at `dist`.
		alias: {
			"@md-code/utils-uniqueness/tests": fileURLToPath(new URL("./tests", import.meta.url)),
			"@md-code/sections": fileURLToPath(new URL("../sections", import.meta.url)),
		},
	},
	test: {
		include: ["tests/**/*.test.ts"],
		exclude: ["**/node_modules/**"],
		testTimeout: 120000,
		hookTimeout: 120000,
		// A worker can build a whole index (ts-morph parse of the fixture plus the engine's
		// 512 MB budget), so the pool is capped: one worker per CPU makes the run thrash and
		// it does not finish. Four workers keep the run inside a 4 GB memory limit.
		maxWorkers: 4,
	},
});
