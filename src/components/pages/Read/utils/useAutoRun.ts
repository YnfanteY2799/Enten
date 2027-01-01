import { useEffect, useEffectEvent, useRef, useState } from "react";
import { isControl } from "./view.ts";

type AutoRunProps = {
	/** A panel is open, or it is not here yet: it waits. */
	waits: boolean;
	/** Enten is locked, or there is nothing to read. */
	over: boolean;
	/** `null`: the pages turn. Else points of the strip in a second. */
	speed: number | null;
	/** Until the page turns. */
	seconds: number;
	/** What is on the screen. When it is something else, the time begins again. */
	page: string;
	/** Moves the strip on. False: it is at its end. */
	glide: (by: number) => boolean;
	/** Turns the page. False: there is no other. */
	turn: () => boolean;
};

/** These only stop it. Every other key also does what it always does. */
const STOPS: ReadonlySet<string> = new Set([" ", "Escape", "Enter"]);

/** How long after a press that stopped it the click of that press can still come, in milliseconds. */
const CLICK_WAIT = 400;

/**
 * The strip moves, or the pages turn, by themselves (F125). A click on the page, the wheel or any key stops it, and so do the end of the chapter,
 * the lock and a window that is not seen. It never opens the next chapter. The screen stays on as long as it runs.
 *
 * @example
 * ```ts
 * const auto = useAutoRun({ waits: panel !== null, over: locked, speed: null, seconds: 15, page: "4", glide, turn });
 * ```
 */
export default function useAutoRun(props: AutoRunProps): { running: boolean; toggle: () => void } {
	// Props
	const { waits, over, speed, seconds, page } = props;

	// Refs
	const swallowUntil = useRef<number>(0);

	// State
	const [on, setOn] = useState<boolean>(false);

	// Constants
	const running = on && !over;
	const strip = speed !== null;
	// Stopped, and not only paused: it does not go on by itself after the lock.
	if (on && over) setOn(false);

	// Memoized Functions
	const glide = useEffectEvent((seconds: number): boolean => props.glide((speed ?? 0) * seconds));
	const turn = useEffectEvent((): void => {
		if (!props.turn()) setOn(false);
	});

	// Effects
	// Not in the effect below: the click of the press that stopped it only comes once that one is cleaned up.
	useEffect(() => {
		const onClick = (event: MouseEvent): void => {
			if (performance.now() < swallowUntil.current) event.stopPropagation();
		};
		window.addEventListener("click", onClick, true);
		return (): void => window.removeEventListener("click", onClick, true);
	}, []);

	useEffect(() => {
		if (!running) return;
		const stop = (): void => setOn(false);
		const onHidden = (): void => {
			if (document.hidden) stop();
		};
		const onKey = (event: KeyboardEvent): void => {
			// `A` is its own switch, and Tab and the like only look around.
			if (event.key.toLowerCase() === "a" || ["Tab", "Shift", "Control", "Alt", "Meta"].includes(event.key)) return;
			if (event.target instanceof Element && event.target.closest("[data-watch-panel], [data-read-bars]")) return;
			stop();
			if (!STOPS.has(event.key)) return;
			event.preventDefault();
			event.stopPropagation();
		};
		const isPage = ({ target }: Event): boolean =>
			target instanceof Element && target.closest("[data-read-paged], [data-read-strip], [data-novel]") !== null && !isControl(target);
		const onPointer = (event: PointerEvent): void => {
			if (!isPage(event)) return;
			stop();
			// It does not turn the page as well.
			swallowUntil.current = performance.now() + CLICK_WAIT;
			event.stopPropagation();
		};
		const onWheel = (event: WheelEvent): void => {
			if (isPage(event)) stop();
		};
		window.addEventListener("keydown", onKey, true);
		window.addEventListener("pointerdown", onPointer, true);
		window.addEventListener("wheel", onWheel, { capture: true, passive: true });
		document.addEventListener("visibilitychange", onHidden);
		return (): void => {
			window.removeEventListener("keydown", onKey, true);
			window.removeEventListener("pointerdown", onPointer, true);
			window.removeEventListener("wheel", onWheel, { capture: true });
			document.removeEventListener("visibilitychange", onHidden);
		};
	}, [running]);

	useEffect(() => {
		if (!running) return;
		let sentinel: WakeLockSentinel | null = null;
		let gone = false;
		navigator.wakeLock
			?.request("screen")
			.then((lock) => {
				if (gone) void lock.release();
				else sentinel = lock;
			})
			.catch(() => undefined);
		return (): void => {
			gone = true;
			void sentinel?.release();
		};
	}, [running]);

	useEffect(() => {
		if (!running || waits || !strip) return;
		let before = performance.now();
		let frame = requestAnimationFrame(function step(now) {
			// After a pause of the whole window it does not jump.
			const more = glide(Math.min(0.1, Math.max(0, now - before) / 1000));
			before = now;
			if (more) frame = requestAnimationFrame(step);
			else setOn(false);
		});
		return (): void => cancelAnimationFrame(frame);
	}, [running, waits, strip]);

	useEffect(() => {
		if (!running || waits || strip) return;
		// Another page begins its own time.
		void page;
		const timer = window.setInterval(turn, seconds * 1000);
		return (): void => window.clearInterval(timer);
	}, [running, waits, strip, seconds, page]);

	return { running, toggle: () => setOn((now) => !now) };
}
