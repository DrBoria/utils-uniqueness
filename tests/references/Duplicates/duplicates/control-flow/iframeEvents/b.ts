async function scrollInIframe(
	ctx: DomHandlerContext,
	selector: string,
	direction: string,
	requestId: string,
): Promise<boolean> {
	const { postMessage, queryIframe, resolveSelectorInIframe } = ctx
	const iframeTarget = await resolveSelectorInIframe(selector)
	if (!iframeTarget) return false

	try {
		await queryIframe(iframeTarget.iframe, {
			type: "dom-action",
			command: "scroll",
			selector: iframeTarget.innerSelector,
			direction,
		})
		postMessage({
			type: "domResponse",
			requestId,
			text: `Scrolled ${direction} inside iframe via postMessage`,
		})
	} catch (err) {
		postMessage({
			type: "domResponse",
			requestId,
			text: `Error scrolling inside iframe: ${err instanceof Error ? err.message : String(err)}`,
		})
	}
	return true
}
