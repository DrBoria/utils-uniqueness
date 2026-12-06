export const netTotal = (amount: number, ratio: number): number => {
	const gross = amount * ratio;
	const rounded = Math.round(gross);
	return rounded;
};
