/**
 * Stops everything the page draws, and starts it again where it was. For Gaming mode, while Enten is not in use, for the time
 * the privacy curtain covers the page, and for a locked Enten that nobody touches.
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

/** Who asks the page to rest. It draws again when none of them does any more. */
type RestReason = "gaming" | "curtain" | "lock";

const reasons = new Set<RestReason>();

/**
 * Stops or starts what the page draws, for one reason. Asking for what already is does nothing.
 *
 * Trap: start what has to be seen before asking for rest. What starts to move while the page rests is held at its first frame.
 *
 * @example
 * ```ts
 * setResting(true, "curtain");
 * ```
 */
export function setResting(on: boolean, why: RestReason = "gaming"): void {
	if (on) reasons.add(why);
	else reasons.delete(why);
	if (resting === reasons.size > 0) return;
	resting = reasons.size > 0;
	if (resting) {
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
