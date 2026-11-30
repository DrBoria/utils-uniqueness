import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { normalizeOptions } = require("../dist/config.js");

const root = path.resolve(__dirname, "..");

describe("options", () => {
	it("an option the rule does not know is refused, not ignored", () => {
		expect(() => normalizeOptions({ root, weights: { names: 0.5, flow: 0.5 } })).toThrow(
			/unknown weights key\(s\): names, flow/,
		);
		expect(() => normalizeOptions({ root, utilsFolders: ["packages/utils"] })).toThrow(
			/unknown option\(s\): utilsFolders/,
		);
		expect(() => normalizeOptions({ root, weights: { ast: 1.5 } })).toThrow(/weights\.ast must be a number from 0 to 1/);
	});

	it("the four signals a weight may name, and the per-kind reliabilities", () => {
		const weights = { signature: 0.2, structure: 0.3, ast: 0.35, controlFlow: 0.25 };
		expect(normalizeOptions({ root, weights }).weights).toEqual(weights);
		// `weights.evidence` is not a lane: it is the worth of one matched kind, so it
		// is validated one level down instead of being refused as an unknown key.
		expect(normalizeOptions({ root, weights: { evidence: { type: 0.3 } } }).weights).toEqual({
			evidence: { type: 0.3 },
		});
		expect(() => normalizeOptions({ root, weights: { evidence: { type: 2 } } })).toThrow(
			/weights\.evidence\.type must be a number from 0 to 1/,
		);
	});
});
