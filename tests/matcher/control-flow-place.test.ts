// The control-flow matcher reads the step origins from the form's `stepElements`
// (the codec's real origins) and never invents a place when the form carries none.

import { describe, expect, it } from "vitest";

import { matchControlFlow } from "@md-code/utils-uniqueness/matcher/control-flow";
import type { UuAstElement } from "@md-code/utils-uniqueness/normalize/keys";

interface TestForm {
	readonly controlFlow: {
		readonly steps: readonly string[];
		readonly varKeywords: Readonly<Record<string, number>>;
		readonly varElements?: readonly UuAstElement[];
	};
	readonly stepElements?: readonly UuAstElement[];
}

const formOf = (
	steps: readonly string[],
	stepElements?: readonly UuAstElement[],
	varElements: readonly UuAstElement[] = [],
): TestForm => ({
	controlFlow: {
		steps,
		varKeywords: varElements.length === 0 ? {} : { let: varElements.length },
		varElements,
	},
	...(stepElements === undefined ? {} : { stepElements }),
});

describe("matchControlFlow places", () => {
	it("takes every stepKind observation's places from the form's stepElements", () => {
		const steps = ["branch:if", "call", "return", "branch:if", "call", "return"];
		const leftElements: UuAstElement[] = steps.map((name, index) => ({
			name,
			origin: { line: 26 + index, column: 2 },
		}));
		const rightElements: UuAstElement[] = steps.map((name, index) => ({
			name,
			origin: { line: 22 + index, column: 4 },
		}));

		const observations = matchControlFlow(
			[formOf(steps, leftElements)],
			[formOf(steps, rightElements)],
		);
		const stepObservations = observations.filter((observation) => observation.rule === "stepKind");

		expect(stepObservations).toHaveLength(6);
		stepObservations.forEach((observation, index) => {
			expect(observation.a?.line, `left line of observation ${index}`).toBe(26 + index);
			expect(observation.b?.line, `right line of observation ${index}`).toBe(22 + index);
			expect(observation.a?.line, "a place is never the loop index").not.toBe(index);
			expect(observation.b?.line, "a place is never the loop index").not.toBe(index);
		});
	});

	it("emits stepKind observations without places when the form has no stepElements", () => {
		const leftSteps = ["branch:if", "call", "return"];
		const rightSteps = ["branch:if", "return"];

		const observations = matchControlFlow([formOf(leftSteps)], [formOf(rightSteps)]);
		const stepObservations = observations.filter((observation) => observation.rule === "stepKind");

		// Two aligned pairs plus the left's unpaired step.
		expect(stepObservations).toHaveLength(3);
		expect(stepObservations.map((observation) => observation.state)).toEqual(["match", "match", "mismatch"]);
		for (const observation of stepObservations) {
			expect(observation.a).toBeUndefined();
			expect(observation.b).toBeUndefined();
		}
	});

	it("keeps varKeyword observations reading varElements", () => {
		const varElements: UuAstElement[] = [{ name: "let", origin: { line: 40, column: 4 } }];
		const observations = matchControlFlow(
			[formOf(["return"], undefined, varElements)],
			[formOf(["return"], undefined, varElements)],
		);
		const varObservations = observations.filter((observation) => observation.rule === "varKeyword");

		expect(varObservations).toHaveLength(1);
		expect(varObservations[0]?.state).toBe("match");
		expect(varObservations[0]?.a).toEqual({ line: 40, column: 4 });
		expect(varObservations[0]?.b).toEqual({ line: 40, column: 4 });
	});
});
