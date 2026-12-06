import { BellSimpleIcon, BookOpenTextIcon, EyeSlashIcon, GearSixIcon, LockKeyIcon, MoonIcon, SunIcon, TelevisionSimpleIcon } from "@phosphor-icons/react";
import { CommandPalette } from "@/components/ui/animated/overlay/palette/index.tsx";
import { defaultNav } from "@/components/ui/sidebar/utils/defaultNav.tsx";
import { useSidebarSession } from "@/components/ui/sidebar/utils/sidebarPlaceholders.ts";
import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import { OPEN_PALETTE_EVENT } from "../utils/layoutMode.ts";
import { useEffect, useMemo, useState } from "react";
import { useLayout } from "../utils/useLayout.ts";

import type { CommandItem } from "@/components/ui/animated/overlay/palette/utils/utils.ts";
import type { ReactNode } from "react";

type ShellCommandPaletteProps = {
	onNavigate: (id: string) => void;
};

/**
 * The shell's command palette: go to a page, switch anime / manga mode, switch light / dark.
 *
 * Opens from the sidebar button (the `enten:palette` window event) and from ⌘/Ctrl+K,
 * which the palette primitive registers itself. Navigation goes through the same
 * `onNavigate` the sidebar uses, so a command lands exactly where its sidebar item does.
 *
 * @example
 * <ShellCommandPalette onNavigate={onNavigate} />
 */
export default function ShellCommandPalette({ onNavigate }: ShellCommandPaletteProps): ReactNode {
	// State
	const [open, setOpen] = useState<boolean>(false);

	// Hooks
	const { mode, setMode } = useLayout();
	const { theme, setTheme } = useTheme();
	const incognito = useSidebarSession((state) => state.incognito);

	// Memoized Constants
	const items = useMemo<Array<CommandItem>>(() => {
		const nextMode = mode === "anime" ? "manga" : "anime";
		const darkNow = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
		const nextTheme = darkNow ? "light" : "dark";
		const pages: Array<CommandItem> = defaultNav().map(({ id, label, shortcut, icon, hint }) => ({
			id,
			label,
			group: "Go to",
			hint: shortcut,
			keywords: hint ? [hint] : [],
			// ponytail: every nav icon is a Phosphor icon; `SidebarItemDef.icon` is only typed wider than `CommandItem.icon`.
			icon: icon as CommandItem["icon"],
			onSelect: (): void => onNavigate(id),
		}));
		const settings: CommandItem = { id: "settings", label: "Settings", icon: GearSixIcon, group: "Go to", onSelect: (): void => onNavigate("settings") };
		const appearance: Array<CommandItem> = [
			{
				id: "toggle-mode",
				label: `Switch to ${nextMode} mode`,
				icon: nextMode === "manga" ? BookOpenTextIcon : TelevisionSimpleIcon,
				group: "Appearance",
				keywords: ["anime", "manga"],
				onSelect: (): void => setMode(nextMode),
			},
			{
				id: "toggle-theme",
				label: `Switch to ${nextTheme} theme`,
				icon: nextTheme === "dark" ? MoonIcon : SunIcon,
				group: "Appearance",
				keywords: ["light", "dark"],
				onSelect: (): void => setTheme(nextTheme),
			},
		];
		const session = useSidebarSession.getState();
		const actions: Array<CommandItem> = [
			{ id: "nav-notif", label: "Notifications", icon: BellSimpleIcon, group: "Go to", onSelect: (): void => session.setPanelOpen(true) },
			{
				id: "act-incognito",
				label: incognito ? "Turn incognito off" : "Turn incognito on (pause history)",
				icon: EyeSlashIcon,
				group: "Actions",
				keywords: ["private", "privacy"],
				onSelect: (): void => session.setIncognito(!incognito),
			},
			{ id: "act-lock", label: "Lock Enten now", icon: LockKeyIcon, group: "Actions", keywords: ["pin", "security"], onSelect: session.lock },
		];
		return [...pages, settings, ...actions, ...appearance];
	}, [onNavigate, mode, setMode, theme, setTheme, incognito]);

	// Functions
	function bindOpenEvent(): () => void {
		function onOpen(): void {
			setOpen(true);
		}
		window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
		return (): void => window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
	}

	// Effects
	useEffect(bindOpenEvent, []);

	return <CommandPalette items={items} open={open} onOpenChange={setOpen} shortcut="k" width="md" animation="snappy" backdrop="blur" closeOnSelect />;
}
