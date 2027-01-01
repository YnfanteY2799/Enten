import { FOOTER, FOOTER_TOOLS, PALETTE_BTN, SEASON_LABEL, ICON_HOVER, tapProp } from "../utils/chrome.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import { useCompact, useCompactFade } from "../utils/useCollapseMotion.ts";
import { CommandIcon, GearSixIcon } from "@phosphor-icons/react";
import SidebarIconButton from "./SidebarIconButton.tsx";
import NotificationsBell from "./NotificationsBell.tsx";
import TransferReadout from "./TransferReadout.tsx";
import { AnimatePresence, m } from "motion/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn, pathForId } from "@/utils/functions/helpers.ts";
import { shortcutLabel } from "../utils/utils.ts";
import { hasActiveTransfers } from "@/stores/transfersStore.ts";
import { EASE_IN_OUT } from "../utils/motion.ts";
import { seasonName } from "../utils/seasonName.ts";
import IncognitoPill from "@/components/session/parts/IncognitoPill.tsx";
import ThemeRollIcon from "./ThemeRollIcon.tsx";
import LockButton from "./LockButton.tsx";

import type { SceneTheme } from "../../animated/backgrounds/seasonal/utils/types.ts";
import type { SidebarData } from "@/types/nav.ts";
import type { ThemeOrigin } from "@/utils/functions/themeTransition.ts";
import type { ReactNode, Ref } from "react";

type SidebarFooterProps = {
	reduce: boolean;
	backgroundOn: boolean;
	season: SceneTheme | null;
	data: SidebarData;
	activeId: string;
	theme: "light" | "dark";
	onThemeChange?: (theme: "light" | "dark", origin?: ThemeOrigin) => void;
	onOpenPalette?: () => void;
	readoutRef: Ref<HTMLAnchorElement>;
	onHoverOpen: (id: string) => void;
	closeFlyout: () => void;
	seasonEnter: Record<string, unknown>;
	transferEnter: Record<string, unknown>;
	footerEnter: Record<string, unknown>;
};

type SeasonNameProps = { season: SceneTheme; collapsed: boolean; enter: Record<string, unknown> };

/** The season of the scene behind the sidebar. On the rail only in Japanese. */
function SeasonName({ season, collapsed, enter }: SeasonNameProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<m.p className={cn(SEASON_LABEL, collapsed ? "font-heading" : "flex items-baseline gap-2 self-start px-2 text-[11px]")} {...enter}>
			{collapsed ? (
				// Long names shrink to stay on one line of the rail
				<span
					className={cn("flex justify-center whitespace-nowrap", season.labelJa.length > 3 && "text-[10px]")}
					title={`${seasonName(season, t)} · ${season.labelJa}`}
				>
					{season.labelJa}
				</span>
			) : (
				<>
					<span className="font-heading text-[13px] leading-none text-foreground/80">{season.labelJa}</span>
					<span className="tracking-wide">{seasonName(season, t)}</span>
				</>
			)}
		</m.p>
	);
}

/**
 * Season label, incognito pill, transfer readout, and the settings / theme /
 * notifications / lock / command-palette row (no profiles — D-55).
 *
 * Trap: `collapsed` here is `useCompact()`, not the toggle state: the row-to-column swap happens part-way
 * through a toggle, at the bottom of `useCompactFade`.
 *
 * @example
 * ```tsx
 * <SidebarFooter data={data} ... />
 * ```
 */
export default function SidebarFooter(props: SidebarFooterProps): ReactNode {
	// Props
	const {
		reduce,
		backgroundOn,
		season,
		data,
		activeId,
		theme,
		onThemeChange,
		onOpenPalette,
		readoutRef,
		onHoverOpen,
		closeFlyout,
		seasonEnter,
		transferEnter,
		footerEnter,
	} = props;

	// Hooks
	const collapsed = useCompact();
	const fade = useCompactFade();
	const t = useT();

	// Constants
	// Only while something is downloading or queued; paused-only and empty queues hide the card.
	const showTransfers = hasActiveTransfers(data.transfers);

	return (
		<div className="relative z-1 mt-auto flex w-full flex-col gap-3">
			<div
				aria-hidden
				className="pointer-events-none absolute -inset-x-3 -top-4 -bottom-3 z-0 bg-[linear-gradient(to_bottom,transparent,color-mix(in_oklab,var(--sidebar)_70%,transparent)_20%,color-mix(in_oklab,var(--sidebar)_90%,transparent)_50%,color-mix(in_oklab,var(--sidebar)_96%,transparent))] group-data-collapsed/sidebar:-top-6 group-data-collapsed/sidebar:bg-[linear-gradient(to_bottom,transparent,color-mix(in_oklab,var(--sidebar)_94%,transparent)_3.5rem)]"
			/>
			<m.div className="relative z-1 flex w-full flex-col gap-3" style={{ opacity: fade }}>
				{backgroundOn && season && <SeasonName season={season} collapsed={collapsed} enter={seasonEnter} />}

				<IncognitoPill collapsed={collapsed} />

				<AnimatePresence initial={false}>
					{showTransfers && (
						<m.div
							key="transfers"
							className="w-full overflow-hidden"
							initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0, marginTop: -12 }}
							animate={reduce ? { opacity: 1 } : { height: "auto", opacity: 1, marginTop: 0 }}
							exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0, marginTop: -12 }}
							transition={reduce ? { duration: 0.12 } : { duration: 0.26, ease: EASE_IN_OUT }}
						>
							<m.div className="w-full" {...transferEnter}>
								<TransferReadout
									linkRef={readoutRef}
									collapsed={collapsed}
									to={pathForId("downloads")}
									onCloseFlyout={(): void => closeFlyout()}
									onOpenFlyout={(): void => onHoverOpen("transfer-detail")}
								/>
							</m.div>
						</m.div>
					)}
				</AnimatePresence>

				<m.div className={FOOTER} {...footerEnter}>
					<div className={FOOTER_TOOLS}>
						<SidebarIconButton label={t("settings.title")} active={activeId === "settings"} to={pathForId("settings")}>
							<GearSixIcon weight={activeId === "settings" ? "fill" : "regular"} className="size-4.5" />
						</SidebarIconButton>
						{onThemeChange && (
							<SidebarIconButton
								label={t(theme === "dark" ? "sidebar.theme.light" : "sidebar.theme.dark")}
								onClick={(event): void => {
									const box = event.currentTarget.getBoundingClientRect();
									onThemeChange(theme === "dark" ? "light" : "dark", { x: box.left + box.width / 2, y: box.top + box.height / 2 });
								}}
							>
								<ThemeRollIcon theme={theme} />
							</SidebarIconButton>
						)}
						<NotificationsBell />
						<LockButton />
					</div>
					{onOpenPalette && (
						<Tooltip.Trigger
							disabled={!collapsed}
							label={t("command.title")}
							shortcut={shortcutLabel("K")}
							render={
								<m.button
									type="button"
									onClick={onOpenPalette}
									whileTap={tapProp(reduce)}
									aria-label={t("command.title")}
									className={cn(PALETTE_BTN, FOCUS_RING, ICON_HOVER)}
								>
									{collapsed ? (
										<CommandIcon className="size-4.5" />
									) : (
										<kbd className="inline-flex h-5.5 items-center justify-center rounded-md border border-border bg-card px-1.5 font-sans text-[10.5px] font-medium">
											{shortcutLabel("K")}
										</kbd>
									)}
								</m.button>
							}
						/>
					)}
				</m.div>
			</m.div>
		</div>
	);
}
