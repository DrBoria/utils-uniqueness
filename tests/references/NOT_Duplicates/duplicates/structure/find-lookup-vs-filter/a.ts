export const findKey = (record: Record<string, string>, value: string): string | undefined =>
	Object.keys(record).find((key) => record[key] === value);
