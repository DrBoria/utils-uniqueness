const statLine = (file: string): string => {
	try {
		const stat = fs.statSync(file);

		return `${file}\u0000${stat.mtimeMs}\u0000${stat.size}\n`;
	} catch {
		return `${file}\u0000?\n`;
	}
};
