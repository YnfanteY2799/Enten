import { FOCUS_RING, MODE_BLOB, MODE_BTN, MODE_GOO, MODE_TRACK, tapProp } from "../utils/chrome.ts";
import { BookOpenTextIcon, TelevisionSimpleIcon } from "@phosphor-icons/react";
import { useOptionalCollapseMotion } from "../utils/useCollapseMotion.ts";
import { DURATION, EASE_IN_OUT } from "../utils/motion.ts";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import { useEffect, useId, useState, type ReactNode } from "react";
import GooFilter from "./GooFilter.tsx";

import type { Mode } from "../utils/types.ts";

type ModeSwitchProps = {
	mode: Mode;
	/** Slim 動 / 画 control for the collapsed rail. */
	compact?: boolean;
	className?: string;
	onModeChange: (mode: Mode) => void;
};

const SLOTS: ReadonlyArray<Mode> = ["anime", "manga"];

/**
 * Anime / manga mode switch. The ink blob morphs with a goo trail;
 * reduced motion jumps instantly.
 *
 * Trap: the goo filter is applied only to the blob layer, never the labels.
 *
 * @example
 * ```tsx
 * <ModeSwitch mode={mode} onModeChange={setMode} compact={collapsed} />
 * ```
 */
export default function ModeSwitch({ mode, onModeChange, compact = false, className }: ModeSwitchProps): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());
	const uid = useId();
	const collapse = useOptionalCollapseMotion();
	const [compactVisual, setCompactVisual] = useState<boolean>(compact);

	// Functions
	function bindCompact(): (() => void) | undefined {
		const progress = collapse?.progress;
		if (!progress) {
			setCompactVisual(compact);
			return;
		}
		function onChange(value: number): void {
			const next = value < 0.45;
			setCompactVisual((prev: boolean): boolean => (prev === next ? prev : next));
		}
		onChange(progress.get());
		return progress.on("change", onChange);
	}

	// Effects
	useEffect(bindCompact, [collapse, compact]);

	// Constants
	const filterId = `enten-goo-mode-${uid.replace(/:/g, "")}`;
	const manga = mode === "manga";
	const compactNow = collapse ? compactVisual : compact;
	const blob = compactNow ? { x: 0, y: manga ? "100%" : "0%" } : { x: manga ? "100%" : "0%", y: 0 };
	const tween = reduce ? { duration: 0 } : { duration: DURATION.goo, ease: EASE_IN_OUT };
	const lagTween = reduce ? { duration: 0 } : { duration: DURATION.gooLag, ease: EASE_IN_OUT };

	return (
		<div
			role="radiogroup"
			aria-label="Mode"
			data-mode={mode}
			data-compact={compactNow ? "" : undefined}
			className={cn("group/mode relative w-full", compactNow && "w-10 shrink-0", className)}
		>
			{!reduce && <GooFilter id={filterId} blur={compactNow ? 5 : 6} />}
			<div className={MODE_TRACK}>
				<div className={MODE_GOO} aria-hidden style={reduce ? undefined : { filter: `url(#${filterId})` }}>
					{!reduce && <m.span className={cn(MODE_BLOB, "opacity-95")} initial={false} animate={blob} transition={lagTween} />}
					<m.span className={MODE_BLOB} initial={false} animate={blob} transition={tween} />
				</div>
				{SLOTS.map((slot: Mode) => {
					const on = mode === slot;
					const label = slot === "anime" ? "Anime" : "Manga";
					return (
						<m.button
							key={slot}
							role="radio"
							title={label}
							type="button"
							aria-checked={on}
							aria-label={label}
							whileTap={tapProp(reduce)}
							onClick={(): void => onModeChange(slot)}
							className={cn(MODE_BTN, FOCUS_RING, on && "text-primary-foreground")}
						>
							{compactNow ? (
								<span className="block leading-none">{slot === "anime" ? "動" : "画"}</span>
							) : (
								<span className="flex items-center justify-center gap-1.5">
									{slot === "anime" ? (
										<TelevisionSimpleIcon weight={on ? "fill" : "regular"} className="size-4" />
									) : (
										<BookOpenTextIcon weight={on ? "fill" : "regular"} className="size-4" />
									)}
									{label}
								</span>
							)}
						</m.button>
					);
				})}
			</div>
		</div>
	);
}
