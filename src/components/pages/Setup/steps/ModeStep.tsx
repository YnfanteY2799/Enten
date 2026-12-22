import { MOTION_DURATION, MOTION_EASE_DRAWER } from "@/components/ui/animated/shared/motion-presets.ts";
import SetupStepHeader from "@/components/pages/Setup/parts/SetupStepHeader.tsx";
import BlurCopy from "@/components/ui/animated/shared/BlurCopy.tsx";
import { readMode, writeMode } from "@/utils/uiPrefs.ts";
import { BookOpenTextIcon, CheckIcon, TelevisionSimpleIcon } from "@phosphor-icons/react";
import { useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { Mode } from "@/types/common.ts";
import type { Transition } from "motion/react";

type ModeOption = {
	value: Mode;
	mark: string;
	titleKey: string;
	bodyKey: string;
	icon: typeof TelevisionSimpleIcon;
	/** Mode ink token — stays its own colour even when the other mode is selected. */
	ink: "anime" | "manga";
};

type RingBox = { x: number; y: number; width: number; height: number };

const OPTIONS: ReadonlyArray<ModeOption> = [
	{
		value: "anime",
		mark: "動",
		titleKey: "setup.mode.anime",
		bodyKey: "setup.mode.animeBody",
		icon: TelevisionSimpleIcon,
		ink: "anime",
	},
	{
		value: "manga",
		mark: "画",
		titleKey: "setup.mode.manga",
		bodyKey: "setup.mode.mangaBody",
		icon: BookOpenTextIcon,
		ink: "manga",
	},
];

/** Horizontal glide — tween, not layout morph (layoutId stretched through the gap). */
const RING_TRANSITION = { type: "tween", duration: MOTION_DURATION.enterSoft, ease: MOTION_EASE_DRAWER } as const satisfies Transition;

function readRingBox(host: HTMLElement, value: Mode): RingBox | null {
	const item = host.querySelector<HTMLElement>(`:scope > [data-mode-value="${value}"]`);
	if (!item) return null;
	return { x: item.offsetLeft, y: item.offsetTop, width: item.offsetWidth, height: item.offsetHeight };
}

function sameBox(a: RingBox, b: RingBox): boolean {
	return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function sameBoxes(prev: Partial<Record<Mode, RingBox>>, next: Partial<Record<Mode, RingBox>>): boolean {
	for (const option of OPTIONS) {
		const a = prev[option.value];
		const b = next[option.value];
		if (a === undefined || b === undefined) {
			if (a !== b) return false;
			continue;
		}
		if (!sameBox(a, b)) return false;
	}
	return true;
}

/**
 * Setup step 1 — default mode. Two inked cards (動 / 画); writes the same `mode`
 * pref as Settings → General → Open Enten in (and the sidebar switch).
 *
 * Trap: the active ring is one measured overlay that slides (Segmented-style).
 * A shared `layoutId` morphs through the column gap and reads as a weird stretch.
 *
 * @example
 * ```tsx
 * <ModeStep />
 * ```
 */
export default function ModeStep(): ReactNode {
	// Refs
	const hostRef = useRef<HTMLFieldSetElement | null>(null);

	// State
	const [mode, setMode] = useState<Mode>(readMode);
	const [boxes, setBoxes] = useState<Partial<Record<Mode, RingBox>>>({});
	const [ringReady, setRingReady] = useState<boolean>(false);

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const t = useT();
	const measureBoxes = useEffectEvent((): void => {
		const host = hostRef.current;
		if (!host) return;
		const next: Partial<Record<Mode, RingBox>> = {};
		for (const option of OPTIONS) {
			const measured = readRingBox(host, option.value);
			if (measured) next[option.value] = measured;
		}
		if (Object.keys(next).length === 0) return;
		setBoxes((prev) => (sameBoxes(prev, next) ? prev : next));
		setRingReady(true);
	});

	// Constants
	const inkVar = mode === "manga" ? "var(--manga)" : "var(--anime)";
	const box = boxes[mode] ?? null;

	// Functions
	function pick(next: Mode): void {
		setMode(next);
		writeMode(next);
	}

	// Effects
	useLayoutEffect(() => {
		measureBoxes();

		const host = hostRef.current;
		if (!host) return;

		const resize = new ResizeObserver(() => {
			measureBoxes();
		});
		resize.observe(host);
		for (const item of host.querySelectorAll("[data-mode-value]")) resize.observe(item);
		return () => resize.disconnect();
	}, []);

	return (
		<div className="flex flex-col gap-5">
			<SetupStepHeader title={t("setup.mode.title")} body={t("setup.mode.body")} />

			<fieldset ref={hostRef} className="relative m-0 grid grid-cols-2 gap-3 border-0 p-0">
				<legend className="sr-only">{t("setup.mode.title")}</legend>

				{box !== null &&
					(reduce || !ringReady ? (
						<span
							aria-hidden
							className="pointer-events-none absolute top-0 left-0 z-10 rounded-2xl border-2"
							style={{
								transform: `translate(${String(box.x)}px, ${String(box.y)}px)`,
								width: box.width,
								height: box.height,
								borderColor: inkVar,
								boxShadow: `0 0 0 1px color-mix(in oklab, ${inkVar} 40%, transparent)`,
							}}
						/>
					) : (
						<m.span
							aria-hidden
							layout
							initial={false}
							animate={{ x: box.x, y: box.y }}
							transition={RING_TRANSITION}
							className="pointer-events-none absolute top-0 left-0 z-10 rounded-2xl border-2"
							style={{
								width: box.width,
								height: box.height,
								borderColor: inkVar,
								boxShadow: `0 0 0 1px color-mix(in oklab, ${inkVar} 40%, transparent)`,
							}}
						/>
					))}

				{OPTIONS.map((option) => {
					const Icon = option.icon;
					const selected = mode === option.value;
					const ink = option.ink === "anime" ? "var(--anime)" : "var(--manga)";
					const inkFg = option.ink === "anime" ? "var(--anime-foreground)" : "var(--manga-foreground)";

					return (
						<label
							key={option.value}
							data-mode-value={option.value}
							className={cn(
								"relative flex min-h-46 cursor-pointer flex-col items-start overflow-hidden rounded-2xl border p-4 text-left",
								"transition-colors duration-200 ease-out",
								"has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-card has-focus-visible:outline-none",
								selected ? "z-1 border-transparent bg-primary/6" : "border-border/70 bg-foreground/2.5 hover:border-border hover:bg-foreground/4",
							)}
						>
							<input type="radio" name="setup-mode" value={option.value} checked={selected} onChange={(): void => pick(option.value)} className="sr-only" />

							<span
								aria-hidden
								className="pointer-events-none absolute -right-1 -bottom-3 font-heading text-[5.5rem] leading-none font-bold text-foreground/6 select-none"
							>
								{option.mark}
							</span>

							<AnimatePresence initial={false}>
								{selected && (
									<m.span
										key="check"
										initial={reduce ? false : { opacity: 0, scale: 0.25 }}
										animate={{ opacity: 1, scale: 1 }}
										exit={reduce ? undefined : { opacity: 0, scale: 0.25 }}
										transition={{ type: "spring", duration: 0.28, bounce: 0 }}
										className="absolute top-3 right-3 z-10 flex size-5 items-center justify-center rounded-full text-primary-foreground"
										style={{ backgroundColor: ink }}
									>
										<CheckIcon size={12} weight="bold" aria-hidden />
										<BlurCopy duration={0.28} className="flex items-center justify-center rounded-full" style={{ backgroundColor: ink }}>
											<CheckIcon size={12} weight="bold" aria-hidden />
										</BlurCopy>
									</m.span>
								)}
							</AnimatePresence>

							<span className="relative flex size-9 items-center justify-center rounded-full" style={{ backgroundColor: ink, color: inkFg }}>
								<Icon size={18} weight="fill" aria-hidden />
							</span>

							<span className="relative mt-auto pt-6">
								<span className="block font-heading text-[22px] leading-none font-bold tracking-[-0.02em]">{t(option.titleKey)}</span>
								<span className="mt-2 block text-[12.5px] leading-snug text-pretty text-muted-foreground">{t(option.bodyKey)}</span>
							</span>
						</label>
					);
				})}
			</fieldset>

			<p className="text-[12.5px] leading-relaxed text-pretty text-muted-foreground">{t("setup.mode.hint")}</p>
		</div>
	);
}
