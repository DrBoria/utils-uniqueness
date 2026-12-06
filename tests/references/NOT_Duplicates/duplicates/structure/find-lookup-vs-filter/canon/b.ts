export const filterKeys = (record: Record<string, string>, value: string): string[] => {
	const hits = Object.keys(record).filter((key) => record[key] === value);
	return hits;
};
