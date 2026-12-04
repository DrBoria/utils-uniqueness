	const flatten = (stream: Prism.TokenStream, inherited: string, out: CodeToken[]): void => {
		if (typeof stream === "string") {
			out.push({ text: stream, type: inherited });
			return;
		}
		if (Array.isArray(stream)) {
			for (const piece of stream) flatten(piece, inherited, out);
			return;
		}
		const type = typeof stream.type === "string" ? stream.type : inherited;
		flatten(stream.content as Prism.TokenStream, type, out);
	};
