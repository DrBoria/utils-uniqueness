export const chooseMatch = (values: string[], target: string): string => {
	let result = "";
	for (const value of values) {
		if (value === target) {
			result = value;
		}
	}
	return result;
};
