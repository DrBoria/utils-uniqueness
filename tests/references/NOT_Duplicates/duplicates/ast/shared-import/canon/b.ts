import { pickValue } from "../lib/util";

export const score = (items: number[], factor = 2): number => {
	const one = pickValue(items);
	const two = pickValue(items);
	const three = pickValue(items);
	const sum = one - two - three;
	const ratio = sum / factor;
	return ratio;
};
