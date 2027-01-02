import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { AnimatePresence, easeInOut, m, useAnimationFrame, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import AmbientBlob, { type AmbientBlobSpec } from "@/components/ui/Ambient/parts/AmbientBlob.tsx";
import { alongPath, DRIFT_EVERY } from "@/components/ui/Ambient/drift.ts";
import { CALM_STEPS, calmBeat } from "@/utils/functions/calmBeat.ts";
import { useAmbientStore, type AmbientLevel } from "@/stores/ambient.ts";
import { useEffect, useId, type ReactNode } from "react";

import type { MotionValue } from "motion/react";

const BLOBS: ReadonlyArray<AmbientBlobSpec> = [
	{ size: "58vmax", top: "-18%", left: "-12%", duration: 28, x: [0, 36, -18, 0], y: [0, 22, -28, 0] },
	{ size: "48vmax", top: "28%", left: "42%", duration: 32, x: [0, -30, 20, 0], y: [0, -24, 18, 0] },
	{ size: "42vmax", top: "52%", left: "-8%", duration: 26, x: [0, 24, -32, 0], y: [0, 30, -16, 0] },
];

/** The grain breathes: its opacity, there and back in `GRAIN_S` seconds. */
const GRAIN = [0.08, 0.13, 0.08];
const GRAIN_S = 8;

/** Counts the seconds of the drift, in steps. Mounted to run it, unmounted to stop it, so a still page holds no frame callback. */
function DriftClock({ beat }: { beat: MotionValue<number> }): null {
	// Hooks
	useAnimationFrame(() => beat.set((Math.floor(calmBeat() / DRIFT_EVERY) * DRIFT_EVERY) / CALM_STEPS));

	return null;
}

function blobColors(level: AmbientLevel): Array<string> {
	// Calm is quieter; hero pushes the mesh so mode ink is obvious. No series art yet — mesh is the wash.
	const a = level === "hero" ? ["42%", "34%", "28%"] : ["28%", "22%", "18%"];
	return [
		`color-mix(in oklab, var(--primary) ${a[0]}, transparent)`,
		`color-mix(in oklab, var(--manga) ${a[1]}, transparent)`,
		`color-mix(in oklab, var(--anime) ${a[2]}, transparent)`,
	];
}

function veilClass(level: AmbientLevel): string {
	return level === "hero"
		? "bg-[linear-gradient(180deg,color-mix(in_oklab,var(--background)_55%,transparent)_0%,color-mix(in_oklab,var(--background)_78%,transparent)_55%,var(--background)_100%)]"
		: "bg-[linear-gradient(180deg,color-mix(in_oklab,var(--background)_72%,transparent)_0%,color-mix(in_oklab,var(--background)_88%,transparent)_50%,var(--background)_100%)]";
}

function washOpacity(level: AmbientLevel): number {
	// SPEC §16.3 calm .40/.32 · hero .62/.50 — mid of light/dark until we read the base.
	return level === "hero" ? 0.56 : 0.36;
}

/**
 * Fixed atmospheric layer behind page content: palette mesh, veil, grain.
 * Series key-art wash plugs in later when `focus` has banner art; until then
 * the mesh carries calm/hero. Reduced motion freezes drift and parallax.
 *
 * @example
 * ```tsx
 * <div className="relative">
 *   <Ambient />
 *   <main className="relative z-10">{children}</main>
 * </div>
 * ```
 */
export default function Ambient(): ReactNode {
	// Refs / ids
	const grainId = useId();

	// Hooks
	const level = useAmbientStore((s) => s.level);
	const focus = useAmbientStore((s) => s.focus);
	const reduce = Boolean(useReducedMotion());
	const parallaxX = useMotionValue(0);
	const parallaxY = useMotionValue(0);

	const springX = useSpring(parallaxX, { stiffness: 90, damping: 22, mass: 0.4 });
	const springY = useSpring(parallaxY, { stiffness: 90, damping: 22, mass: 0.4 });
	const meshTransform = useMotionTemplate`translate3d(${springX}px, ${springY}px, 0)`;
	const beat = useMotionValue(0);
	const grain = useTransform(beat, (seconds) => alongPath(GRAIN, GRAIN_S, seconds, easeInOut));

	// Constants
	const colors = blobColors(level);
	const sceneKey = `${level}:${focus ?? "none"}`;

	// Effects
	useEffect(() => {
		if (reduce) {
			parallaxX.set(0);
			parallaxY.set(0);
			return;
		}
		function onMove(event: PointerEvent): void {
			const nx = event.clientX / window.innerWidth - 0.5;
			const ny = event.clientY / window.innerHeight - 0.5;
			parallaxX.set(nx * 14);
			parallaxY.set(ny * 14);
		}
		window.addEventListener("pointermove", onMove, { passive: true });
		return (): void => window.removeEventListener("pointermove", onMove);
	}, [reduce, parallaxX, parallaxY]);

	return (
		<div data-ambient="" aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
			<AnimatePresence mode="sync">
				<m.div
					key={sceneKey}
					className="absolute inset-0"
					initial={reduce ? false : { opacity: 0 }}
					animate={{ opacity: 1 }}
					exit={reduce ? undefined : { opacity: 0 }}
					transition={reduce ? { duration: 0 } : { duration: 1.1, ease: MOTION_EASE_OUT }}
				>
					{/* Soft wash (palette stand-in for key art until a series is focused) */}
					<div
						className="absolute inset-[-12%] scale-125 blur-[80px] saturate-[1.45]"
						style={{
							opacity: washOpacity(level),
							background: `radial-gradient(ellipse 70% 55% at 30% 20%, color-mix(in oklab, var(--primary) 55%, transparent), transparent 70%), radial-gradient(ellipse 60% 50% at 78% 70%, color-mix(in oklab, var(--manga) 40%, transparent), transparent 65%)`,
						}}
					/>

					{/* Palette mesh — three drifting blobs; --primary tracks the mode */}
					<m.div className="absolute inset-0" style={{ transform: meshTransform }}>
						{BLOBS.map((blob, index) => (
							<AmbientBlob key={blob.duration} blob={blob} color={colors[index]} beat={beat} />
						))}
					</m.div>

					{/* Veil — keeps body text off the raw wash (AA) */}
					<div className={`absolute inset-0 ${veilClass(level)}`} />

					{/* Grain — opacity breathes via Motion (no CSS/SMIL loops) */}
					<m.svg className="absolute inset-0 h-full w-full mix-blend-overlay" style={{ opacity: reduce ? 0.1 : grain }}>
						<filter id={grainId}>
							<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="4" stitchTiles="stitch" />
							<feColorMatrix type="saturate" values="0" />
						</filter>
						<rect width="100%" height="100%" filter={`url(#${grainId})`} />
					</m.svg>
				</m.div>
			</AnimatePresence>
			{!reduce && <DriftClock beat={beat} />}
		</div>
	);
}
