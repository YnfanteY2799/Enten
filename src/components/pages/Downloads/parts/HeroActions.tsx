import { GearSixIcon, PauseIcon, PlayIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import usePauseAll from "../utils/usePauseAll.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type HeroActionsProps = {
	/** The compact bar: the speed controls wait in the sheet, so its button says so. */
	compact?: boolean;
	className?: string;
	onOpenSettings: () => void;
};

const ACTION_PILL =
	"inline-flex h-8 shrink-0 items-center gap-2 rounded-full bg-foreground/8 px-4 text-[13px] font-medium transition-colors hover:bg-foreground/15 disabled:pointer-events-none disabled:opacity-50";

/**
 * *Pause all* / *Resume all* and the button that opens Download settings. The hero's band and the compact bar both end with them.
 *
 * @example
 * ```tsx
 * <HeroActions compact onOpenSettings={() => setSettingsOpen(true)} />
 * ```
 */
export default function HeroActions({ compact = false, className, onOpenSettings }: HeroActionsProps): ReactNode {
	// Hooks
	const t = useT();
	const { paused, busy, toggle } = usePauseAll();

	return (
		<div className={cn("flex flex-wrap items-center gap-2", className)}>
			<button
				type="button"
				disabled={busy}
				className={ACTION_PILL}
				onClick={(): void => {
					void toggle();
				}}
			>
				{paused ? <PlayIcon weight="fill" className="size-3.5" /> : <PauseIcon weight="fill" className="size-3.5" />}
				{paused ? t("downloads.controls.resumeAll") : t("downloads.controls.pauseAll")}
			</button>
			<button type="button" className={ACTION_PILL} onClick={onOpenSettings}>
				<GearSixIcon className="size-3.5" />
				{t(compact ? "downloads.controls.speedSettings" : "downloads.controls.settings")}
			</button>
		</div>
	);
}
