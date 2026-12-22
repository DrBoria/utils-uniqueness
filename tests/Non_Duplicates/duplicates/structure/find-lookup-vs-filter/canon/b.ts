export const filterKeys = (record: Record<string, string>, value: string): string[] => {
	const hits: string[] = [];
	for (const key of Object.keys(record)) {
		if (record[key] === value) hits.push(key);
	}
	return hits;
};
