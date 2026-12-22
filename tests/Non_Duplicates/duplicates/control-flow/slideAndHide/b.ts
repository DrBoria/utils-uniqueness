	const onHide = () => {
		setIsClosing(true);
		setTimeout(() => {
			setModalData(null);
			setIsClosing(false);
		}, 200);
	};
