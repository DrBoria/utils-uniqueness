export const pickFirst = (items: string[], wanted: string): string => {
	let found = "";
	for (const item of items) {
		if (item === wanted) {
			found = item;
		}
	}
	return found;
};
