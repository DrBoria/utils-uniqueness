	const onSlide = (direction: "prev" | "next") => {
		if (!carousel.current) return;

		const slideWidth = carousel.current.offsetWidth;
		const currentScrollLeft = carousel.current.scrollLeft;
		if (direction === "next") {
			if (slides.length - 1 <= currentSlideNumber) return;

			setCurrentSlideNumber(Math.min(currentSlideNumber + 1, slides.length - 1));
			carousel.current.scrollLeft = currentScrollLeft + slideWidth;
		} else {
			if (currentSlideNumber <= 0) return;

			setCurrentSlideNumber(Math.max(currentSlideNumber - 1, 0));
			carousel.current.scrollLeft = currentScrollLeft - slideWidth;
		}
	};
