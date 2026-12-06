export const parseDay = (text: string): Date => {
	try {
		return new Date(text);
	} catch {
		return new Date(0);
	}
};
