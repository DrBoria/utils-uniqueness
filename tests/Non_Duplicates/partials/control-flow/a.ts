	const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
		setValue(e.target.value);
		if (!externalSetValue) {
			setIsPristine(e.target.value === initialValue);
		}
	};
