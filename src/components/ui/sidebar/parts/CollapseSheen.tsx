import { animate, m, useMotionValue, useTransform } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { useCollapseMotion } from "../utils/useCollapseMotion.ts";
import { ENTER_NEON, ENTER_SLASH } from "../utils/chrome.ts";
import { cn } from "@/utils/functions/helpers.ts";

/**
 * A one-shot highlight that plays with a pointer collapse / expand, matching
 * the active entrance family (ink wipe, neon glow, katana slash, shoji wash).
 *
 * Trap: this is decorative. Keyboard and reduced-motion toggles skip it.
 *
 * @example
 * ```tsx
 * <CollapseSheen />
 * ```
 */
export default function CollapseSheen(): ReactNode {
	// Hooks
	const { collapsed, instant, preset } = useCollapseMotion();
	const play = useMotionValue<number>(0);
	const opacity = useTransform(play, [0, 0.15, 0.7, 1], [0, 1, 1, 0]);
	const x = useTransform(play, [0, 1], ["-12%", "110%"]);
	const insetGlow = useTransform(play, [0, 0.2, 1], [0, 1, 0]);

	// Refs
	const booted = useRef<boolean>(false);

	// Functions
	function replay(): (() => void) | undefined {
		if (!booted.current) {
			booted.current = true;
			return;
		}
		if (instant || preset === "none" || preset === "subtle") return;
		void collapsed;
		play.set(0);
		const controls = animate(play, 1, { duration: preset === "katana" ? 0.32 : 0.48, ease: [0.23, 1, 0.32, 1] });
		return (): void => {
			controls.stop();
		};
	}

	// Effects
	useEffect(replay, [collapsed, instant, preset, play]);

	if (preset === "ink") {
		return (
			<m.div
				aria-hidden
				className="pointer-events-none absolute inset-y-0 left-0 z-[7] w-[28%] bg-[linear-gradient(90deg,transparent,color-mix(in_oklab,var(--sidebar)_80%,transparent)_40%,transparent)]"
				style={{ opacity, x }}
			/>
		);
	}
	if (preset === "shoji") {
		return (
			<m.div
				aria-hidden
				className="pointer-events-none absolute inset-0 z-[7] bg-[linear-gradient(90deg,color-mix(in_oklab,var(--paper)_40%,transparent),transparent_70%)]"
				style={{ opacity }}
			/>
		);
	}
	if (preset === "katana") {
		return <m.div aria-hidden className={ENTER_SLASH} style={{ opacity, x }} />;
	}
	if (preset === "neon") {
		return <m.div aria-hidden className={cn(ENTER_NEON, "z-[7]")} style={{ opacity: insetGlow }} />;
	}
	return null;
}
