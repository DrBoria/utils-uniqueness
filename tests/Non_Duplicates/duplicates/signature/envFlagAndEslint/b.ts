export function isEslintCli(): boolean {
	const entry = process.argv[1];

	return typeof entry === "string" && ESLINT_CLI.test(entry);
}
