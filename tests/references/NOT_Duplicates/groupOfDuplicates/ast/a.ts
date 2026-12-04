	const handleSelectOption = (option: TOption) => {
		if (readOnly) return;
		onChange(option);
		setIsOpen(false);
	};
