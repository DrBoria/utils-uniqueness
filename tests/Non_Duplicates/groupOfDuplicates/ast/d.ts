const share = (value: number): string => (Number.isFinite(value) ? `${Math.round(value * 100)}%` : "—");

/** One fact behind a part's score, drawn as a chip under its row. */
