import { MENU_ITEM, MENU_POPUP, MenuItem, MenuRule } from "./RowMenuKit.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { CaretDownIcon, ProhibitIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { GAMING_SPEEDS, gameName, limitLabel } from "../utils/limits.ts";
import { Menu } from "@base-ui/react/menu";

import type { GamingAction } from "@/stores/settingsStore.ts";
import type { ReactNode } from "react";

type GamingChoiceProps = {
	action: GamingAction;
	limitKbps: number;
	/** Gaming mode is on, so the choice is in force. */
	active: boolean;
	/** The file of the game that turned it on by itself. */
	game: string | null;
	/** `game` is no game after all. */
	onNotGame: (game: string) => void;
	disabled: boolean;
	/** Always both keys, so the menu is one setting with one undo toast. */
	onChange: (next: { gamingAction: GamingAction; gamingLimitKbps: number }, shown: string) => void;
};

const PAUSE = "pause";

/**
 * What Gaming mode does, beside its switch: slow everything to one of a few speeds, or pause. While a game turned it on by itself, the menu
 * also names it, so one that is no game can be taken out.
 *
 * @example
 * ```tsx
 * <GamingChoice action="limit" limitKbps={1024} active game={null} disabled={false} onNotGame={takeOut} onChange={patchBandwidth} />
 * ```
 */
export default function GamingChoice({ action, limitKbps, active, game, disabled, onNotGame, onChange }: GamingChoiceProps): ReactNode {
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
								{GAMING_SPEEDS.map((kbps) => (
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
						{game !== null && (
							<>
								<MenuRule />
								<MenuItem icon={ProhibitIcon} onClick={(): void => onNotGame(game)}>
									{t("downloads.gaming.notGame", { game: gameName(game) })}
								</MenuItem>
							</>
						)}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
