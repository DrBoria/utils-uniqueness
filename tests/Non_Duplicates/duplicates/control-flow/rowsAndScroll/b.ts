	const handleScroll = debounce((e: React.UIEvent<HTMLDivElement>) => {
		if (!isMobile || !carousel.current) return;

		const scrollLeft = (e.target as HTMLDivElement).scrollLeft;
		const direction = scrollLeft - previousScrollPositionRef.current;

		if (direction < 0) {
			setCurrentSlideNumber(Math.max(currentSlideNumber - 1, 0));
		} else if (direction > 0) {
			setCurrentSlideNumber(Math.min(currentSlideNumber + 1, slides.length - 1));
		}

		// Update the previous scroll position for the next invocation
		previousScrollPositionRef.current = scrollLeft;
	}, 50);
