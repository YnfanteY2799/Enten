import { FOCUS_RING, FOOTER, FOOTER_TOOLS, PALETTE_BTN, SEASON_LABEL, ICON_HOVER, tapProp } from "../utils/chrome.ts";
import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import { useCollapseChrome } from "../utils/useCollapseMotion.ts";
import { CommandIcon, GearSixIcon } from "@phosphor-icons/react";
import SidebarIconButton from "./SidebarIconButton.tsx";
import NotificationsBell from "./NotificationsBell.tsx";
import ProfileSwitcher from "@/components/session/parts/ProfileSwitcher.tsx";
import TransferReadout from "./TransferReadout.tsx";
import { AnimatePresence, m, type MotionStyle } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import { pathForId, shortcutLabel } from "../utils/utils.ts";
import { hasActiveTransfers } from "@/stores/transfersStore.ts";
import { EASE_IN_OUT } from "../utils/motion.ts";
import IncognitoPill from "@/components/session/parts/IncognitoPill.tsx";
import ThemeRollIcon from "./ThemeRollIcon.tsx";
import LockButton from "./LockButton.tsx";

import type { SceneTheme } from "../../animated/backgrounds/seasonal/utils/types.ts";
import type { Mode, SidebarData } from "../utils/utils.ts";
import type { ThemeOrigin } from "../utils/themeTransition.ts";
import type { ReactNode, Ref } from "react";

type SidebarFooterProps = {
	collapsed: boolean;
	reduce: boolean;
	backgroundOn: boolean;
	season: SceneTheme | null;
	data: SidebarData;
	mode: Mode;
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

/**
 * Season label, incognito pill, transfer readout, profile switcher, and the
 * settings / theme / notifications / lock / command-palette row, in RC-12 order.
 *
 * @example
 * ```tsx
 * <SidebarFooter collapsed={collapsed} data={data} mode={mode} ... />
 * ```
 */
export default function SidebarFooter(props: SidebarFooterProps): ReactNode {
	// Props
	const {
		collapsed,
		reduce,
		backgroundOn,
		season,
		data,
		mode,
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
	const paletteKey = useCollapseChrome(12);

	// Constants
	// Only while something is downloading or queued; paused-only and empty queues hide the card.
	const showTransfers = hasActiveTransfers(data.transfers);

	return (
		<div className="relative z-1 mt-auto flex w-full flex-col gap-3">
			<div
				aria-hidden
				className="pointer-events-none absolute -inset-x-3 -top-4 -bottom-3 z-0 bg-[linear-gradient(to_bottom,transparent,color-mix(in_oklab,var(--sidebar)_70%,transparent)_20%,color-mix(in_oklab,var(--sidebar)_90%,transparent)_50%,color-mix(in_oklab,var(--sidebar)_96%,transparent))] group-data-collapsed/sidebar:bg-[color-mix(in_oklab,var(--sidebar)_94%,transparent)]"
			/>
			<div className="relative z-1 flex w-full flex-col gap-3">
				{backgroundOn && season && (
					<m.p className={cn(SEASON_LABEL, collapsed ? "font-heading" : "flex items-baseline gap-2 self-start px-1 text-[11px]")} {...seasonEnter}>
						{collapsed ? (
							<span title={`${season.label} · ${season.labelJa}`}>{season.labelJa}</span>
						) : (
							<>
								<span className="font-heading text-[13px] leading-none text-foreground/80">{season.labelJa}</span>
								<span className="tracking-wide">{season.label}</span>
							</>
						)}
					</m.p>
				)}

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
									mode={mode}
									collapsed={collapsed}
									linkRef={readoutRef}
									transfers={data.transfers}
									onCloseFlyout={(): void => closeFlyout()}
									to={pathForId("downloads")}
									onOpenFlyout={(): void => onHoverOpen("transfer-detail")}
								/>
							</m.div>
						</m.div>
					)}
				</AnimatePresence>

				<ProfileSwitcher collapsed={collapsed} />

				<m.div className={FOOTER} {...footerEnter}>
					<div className={FOOTER_TOOLS}>
						<SidebarIconButton label="Settings" active={activeId === "settings"} to={pathForId("settings")}>
							<GearSixIcon weight={activeId === "settings" ? "fill" : "regular"} className="size-4.5" />
						</SidebarIconButton>
						{onThemeChange && (
							<SidebarIconButton
								label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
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
							label="Command palette"
							shortcut={shortcutLabel("K")}
							render={
								<m.button
									type="button"
									onClick={onOpenPalette}
									whileTap={tapProp(reduce)}
									aria-label="Command palette"
									className={cn(PALETTE_BTN, FOCUS_RING, ICON_HOVER)}
								>
									<kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-border bg-card px-1 text-[10.5px]">
										<CommandIcon className="size-3" />
									</kbd>
									<m.span
										className="inline-flex h-5 shrink-0 items-center"
										style={{ maxWidth: paletteKey.maxWidth, opacity: paletteKey.opacity, overflow: "hidden" } as MotionStyle}
									>
										<kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-border bg-card px-1 text-[10.5px]">K</kbd>
									</m.span>
								</m.button>
							}
						/>
					)}
				</m.div>
			</div>
		</div>
	);
}
