/** A moment as a date field writes it, in the time of this computer: "2026-12-26". */
export function dayOf(at: number | null): string {
	if (at === null) return "";
	const date = new Date(at);
	const two = (part: number): string => String(part).padStart(2, "0");
	return `${String(date.getFullYear()).padStart(4, "0")}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** The start of that day here. `null` for an empty field, or a day before 1970, which nothing here can have. */
export function momentOf(day: string): number | null {
	const [year, month, date] = day.split("-").map(Number);
	if (!year || !month || !date) return null;
	const at = new Date(year, month - 1, date).getTime();
	return at >= 0 ? at : null;
}
