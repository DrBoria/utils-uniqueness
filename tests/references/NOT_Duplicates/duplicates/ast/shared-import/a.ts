import { pickValue } from "./lib/util";

export const plan = (items: number[]): number => {
	const first = pickValue(items);
	const second = pickValue(items);
	const third = pickValue(items);
	const total = first + second + third;
	return total * 10;
};
