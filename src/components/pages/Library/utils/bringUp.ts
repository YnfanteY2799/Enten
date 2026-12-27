import { animate, type Transition } from "motion/react";

/** With this much room under the bar, in CSS pixels, the choices and a row of covers are in sight as they are. */
const ENOUGH = 520;

/**
 * Brings the filter to the top of the window while its choices open, or *Select* starts, so that the shelf is in sight. The wheel stops it.
 *
 * @example
 * ```ts
 * bringUp(strip, { duration: 0.36 });
 * ```
 */
export function bringUp(from: HTMLElement, transition: Transition): void {
	const page = document.getElementById("enten-main");
	const bar = from.closest("[data-lib-toolbar]") ?? document.querySelector("[data-lib-toolbar]");
	const start = bar?.previousElementSibling;
	if (!page || !bar || !start) return;
	const view = page.getBoundingClientRect();
	const away = start.getBoundingClientRect().top - view.top;
	if (away <= 0 || view.bottom - bar.getBoundingClientRect().bottom > ENOUGH) return;
	const top = page.scrollTop;
	const run = animate(top, top + away, { ...transition, onUpdate: (now) => page.scrollTo({ top: now, behavior: "instant" }) });
	const stop = (): void => run.stop();
	page.addEventListener("wheel", stop, { once: true, passive: true });
	void run.then(() => page.removeEventListener("wheel", stop));
}
