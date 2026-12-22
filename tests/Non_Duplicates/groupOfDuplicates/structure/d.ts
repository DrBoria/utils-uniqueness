	const handleClear = (e: React.MouseEvent) => {
		e.stopPropagation();
		if (!readOnly) {
			onChange(null);
			setIsOpen(false);
		}
	};
