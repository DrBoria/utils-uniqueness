	const handleInput = () => {
		const inputValue = inputRef.current?.textContent || "";
		if (onChange)
			onChange({
				target: { value: inputValue },
			} as ChangeEvent<HTMLInputElement>);
	};
