export const formatDay = (date: Date): string => {
	try {
		return date.toISOString();
	} catch {
		return "unknown";
	}
};
