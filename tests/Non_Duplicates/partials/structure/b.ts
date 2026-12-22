export const tokensOf = (text: string, lang: string): readonly CodeToken[] => {
	// Flattens Prism's nested token stream into `{ text, type }`, letting a child
	// inherit its parent's class when it has none of its own, so the caller can
	// map one class to one ink without walking a tree.
	const flatten = (stream: Prism.TokenStream, parentType: string, out: CodeToken[]): void => {
		const items = Array.isArray(stream) ? stream : [stream];
		for (const piece of items) {
			out.push({ text: typeof piece === "string" ? piece : parentType, type: parentType });
		}
	};

	const grammar = grammarOf(lang);
	const out: CodeToken[] = [];
	flatten(Prism.tokenize(text, Prism.languages[grammar]), "", out);
	return out.filter((token) => token.text.length > 0);
};
