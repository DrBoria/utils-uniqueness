	const handleChange = useCallback(
		(event: FormEvent<HTMLInputElement>) => {
			const newValue = event.currentTarget.value;
			onChangeValue(newValue);
		},
		[onChangeValue],
	);
