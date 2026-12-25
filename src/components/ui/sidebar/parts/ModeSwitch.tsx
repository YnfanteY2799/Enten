import { MODE_BLOB, MODE_BTN, MODE_GOO, MODE_TRACK, tapProp } from "../utils/chrome.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useId, useState, type ReactNode } from "react";
import { BookOpenTextIcon, TelevisionSimpleIcon } from "@phosphor-icons/react";
import { useCompact, useCompactFade } from "../utils/useCollapseMotion.ts";
import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import { DURATION, EASE_OUT_STRONG } from "../utils/motion.ts";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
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

/**
 * Anime / manga mode switch. The ink blob morphs with a goo trail;
 * reduced motion jumps instantly.
 *
 * The blob answers the click at once; `mode` itself follows later, once the ink tide covers the page.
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
	const uid = useId();
	const reduce = Boolean(useReducedMotion());
	const compactNow = useCompact(compact);
	const fade = useCompactFade();
	const t = useT();

	// State
	/** What was clicked, and the mode it was clicked in; void as soon as the real mode changes. */
	const [picked, setPicked] = useState<{ to: Mode; during: Mode } | null>(null);

	// Constants
	const shown = picked !== null && picked.during === mode ? picked.to : mode;
	const filterId = `enten-goo-mode-${uid.replace(/:/g, "")}`;
	const manga = shown === "manga";
	const blob = compactNow ? { x: 0, y: manga ? "100%" : "0%" } : { x: manga ? "100%" : "0%", y: 0 };
	const tween = reduce ? { duration: 0 } : { duration: DURATION.goo, ease: EASE_OUT_STRONG };
	const lagTween = reduce ? { duration: 0 } : { duration: DURATION.gooLag, ease: EASE_OUT_STRONG };

	return (
		<m.div
			role="radiogroup"
			aria-label={t("sidebar.mode")}
			data-mode={mode}
			style={{ opacity: fade }}
			data-compact={compactNow ? "" : undefined}
			className={cn("group/mode relative w-full", compactNow && "ml-1.5 w-10 shrink-0", className)}
		>
			{!reduce && <GooFilter id={filterId} blur={compactNow ? 5 : 6} />}
			<div className={MODE_TRACK}>
				<div className={MODE_GOO} aria-hidden style={reduce ? undefined : { filter: `url(#${filterId})` }}>
					{!reduce && <m.span className={cn(MODE_BLOB, "opacity-95")} initial={false} animate={blob} transition={lagTween} />}
					<m.span className={MODE_BLOB} initial={false} animate={blob} transition={tween} />
				</div>
				{SLOTS.map((slot: Mode) => {
					const on = shown === slot;
					const label = slot === "anime" ? "Anime" : "Manga";
					return (
						<Tooltip.Trigger
							key={slot}
							disabled={!compactNow}
							label={t(on ? "sidebar.mode.on" : "sidebar.mode.switch", { mode: slot })}
							render={
								<m.button
									role="radio"
									type="button"
									aria-checked={on}
									aria-label={label}
									whileTap={tapProp(reduce)}
									onClick={(): void => {
										setPicked({ to: slot, during: mode });
										onModeChange(slot);
									}}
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
		</m.div>
	);
}
