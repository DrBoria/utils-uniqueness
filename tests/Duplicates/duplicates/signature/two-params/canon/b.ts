export const combinePath = (dir: string, file: string): string => {
	const prefix = dir.replace(/\/+$/, "");
	return `${prefix}/${file}`;
};
