const getCalendarCells = (today: Date = new Date()): CalendarCell[] => {
	const totalCells = 42;
	const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
	const current = new Date(today.getFullYear(), today.getMonth(), 1 - firstDayOfMonth.getDay());
	const cells: CalendarCell[] = [];

	for (let index = 0; index < totalCells; index++) {
		cells.push({
			key: formatKey(current),
			dayOfMonth: String(current.getDate()),
			isCurrentMonth: current.getMonth() === today.getMonth(),
		});
		current.setDate(current.getDate() + 1);
	}

	return cells;
};
