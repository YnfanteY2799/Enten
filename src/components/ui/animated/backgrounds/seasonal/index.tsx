import { isShellSettling, onShellSettled, onShellSettlingChange } from "@/components/ui/sidebar/utils/shellSettling.ts";
import { cityWeatherForDate, type CityWeather } from "./utils/cityWeather.ts";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { localHour } from "./utils/cityLights.ts";
import { cellDevicePx, ditherImage } from "./utils/dither.ts";
import { renderPaper } from "./utils/paper.ts";
import { mulberry32 } from "./utils/math.ts";
import { SCENES } from "./utils/scenes.ts";
import { gustAt } from "./utils/life.ts";

import type { Hemisphere, SceneId, ScenePointer } from "./utils/types.ts";

type SeasonalLayerProps = {
	/** Calendar date used for city weather. Defaults to now. */
	date?: Date;
	id: SceneId;
	enabled: boolean;
	className?: string;
	reducedMotion: boolean;
	hemisphere?: Hemisphere;
	/**
	 * Decimal hour (0–24) override for building lights. When omitted, the
	 * layer uses the local clock and re-checks every minute.
	 */
	hour?: number | null;
};

const FRAME_MS = 1000 / 30;
const CLOCK_MS = 60_000;
/** `--primary` cross-fades for 700 ms on <html> (app.css). The colour is read again each frame for this long after a change. */
const PRIMARY_SETTLE_MS = 900;

