	const handleKeyDown = (event: React.KeyboardEvent, index: number) => {
		if (event.key === "Enter" || event.key === " ") {
			handleTabClick(index);
		} else if (event.key === "ArrowRight" && orientation === "horizontal") {
			const nextTab = (index + 1) % tabs.length;
			handleTabClick(nextTab);
		} else if (event.key === "ArrowLeft" && orientation === "horizontal") {
			const prevTab = (index - 1 + tabs.length) % tabs.length;
			handleTabClick(prevTab);
		} else if (event.key === "ArrowDown" && orientation === "vertical") {
			const nextTab = (index + 1) % tabs.length;
			handleTabClick(nextTab);
		} else if (event.key === "ArrowUp" && orientation === "vertical") {
			const prevTab = (index - 1 + tabs.length) % tabs.length;
			handleTabClick(prevTab);
		}
	};
