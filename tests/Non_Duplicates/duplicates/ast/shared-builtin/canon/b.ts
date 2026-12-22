export const shortCodes = (items: string[]): string[] => {
	const picked = items.filter((entry) => entry.length < 9);
	const flipped = [...picked].sort();
	return flipped.map((entry) => entry.toLowerCase());
};
