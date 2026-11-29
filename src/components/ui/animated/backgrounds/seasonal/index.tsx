import { isShellSettling, onShellSettled, onShellSettlingChange } from "@/components/ui/sidebar/utils/shellSettling.ts";
import { cityWeatherForDate, type CityWeather } from "./utils/cityWeather.ts";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { localHour } from "./utils/cityLights.ts";
import { renderPaper } from "./utils/paper.ts";
import { mulberry32 } from "./utils/math.ts";
import { SCENES } from "./utils/scenes.ts";

import type { Hemisphere, SceneId, ScenePointer } from "./utils/types.ts";

type SeasonalLayerProps = {
	id: SceneId;
	enabled: boolean;
	reducedMotion: boolean;
	className?: string;
	/** Calendar date used for city weather. Defaults to now. */
	date?: Date;
	hemisphere?: Hemisphere;
	/**
	 * Decimal hour (0–24) override for building lights. When omitted, the
	 * layer uses the local clock and re-checks every minute.
	 */
	hour?: number;
};

const FRAME_MS = 1000 / 30;
const CLOCK_MS = 60_000;
const MAX_DPR = 1.5;

function hashId(id: string): number {
	let h = 2166136261;
	for (let i = 0; i < id.length; i++) {
		h ^= id.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}

/**
 * Glyph-ink seasonal (or jazz / city) backdrop for the sidebar.
 *
 * Inspired by the Enten ascii/glyph pond — washi fibers, sparse punctuation,
 * hanging-scroll kanji, sumi-e stamps — but this is its own scene set, not a
 * copy of the koi simulation. Caps DPR and fps, paints one still frame when
 * the user prefers reduced motion, and pauses when the tab or layer is hidden.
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
	const dateRef = useRef(date);
	const hemiRef = useRef(hemisphere);
	const hourRef = useRef(hourOverride);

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
		const primaryOf = (): string => getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#b8361e";
		const inkOf = (dark: boolean): string => (dark ? "rgba(237,230,214,1)" : "rgba(40,32,24,1)");
		const hourOf = (): number => (typeof hourRef.current === "number" ? hourRef.current : clockHour);
		const weatherOf = (): CityWeather => cityWeatherForDate(dateRef.current ?? new Date(), hemiRef.current);

		const fit = (): { w: number; h: number } => {
			const r = host.getBoundingClientRect();
			const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
			const w = Math.max(1, Math.floor(r.width));
			const h = Math.max(1, Math.floor(r.height));
			canvas.width = Math.floor(w * dpr);
			canvas.height = Math.floor(h * dpr);
			canvas.style.width = `${w}px`;
			canvas.style.height = `${h}px`;
			const ctx = canvas.getContext("2d");
			if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			return { w, h };
		};

		const rebuildPaper = (cw: number, ch: number): void => {
			paper = renderPaper({
				w: cw + 24,
				h: ch + 24,
				dark: darkOf(),
				ink: inkOf(darkOf()),
				fieldGlyphs: scene.fieldGlyphs,
				seed: hashId(id),
				density: 0.11,
				fieldAlpha: darkOf() ? 0.2 : 0.22,
			});
		};

		let { w, h } = fit();
		state = scene.init(w, h, rng);
		rebuildPaper(w, h);
		const pointer: ScenePointer = { x: w / 2, y: h / 2, inside: false };

		const paint = (now: number): void => {
			const ctx = canvas.getContext("2d");
			if (!ctx) return;
			const dt = reducedMotion ? 0 : Math.min(0.05, (now - last) / 1000);
			last = now;
			const t = reducedMotion ? 8 : (now - t0) / 1000;
			const wind = reducedMotion ? 0 : Math.sin(t * 0.35) * 10;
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
				ctx,
				w,
				h,
				t,
				dt,
				dark: darkOf(),
				primary: primaryOf(),
				reduced: reducedMotion,
				pointer,
				wind,
				hour: hourOf(),
				weather: weatherOf(),
			});
		};

		const loop = (now: number): void => {
			if (!running) return;
			if (now - lastPaint >= FRAME_MS) {
				lastPaint = now;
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
			raf = requestAnimationFrame(loop);
		};

		const onVis = (): void => {
			visible = !document.hidden;
			if (visible) start();
			else stop();
		};

		const onResize = (): void => {
			if (isShellSettling()) return;
			const r = host.getBoundingClientRect();
			const nextW = Math.max(1, Math.floor(r.width));
			const nextH = Math.max(1, Math.floor(r.height));
			if (nextW === w && nextH === h) return;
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

		const themeWatch = new MutationObserver(() => {
			rebuildPaper(w, h);
			paint(performance.now());
		});
		themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-palette"] });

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
			document.removeEventListener("visibilitychange", onVis);
			window.removeEventListener("pointermove", onPointer);
			window.removeEventListener("pointerleave", onPointerLeave);
		};
	}

	// Effects
	useLayoutEffect(syncLiveInputs, [date, hemisphere, hourOverride]);
	useEffect(bindLayer, [id, enabled, reducedMotion]);

	if (!enabled) return null;

	return (
		<div ref={wrapRef} className={className} aria-hidden data-hour={hourOverride ?? undefined}>
			<canvas ref={canvasRef} className="block h-full w-full" />
		</div>
	);
}
