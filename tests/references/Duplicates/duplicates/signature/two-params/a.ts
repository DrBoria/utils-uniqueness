export const joinPath = (root: string, name: string): string => {
	const base = root.replace(/\/+$/, "");
	return `${base}/${name}`;
};