function hashId(id: string): number {
	let h = 2166136261;
	for (let i = 0; i < id.length; i++) {
		h ^= id.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}

/**
 * Glyph-ink backdrop for the sidebar: one scene per app palette, plus the calendar set.
 *
 * Inspired by the Enten ascii/glyph pond — washi fibers, sparse punctuation,
 * hanging-scroll kanji, sumi-e stamps — but this is its own scene set, not a
 * copy of the koi simulation. Caps fps, paints one still frame when the user
 * prefers reduced motion, and pauses when the tab or layer is hidden.
 *
 * Every frame is dithered: the scene is painted at one sample per ~2px cell, run through a Bayer matrix
 * (`utils/dither.ts`) and scaled up with hard pixel edges. Painting a quarter of the pixels pays for the readback.
 *
 * Trap: the accent is not read from the page on every frame, which asks for its style each time. It is kept, and read again while
 * it can still be changing: after the theme, the palette or the mode changed, and when the loop starts.
 *
 * Trap: live `date` / `hemisphere` / `hour` are read through refs so the
 * rAF loop is not torn down on every clock tick or demo override.
 *
 * @example
 * ```tsx
 * <SeasonalLayer id="tokyo-night" enabled reducedMotion={false} hour={19.5} />
 * ```
 */
export default function SeasonalLayer(props: SeasonalLayerProps): ReactNode {
	// Props
	const { id, enabled, reducedMotion, className, date, hemisphere = "north", hour: hourOverride } = props;

	// Refs
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const wrapRef = useRef<HTMLDivElement>(null);
	const hourRef = useRef(hourOverride);
	const hemiRef = useRef(hemisphere);
	const dateRef = useRef(date);

	// Functions
	function syncLiveInputs(): void {
		dateRef.current = date;
		hemiRef.current = hemisphere;
		hourRef.current = hourOverride;
	}

	function bindLayer(): (() => void) | undefined {
		const canvas = canvasRef.current;
		const host = wrapRef.current;
		if (!canvas || !host || !enabled) return;

		const scene = SCENES[id];
		if (!scene) return;

		let raf = 0;
		let running = false;
		let state: unknown = null;
		let paper: HTMLCanvasElement | null = null;
		let last = performance.now();
		let lastPaint = 0;
		const t0 = last;
		const rng = mulberry32(hashId(id) + 17);
		let visible = !document.hidden;
		let intersecting = true;
		let clockHour = localHour();

		const darkOf = (): boolean => document.documentElement.classList.contains("dark");
		const readPrimary = (): string => getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#b8361e";
		let primary = readPrimary();
		let primaryMovesUntil = 0;
		let settled = 0;
		const primaryOf = (now: number): string => {
			if (now < primaryMovesUntil) primary = readPrimary();
			return primary;
		};
		const inkOf = (dark: boolean): string => (dark ? "rgba(237,230,214,1)" : "rgba(40,32,24,1)");
		const hourOf = (): number => (typeof hourRef.current === "number" ? hourRef.current : clockHour);
		const weatherOf = (): CityWeather => cityWeatherForDate(dateRef.current ?? new Date(), hemiRef.current);

		// Layout size, not `getBoundingClientRect`: a page that opens with a zoom would be measured too small, and nothing fires when the zoom ends.
		const hostSize = (): { w: number; h: number } => ({ w: Math.max(1, host.clientWidth), h: Math.max(1, host.clientHeight) });

		// Read back every frame, so the canvas is kept in memory rather than on the GPU.
		const ctx = canvas.getContext("2d", { willReadFrequently: true });
		if (!ctx) return;

		/** One canvas pixel per dither cell. The CSS box can run a cell past the host, which clips it. */
		const fit = (): { w: number; h: number } => {
			const dpr = window.devicePixelRatio || 1;
			const cell = cellDevicePx(dpr) / dpr;
			const { w, h } = hostSize();
			canvas.width = Math.ceil(w / cell);
			canvas.height = Math.ceil(h / cell);
			canvas.style.width = `${String(canvas.width * cell)}px`;
			canvas.style.height = `${String(canvas.height * cell)}px`;
			ctx.setTransform(1 / cell, 0, 0, 1 / cell, 0, 0);
			return { w, h };
		};

		const rebuildPaper = (cw: number, ch: number): void => {
			paper = renderPaper({
				w: cw + 24,
				h: ch + 24,
				density: 0.11,
				dark: darkOf(),
				seed: hashId(id),
				ink: inkOf(darkOf()),
				fieldGlyphs: scene.fieldGlyphs,
				fieldAlpha: darkOf() ? 0.2 : 0.22,
			});
		};

		let { w, h } = fit();
		state = scene.init(w, h, rng);
		rebuildPaper(w, h);
		const pointer: ScenePointer = { x: w / 2, y: h / 2, inside: false };

		const paint = (now: number): void => {
			const dt = reducedMotion ? 0 : Math.min(0.05, (now - last) / 1000);
			last = now;
			const t = reducedMotion ? 8 : (now - t0) / 1000;
			const gust = reducedMotion ? 0 : gustAt(t);
			const wind = reducedMotion ? 0 : Math.sin(t * 0.35) * 10 + gust * 52;
			ctx.clearRect(0, 0, w, h);
			if (paper) {
				const ox = pointer.inside ? (pointer.x / w - 0.5) * -12 : 0;
				const oy = pointer.inside ? (pointer.y / h - 0.5) * -8 : 0;
				ctx.drawImage(paper, -12 + ox, -12 + oy, w + 24, h + 24);
			}
			const veil = darkOf() ? scene.veil.dark : scene.veil.light;
			ctx.fillStyle = veil;
			ctx.fillRect(0, 0, w, h);
			scene.frame(state, {
				w,
				h,
				t,
				dt,
				ctx,
				wind,
				gust,
				pointer,
				hour: hourOf(),
				dark: darkOf(),
				primary: primaryOf(now),
				weather: weatherOf(),
				reduced: reducedMotion,
			});
			const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
			ditherImage(image);
			ctx.putImageData(image, 0, 0);
		};

		const loop = (now: number): void => {
			if (!running) return;
			// By the number of the step, not by the time since the last one: what else paints at this rate does so on the same frames.
			const step = Math.floor(now / FRAME_MS);
			if (step !== lastPaint) {
				lastPaint = step;
				paint(now);
			}
			raf = requestAnimationFrame(loop);
		};

		const stop = (): void => {
			running = false;
			cancelAnimationFrame(raf);
		};

		const start = (): void => {
			if (running || reducedMotion || !visible || !intersecting) return;
			running = true;
			last = performance.now();
			primaryMovesUntil = last + PRIMARY_SETTLE_MS;
			raf = requestAnimationFrame(loop);
		};

		const onVis = (): void => {
			visible = !document.hidden;
			if (visible) start();
			else stop();
		};

		const onResize = (): void => {
			if (isShellSettling()) return;
			const size = hostSize();
			if (size.w === w && size.h === h) return;
			const next = fit();
			w = next.w;
			h = next.h;
			scene.resize?.(state, w, h, rng);
			rebuildPaper(w, h);
			paint(performance.now());
		};

		const ro = new ResizeObserver(onResize);
		ro.observe(host);
		const unsubSettled = onShellSettled(onResize);
		const unsubSettling = onShellSettlingChange((next: boolean): void => {
			if (next) stop();
			else start();
		});
		const io = new IntersectionObserver((entries) => {
			intersecting = entries.some((e) => e.isIntersecting);
			if (intersecting) start();
			else stop();
		});
		io.observe(host);
		document.addEventListener("visibilitychange", onVis);

		const onPointer = (e: PointerEvent): void => {
			const r = host.getBoundingClientRect();
			pointer.x = e.clientX - r.left;
			pointer.y = e.clientY - r.top;
			pointer.inside = pointer.x >= -8 && pointer.y >= -8 && pointer.x <= w + 8 && pointer.y <= h + 8;
		};
		const onPointerLeave = (): void => {
			pointer.inside = false;
		};
		window.addEventListener("pointermove", onPointer, { passive: true });
		window.addEventListener("pointerleave", onPointerLeave);

		/** The accent once its cross-fade is over, for a scene that is not running and so would keep the colour of the first moment. */
		const paintSettled = (): void => {
			primary = readPrimary();
			if (!running) paint(performance.now());
		};

		const themeWatch = new MutationObserver(() => {
			const now = performance.now();
			primaryMovesUntil = now + PRIMARY_SETTLE_MS;
			rebuildPaper(w, h);
			paint(now);
			window.clearTimeout(settled);
			settled = window.setTimeout(paintSettled, PRIMARY_SETTLE_MS);
		});
		themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-palette", "data-mode"] });

		const clock = window.setInterval(() => {
			clockHour = localHour();
			if (typeof hourRef.current !== "number") paint(performance.now());
		}, CLOCK_MS);

		paint(performance.now());
		if (!reducedMotion) start();

		void document.fonts?.ready.then(() => {
			rebuildPaper(w, h);
			paint(performance.now());
		});

		return () => {
			stop();
			unsubSettled();
			unsubSettling();
			ro.disconnect();
			io.disconnect();
			themeWatch.disconnect();
			window.clearInterval(clock);
			window.clearTimeout(settled);
			document.removeEventListener("visibilitychange", onVis);
			window.removeEventListener("pointermove", onPointer);
			window.removeEventListener("pointerleave", onPointerLeave);
		};
	}

	// Effects
	useLayoutEffect(syncLiveInputs, [date, hemisphere, hourOverride]);
	useEffect(bindLayer, [id, enabled, reducedMotion]);

	return !enabled ? null : (
		<div ref={wrapRef} className={className} aria-hidden data-hour={hourOverride ?? undefined}>
			<canvas ref={canvasRef} className="block [image-rendering:pixelated]" />
		</div>
	);
}
