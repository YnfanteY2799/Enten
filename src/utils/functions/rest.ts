/**
 * Stops everything the page draws, and starts it again where it was. For Gaming mode, while Enten is not in use.
 *
 * Every moving thing here asks for its next frame: motion, the pond, the seasons, the pictures of dots. So one gate in front of
 * `requestAnimationFrame` stops them all, the same way a browser does for a page that is out of sight. CSS and Web Animations run
 * without frames, so those are paused one by one.
 *
 * Trap: this module has to run before `motion` does, which keeps the `requestAnimationFrame` it finds at its start. `main.tsx`
 * imports it first.
 */

const request = window.requestAnimationFrame.bind(window);
const cancel = window.cancelAnimationFrame.bind(window);

/** The frames asked for while at rest, by the number that was given out for them. Those are negative; the browser's are not. */
const held = new Map<number, FrameRequestCallback>();
/** The same numbers once the browser has them, so a late `cancelAnimationFrame` still finds its frame. */
const handedOver = new Map<number, number>();

let stopped: Array<Animation> = [];
let resting = false;
let lastHeld = 0;

window.requestAnimationFrame = (callback: FrameRequestCallback): number => {
	if (!resting) return request(callback);
	lastHeld -= 1;
	held.set(lastHeld, callback);
	return lastHeld;
};

window.cancelAnimationFrame = (handle: number): void => {
	if (handle >= 0) {
		cancel(handle);
		return;
	}
	held.delete(handle);
	const real = handedOver.get(handle);
	if (real !== undefined) cancel(real);
	handedOver.delete(handle);
};

/** For a clock that only moves what is on screen: it can leave out its turn. */
export function isResting(): boolean {
	return resting;
}

function stopAnimations(): void {
	for (const animation of document.getAnimations()) {
		if (animation.playState !== "running") continue;
		animation.pause();
		stopped.push(animation);
	}
}

// One that comes in meanwhile, such as a spinner.
for (const start of ["animationstart", "transitionrun"]) {
	document.addEventListener(start, () => {
		if (resting) stopAnimations();
	});
}

/**
 * Stops or starts what the page draws. Asking for what already is does nothing.
 *
 * @example
 * ```ts
 * setResting(true);
 * ```
 */
export function setResting(on: boolean): void {
	if (resting === on) return;
	resting = on;
	if (on) {
		stopAnimations();
		return;
	}
	for (const animation of stopped) if (animation.playState === "paused") animation.play();
	stopped = [];
	for (const [handle, callback] of held) {
		const real = request((time) => {
			handedOver.delete(handle);
			callback(time);
		});
		handedOver.set(handle, real);
	}
	held.clear();
}
