import { MODE_BLOB, MODE_BTN, MODE_GOO, MODE_TRACK, tapProp } from "../utils/chrome.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useCallback, useId, useSyncExternalStore, type ReactNode } from "react";
import { BookOpenTextIcon, TelevisionSimpleIcon } from "@phosphor-icons/react";
import { useOptionalCollapseMotion } from "../utils/useCollapseMotion.ts";
import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import { COLLAPSED_WIDTH, EXPANDED_WIDTH } from "../utils/collapse.ts";
import { DURATION, EASE_IN_OUT } from "../utils/motion.ts";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import GooFilter from "./GooFilter.tsx";

import type { Mode } from "@/types/common.ts";

type ModeSwitchProps = {
	mode: Mode;
	/** Slim 動 / 画 control for the collapsed rail. */
	compact?: boolean;
	className?: string;
	onModeChange: (mode: Mode) => void;
};

const SLOTS: ReadonlyArray<Mode> = ["anime", "manga"];

/** Same cut-off as "progress < 0.45", read from the width itself. */
const COMPACT_BELOW_WIDTH = COLLAPSED_WIDTH + (EXPANDED_WIDTH - COLLAPSED_WIDTH) * 0.45;

/**
 * Anime / manga mode switch. The ink blob morphs with a goo trail;
 * reduced motion jumps instantly.
 *
 * Trap: the goo filter is applied only to the blob layer, never the labels.
 * It listens to the width, not `progress`: `progress` is a `useTransform` that
 * `MainAppProvider` re-computes while rendering, and a subscriber on it gets
 * notified mid-render ("Cannot update a component while rendering a different one").
 *
 * @example
 * ```tsx
 * <ModeSwitch mode={mode} onModeChange={setMode} compact={collapsed} />
 * ```
 */
export default function ModeSwitch({ mode, onModeChange, compact = false, className }: ModeSwitchProps): ReactNode {
	// Hooks
	const uid = useId();
	const reduce = Boolean(useReducedMotion());
	const collapse = useOptionalCollapseMotion();

	// Memoized Functions
	const subscribeCompact = useCallback((notify: () => void): (() => void) => (collapse ? collapse.width.on("change", notify) : (): void => {}), [collapse]);

	const readCompact = useCallback((): boolean => (collapse ? collapse.width.get() < COMPACT_BELOW_WIDTH : compact), [collapse, compact]);

	// Dependant Hooks
	const compactNow = useSyncExternalStore(subscribeCompact, readCompact);

	// Constants
	const filterId = `enten-goo-mode-${uid.replace(/:/g, "")}`;
	const manga = mode === "manga";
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
						<Tooltip.Trigger
							key={slot}
							disabled={!compactNow}
							label={on ? `${label} mode` : `Switch to ${label.toLowerCase()} mode`}
							render={
								<m.button
									role="radio"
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
							}
						/>
					);
				})}
			</div>
		</div>
	);
}
