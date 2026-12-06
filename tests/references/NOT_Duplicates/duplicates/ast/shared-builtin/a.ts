export const activeNames = (rows: string[]): string[] => {
	const trimmed = rows.filter((value) => value.length > 3);
	const reversed = trimmed.reverse();
	const shown = trimmed.map((value) => value.toUpperCase());
	return shown;
};
