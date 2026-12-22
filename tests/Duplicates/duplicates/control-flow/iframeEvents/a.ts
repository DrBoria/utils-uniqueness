async function clickInIframe(ctx: DomHandlerContext, selector: string, requestId: string): Promise<boolean> {
	const { postMessage, queryIframe, resolveSelectorInIframe } = ctx
	const iframeTarget = await resolveSelectorInIframe(selector)
	if (!iframeTarget) return false

	try {
		await queryIframe(iframeTarget.iframe, {
			type: "dom-action",
			command: "click",
			selector: iframeTarget.innerSelector,
		})
		postMessage({
			type: "domResponse",
			requestId,
			text: `Clicked ${iframeTarget.innerSelector} inside iframe via postMessage`,
		})
	} catch (err) {
		postMessage({
			type: "domResponse",
			requestId,
			text: `Error clicking inside iframe: ${err instanceof Error ? err.message : String(err)}`,
		})
	}
	return true
}
