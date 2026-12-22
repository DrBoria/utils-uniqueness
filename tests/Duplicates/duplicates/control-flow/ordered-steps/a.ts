export const applyDiscount = (price: number, rate: number): number => {
	const base = price * rate;
	const cut = Math.round(base);
	return cut;
};
