import { MENU_ITEM, MENU_POPUP } from "./RowMenuKit.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { CaretDownIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { limitLabel } from "../utils/limits.ts";
import { Menu } from "@base-ui/react/menu";

import type { GamingAction } from "@/stores/settingsStore.ts";
import type { ReactNode } from "react";

type GamingChoiceProps = {
	action: GamingAction;
	limitKbps: number;
	/** Gaming mode is on, so the choice is in force. */
	active: boolean;
	disabled: boolean;
	/** Always both keys, so the menu is one setting with one undo toast. */
	onChange: (next: { gamingAction: GamingAction; gamingLimitKbps: number }, shown: string) => void;
};

/** KiB/s. One second of a 1080p episode is about 1 MB, so these still let something through. */
const SPEEDS: ReadonlyArray<number> = [512, 1024, 2048, 5120];

const PAUSE = "pause";

/**
 * What Gaming mode does, beside its switch: slow everything to one of a few speeds, or pause.
 *
 * @example
 * ```tsx
 * <GamingChoice action="limit" limitKbps={1024} active disabled={false} onChange={patchBandwidth} />
 * ```
 */
export default function GamingChoice({ action, limitKbps, active, disabled, onChange }: GamingChoiceProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const value = action === "pause" ? PAUSE : String(limitKbps);
	const label = action === "pause" ? t("downloads.gaming.pause") : speed(limitKbps);

	// Functions
	function speed(kbps: number): string {
		return t("downloads.controls.mbps", { n: limitLabel(kbps) });
	}

	function choose(next: string): void {
		if (next === value) return;
		if (next === PAUSE) onChange({ gamingAction: "pause", gamingLimitKbps: limitKbps }, t("downloads.gaming.pause"));
		else onChange({ gamingAction: "limit", gamingLimitKbps: Number(next) }, speed(Number(next)));
	}

	return (
		<Menu.Root modal={false}>
			<Menu.Trigger
				disabled={disabled}
				aria-label={t("downloads.gaming.choice", { value: label })}
				className={cn(
					FOCUS_RING,
					"inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-medium tabular-nums transition-colors hover:bg-foreground/8 disabled:pointer-events-none disabled:opacity-50 data-popup-open:bg-foreground/10",
					active ? "text-foreground" : "text-muted-foreground",
				)}
			>
				{label}
				<CaretDownIcon aria-hidden weight="bold" className="size-3 opacity-60" />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={6} className="z-50 outline-none">
					<Menu.Popup className={cn(MENU_POPUP, "min-w-48")}>
						<Menu.RadioGroup value={value} onValueChange={choose}>
							<Menu.Group>
								<Menu.GroupLabel className="px-2.5 pt-0.5 pb-1 text-[11.5px] font-medium text-muted-foreground">{t("downloads.gaming.title")}</Menu.GroupLabel>
								{SPEEDS.map((kbps) => (
									<Menu.RadioItem key={kbps} value={String(kbps)} closeOnClick className={cn(MENU_ITEM, "justify-between tabular-nums")}>
										{t("downloads.gaming.slowTo", { speed: speed(kbps) })}
										<Menu.RadioItemIndicator className="size-1.5 rounded-full bg-foreground" />
									</Menu.RadioItem>
								))}
								<Menu.RadioItem value={PAUSE} closeOnClick className={cn(MENU_ITEM, "justify-between")}>
									{t("downloads.gaming.pauseAll")}
									<Menu.RadioItemIndicator className="size-1.5 rounded-full bg-foreground" />
								</Menu.RadioItem>
							</Menu.Group>
						</Menu.RadioGroup>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
