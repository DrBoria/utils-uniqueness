const sealOf = (file: string): string => {
	try {
		const stat = fs.statSync(file);

		return `${stat.size}:${stat.mtimeMs}`;
	} catch {
		return "absent";
	}
};
