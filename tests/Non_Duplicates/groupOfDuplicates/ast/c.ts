const score = (value: number): string => (Number.isFinite(value) ? value.toFixed(2) : "—");

/** A 0..1 share as a whole percent (`—` when the number is not finite). */
