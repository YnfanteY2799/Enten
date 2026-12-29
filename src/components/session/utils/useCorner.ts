import { animate, useMotionValue, useMotionValueEvent, useReducedMotion, type MotionValue } from "motion/react";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { playerPlace } from "@/api/Player/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useLayoutEffect, useEffectEvent, useRef, useState } from "react";

/** In CSS pixels, as RC-21 has it. */
export const MINI = { width: 320, height: 180, radius: 16, gap: 20 } as const;

/** Clockwise, from where it begins. */
const CORNERS = ["bottomRight", "bottomLeft", "topLeft", "topRight"] as const;

type Corner = (typeof CORNERS)[number];
type Spot = { x: number; y: number };

/** The corner that was picked last, until Enten closes. */
let picked: Corner = "bottomRight";

/** How far it can go. */
function room(): Spot {
	return { x: Math.max(0, window.innerWidth - MINI.width - MINI.gap), y: Math.max(0, window.innerHeight - MINI.height - MINI.gap) };
}

function spotOf(corner: Corner): Spot {
	const { x, y } = room();
	return { x: corner.endsWith("Left") ? MINI.gap : x, y: corner.startsWith("top") ? MINI.gap : y };
}

function nearest({ x, y }: Spot): Corner {
	const far = room();
	const left = x < far.x / 2;
	if (y < far.y / 2) return left ? "topLeft" : "topRight";
	return left ? "bottomLeft" : "bottomRight";
}

/** The whole window but for a round-cornered part of it. */
function hole({ x, y }: Spot): string {
	const { width, height, radius: r } = MINI;
	const arc = (dx: number, dy: number): string => `a${String(r)} ${String(r)} 0 0 1 ${String(dx)} ${String(dy)}`;
	const [w, h] = [width - 2 * r, height - 2 * r].map(String);
	return `path(evenodd, "M0 0H${String(window.innerWidth)}V${String(window.innerHeight)}H0ZM${String(x + r)} ${String(y)}h${w}${arc(r, r)}v${h}${arc(-r, r)}h-${w}${arc(-r, -r)}v-${h}${arc(r, -r)}Z")`;
}

/**
 * Keeps the mini-player (F165) in a corner of the window: the video, which is a window of its own under the page, and the hole in the shell that
 * shows it. It is dragged to another corner, or goes on to the next one with `move`.
 *
 * @example
 * ```tsx
 * const { x, y, move, drop } = useCorner();
 * <m.div drag dragMomentum={false} style={{ x, y }} onDragEnd={drop} />
 * ```
 */
export default function useCorner(): { x: MotionValue<number>; y: MotionValue<number>; bounds: Spot; move: () => void; drop: () => void } {
	// Refs
	const frame = useRef<number | null>(null);
	/** One place at a time on its way, and the last one always arrives. */
	const busy = useRef<boolean>(false);
	const late = useRef<boolean>(false);

	// State
	const [bounds, setBounds] = useState<Spot>(room);

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const x = useMotionValue<number>(spotOf(picked).x);
	const y = useMotionValue<number>(spotOf(picked).y);

	// Functions
	async function tell(): Promise<void> {
		if (busy.current) {
			late.current = true;
			return;
		}
		busy.current = true;
		const scale = window.devicePixelRatio;
		const [left, top] = [Math.floor(x.get() * scale), Math.floor(y.get() * scale)];
		await playerPlace({
			x: left,
			y: top,
			width: Math.ceil((x.get() + MINI.width) * scale) - left,
			height: Math.ceil((y.get() + MINI.height) * scale) - top,
		}).catch(() => undefined);
		busy.current = false;
		if (late.current) {
			late.current = false;
			void tell();
		}
	}

	function show(): void {
		const shell = document.querySelector<HTMLElement>("[data-enten-shell]");
		if (shell) shell.style.clipPath = hole({ x: x.get(), y: y.get() });
		if (isTauriRuntime()) void tell();
	}

	function soon(): void {
		frame.current ??= window.requestAnimationFrame(() => {
			frame.current = null;
			show();
		});
	}

	function go(corner: Corner): void {
		picked = corner;
		const spot = spotOf(corner);
		const how = { duration: reduce ? 0 : 0.28, ease: MOTION_EASE_SMOOTH };
		void animate(x, spot.x, how);
		void animate(y, spot.y, how);
	}

	// Memoized Functions
	const start = useEffectEvent(show);
	const resized = useEffectEvent((): void => {
		const spot = spotOf(picked);
		setBounds(room());
		x.jump(spot.x);
		y.jump(spot.y);
		soon();
	});

	// Dependant Hooks
	useMotionValueEvent(x, "change", soon);
	useMotionValueEvent(y, "change", soon);

	// Effects
	useLayoutEffect(() => {
		const root = document.documentElement;
		const onResize = (): void => resized();
		root.dataset.mini = "";
		start();
		window.addEventListener("resize", onResize);
		return (): void => {
			window.removeEventListener("resize", onResize);
			if (frame.current !== null) window.cancelAnimationFrame(frame.current);
			frame.current = null;
			delete root.dataset.mini;
			document.querySelector<HTMLElement>("[data-enten-shell]")?.style.removeProperty("clip-path");
		};
	}, []);

	return {
		x,
		y,
		bounds,
		move: () => go(CORNERS[(CORNERS.indexOf(picked) + 1) % CORNERS.length] ?? "bottomRight"),
		drop: () => go(nearest({ x: x.get(), y: y.get() })),
	};
}
