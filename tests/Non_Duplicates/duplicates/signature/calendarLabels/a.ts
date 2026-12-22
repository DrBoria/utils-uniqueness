const getWeekdayLabels = (): string[] => {
	// 2024-01-07 is a Sunday, so the labels start at the week start.
	const formatter = new Intl.DateTimeFormat("en-US", { weekday: "short" });
	const labels: string[] = [];
	for (let index = 0; index < 7; index++) {
		labels.push(formatter.format(new Date(2024, 0, 7 + index)));
	}
	return labels;
};
