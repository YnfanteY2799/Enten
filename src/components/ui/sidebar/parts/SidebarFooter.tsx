import { FOCUS_RING, FOOTER, FOOTER_TOOLS, PALETTE_BTN, SEASON_LABEL, ICON_HOVER, tapProp } from "../utils/chrome.ts";
import { CommandIcon, GearSixIcon } from "@phosphor-icons/react";
import { useCollapseChrome } from "../utils/useCollapseMotion.ts";
import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import { shortcutLabel } from "../utils/shortcutLabel.ts";
import SidebarIconButton from "./SidebarIconButton.tsx";
import NotificationsBell from "./NotificationsBell.tsx";
import ProfileSwitcher from "./ProfileSwitcher.tsx";
import TransferReadout from "./TransferReadout.tsx";
import IncognitoPill from "./IncognitoPill.tsx";
import ThemeRollIcon from "./ThemeRollIcon.tsx";
import LockButton from "./LockButton.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { m, type MotionStyle } from "motion/react";

import type { Mode, SidebarData } from "../utils/types.ts";
import type { SceneTheme } from "../../animated/backgrounds/seasonal/utils/types.ts";
import type { ReactNode, Ref } from "react";

export type SidebarFooterProps = {
	collapsed: boolean;
	reduce: boolean;
	fineHover: boolean;
	backgroundOn: boolean;
	season: SceneTheme | null;
	data: SidebarData;
	mode: Mode;
	activeId: string;
	theme: "light" | "dark";
	onThemeChange?: (theme: "light" | "dark") => void;
	onNavigate: (id: string) => void;
	onOpenPalette?: () => void;
	readoutRef: Ref<HTMLButtonElement>;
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
		fineHover,
		backgroundOn,
		season,
		data,
		mode,
		activeId,
		theme,
		onThemeChange,
		onNavigate,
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

				<m.div className="w-full" {...transferEnter}>
					<TransferReadout
						mode={mode}
						collapsed={collapsed}
						buttonRef={readoutRef}
						transfers={data.transfers}
						onCloseFlyout={(): void => closeFlyout()}
						onClick={(): void => onNavigate("downloads")}
						onOpenFlyout={(): void => onHoverOpen("transfer-detail")}
					/>
				</m.div>

				<ProfileSwitcher collapsed={collapsed} onNavigate={onNavigate} />

				<m.div className={FOOTER} {...footerEnter}>
					<div className={FOOTER_TOOLS}>
						<SidebarIconButton label="Settings" active={activeId === "settings"} onClick={(): void => onNavigate("settings")}>
							<GearSixIcon weight={activeId === "settings" ? "fill" : "regular"} className="size-4.5" />
						</SidebarIconButton>
						{onThemeChange && (
							<SidebarIconButton
								label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
								onClick={(): void => onThemeChange(theme === "dark" ? "light" : "dark")}
							>
								<ThemeRollIcon theme={theme} />
							</SidebarIconButton>
						)}
						<NotificationsBell />
						<LockButton />
					</div>
					{onOpenPalette && (
						<Tooltip.Trigger
							label="Command palette"
							disabled={!collapsed}
							shortcut={shortcutLabel("K")}
							render={
								<m.button
									type="button"
									onClick={onOpenPalette}
									whileTap={tapProp(reduce)}
									aria-label="Command palette"
									className={cn(PALETTE_BTN, FOCUS_RING)}
									whileHover={fineHover ? ICON_HOVER : undefined}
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
