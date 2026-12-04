export const tokensOf = (text: string, lang: string): readonly CodeToken[] => {
	// Flattens Prism's nested token stream into `{ text, type }`, letting a child
	// inherit its parent's class when it has none of its own, so the caller can
	// map one class to one ink without walking a tree.
	const flatten = (stream: Prism.TokenStream, parentType: string, out: CodeToken[]): void => {
		if (typeof stream === "string") {
			out.push({ text: stream, type: parentType });
			return;
		}
		if (Array.isArray(stream)) {
			for (const piece of stream) flatten(piece, parentType, out);
			return;
		}
		const type = typeof stream.type === "string" ? stream.type : parentType;
		flatten(stream.content as Prism.TokenStream, type, out);
	};

	const grammar = grammarOf(lang);
	const out: CodeToken[] = [];
	flatten(Prism.tokenize(text, Prism.languages[grammar]), "", out);
	return out.filter((token) => token.text.length > 0);
};
