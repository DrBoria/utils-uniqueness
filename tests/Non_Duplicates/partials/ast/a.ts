	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (readOnly) return;
		switch (e.key) {
			case "ArrowDown":
				setHighlightedIndex((prev) => Math.min(prev + 1, filteredOptions.length - 1));
				break;
			case "ArrowUp":
				setHighlightedIndex((prev) => Math.max(prev - 1, 0));
				break;
			case "Enter":
				if (isOpen && filteredOptions[highlightedIndex]) {
					handleSelectOption(filteredOptions[highlightedIndex]);
				}
				break;
			case "Escape":
				setIsOpen(false);
				break;
			default:
				break;
		}
	};
