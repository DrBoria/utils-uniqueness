export function registerScreenshotTool(
	mcpServer: McpServer,
	getScreenshot: (options: ScreenshotOptions) => Promise<ScreenshotResult | null>,
): void {
	mcpServer.tool(
		"get_screenshot",
		{
			target: z
				.enum(["active", "screen"])
				.optional()
				.describe("'active' (default) captures the focused window, 'screen' the whole desktop"),
			window: z
				.string()
				.optional()
				.describe("Caption substring of the window to capture (raised before the shot)"),
			width: z.number().int().min(200).max(4000).optional().describe("Result width in pixels (default 1800)"),
			crop: z
				.array(z.number().int().min(0))
				.length(4)
				.optional()
				.describe("Optional [x, y, width, height] crop applied before resizing"),
		},
		async ({ target, width, crop, window }) => {
			const shot = await getScreenshot({
				target: target ?? "active",
				width,
				crop: crop as ScreenshotOptions["crop"],
				window,
			})
			if (!shot) {
				return {
                                        content: [{ type: "text", text: "Screenshot failed: the host returned no image" }],
			}

			return {
				content: [
					{ type: "image", data: shot.data, mimeType: shot.mimeType },
					{
						type: "text",
						text: `screenshot ${shot.width ?? "?"}x${shot.height ?? "?"} (target=${target ?? "active"})`,
					},
				],
			}
		},
	)
}
