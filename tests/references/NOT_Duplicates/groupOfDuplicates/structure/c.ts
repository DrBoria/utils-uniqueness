	const handleToggleDropdown = () => {
		if (readOnly) return;
		setIsOpen(!isOpen);
		setSearchTerm("");
	};
