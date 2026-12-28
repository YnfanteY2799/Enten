import { useMotionValueEvent, type MotionValue } from "motion/react";
import { useState } from "react";

/** A section is the current one once its top is this far under the window's, in CSS pixels. */
const REACHED = 180;
/** Room for the bar over a section that was jumped to. */
const UNDER_BAR = 92;

type Sections = {
	/** The ones the page has now: a row that found nothing is not there. */
	here: ReadonlyArray<string>;
	current: string | null;
	go: (id: string) => void;
};

/**
 * Which parts of the page there are, and which one is being read, by the id of their section or heading.
 *
 * @example
 * ```ts
 * const { here, current, go } = useSections(["series-units", "series-credits"], scrollY, reduce);
 * ```
 */
export default function useSections(ids: ReadonlyArray<string>, scrollY: MotionValue<number>, reduce: boolean): Sections {
	// State
	const [state, setState] = useState<{ here: ReadonlyArray<string>; current: string | null }>({ here: [], current: null });

	// Hooks
	useMotionValueEvent(scrollY, "change", () => {
		const found = ids.flatMap((id) => {
			const top = document.getElementById(id)?.getBoundingClientRect().top;
			return top === undefined ? [] : [{ id, top }];
		});
		const here = found.map(({ id }) => id);
		const page = document.getElementById("enten-main");
		// The last ones are short: the page ends before they get to the top.
		const end = page !== null && page.scrollHeight - page.scrollTop - page.clientHeight < 4;
		const current = (end ? here : found.filter(({ top }) => top <= REACHED).map(({ id }) => id)).slice(-1)[0] ?? null;
		setState((prev) => (prev.current === current && prev.here.join() === here.join() ? prev : { here, current }));
	});

	// Functions
	function go(id: string): void {
		const page = document.getElementById("enten-main");
		const part = document.getElementById(id);
		if (!page || !part) return;
		page.scrollTo({ top: page.scrollTop + part.getBoundingClientRect().top - UNDER_BAR, behavior: reduce ? "auto" : "smooth" });
	}

	return { ...state, go };
}
