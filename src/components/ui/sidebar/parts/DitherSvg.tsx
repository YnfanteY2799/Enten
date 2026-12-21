import { onThemeChange, paintDithered, wipeIn } from "../utils/ditherSprite.ts";
import { useLayoutEffect, useRef, useState } from "react";

import type { CSSProperties, ReactElement, ReactNode } from "react";

type DitherSvgProps = {
	/** One `<svg>`. It stays in the DOM, hidden, as the source; colours may be `var(--…)` set on an ancestor. */
	children: ReactElement;
	/** Sizes and places the box the sprite covers. */
	className?: string;
	style?: CSSProperties;
	/** Light-to-dark shading before the dither, so flat fills break into dots. Off for tiny glyphs. */
	shade?: boolean;
	/** Reveal the sprite once, corner to corner, starting `delay` seconds after mount. Leave out under reduced motion. */
	wipe?: { delay: number; duration: number };
};

/**
 * Shows its SVG child as a dithered pixel sprite, in the sidebar scenes' 2px Bayer look.
 *
 * Trap: it paints after layout and again on a resize or a theme change; until then the box is empty, which the
 * crest's fade-in covers. If the browser will not rasterise the SVG it shows the vector instead.
 *
 * @example
 * ```tsx
 * <DitherSvg className="absolute inset-0"><svg viewBox="0 0 10 10"><circle cx={5} cy={5} r={5} fill="var(--c)" /></svg></DitherSvg>
 * ```
 */
export default function DitherSvg({ children, className, style, shade = true, wipe }: DitherSvgProps): ReactNode {
	// Refs
	const hostRef = useRef<HTMLSpanElement>(null);
	const sourceRef = useRef<HTMLSpanElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	/** When the reveal starts, fixed at mount so a slow first paint does not push it back. Null once it has played. */
	const wipeAtRef = useRef<number | null>(wipe ? performance.now() + wipe.delay * 1000 : null);
	/** Read at paint time, so a new `wipe` object each render does not rebind the sprite. */
	const wipeLengthRef = useRef<number>(wipe?.duration ?? 0);

	// State
	const [failed, setFailed] = useState<boolean>(false);

	// Functions
	function bindSprite(): (() => void) | undefined {
		// After a failure the vector shows and nothing is painted.
		if (failed) return;
		const host = hostRef.current;
		const canvas = canvasRef.current;
		const svg = sourceRef.current?.querySelector("svg");
		if (!host || !canvas || !svg) return;
		let latest = 0;
		let stopWipe = (): void => undefined;
		/** Size of the last paint. Trap: a ResizeObserver reports once as soon as it observes; repainting then would cut the wipe short. */
		let painted = "";

		function paint(): void {
			if (!host || !canvas || !svg) return;
			const ticket = ++latest;
			painted = `${String(host.clientWidth)}x${String(host.clientHeight)}`;
			stopWipe();
			void paintDithered(svg, host, canvas, shade, () => ticket === latest).then((ok: boolean): void => {
				if (ticket !== latest) return;
				if (!ok) {
					setFailed(true);
					return;
				}
				const at = wipeAtRef.current;
				if (at === null || canvas.width === 0) return;
				wipeAtRef.current = null;
				stopWipe = wipeIn(canvas, at, wipeLengthRef.current);
			});
		}

		paint();
		const resize = new ResizeObserver((): void => {
			if (`${String(host.clientWidth)}x${String(host.clientHeight)}` !== painted) paint();
		});
		resize.observe(host);
		const unwatch = onThemeChange(paint);
		return (): void => {
			latest = -1;
			stopWipe();
			resize.disconnect();
			unwatch();
		};
	}

	// Effects
	useLayoutEffect(bindSprite, [shade, failed]);

	return (
		<span ref={hostRef} className={className} style={style}>
			<span ref={sourceRef} className={failed ? "absolute inset-0 [&>svg]:block [&>svg]:size-full" : "hidden"}>
				{children}
			</span>
			{!failed && <canvas ref={canvasRef} aria-hidden className="absolute top-0 right-0 block [image-rendering:pixelated]" />}
		</span>
	);
}
