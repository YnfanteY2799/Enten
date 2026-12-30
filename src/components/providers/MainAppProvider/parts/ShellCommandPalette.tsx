import {
	BellSimpleIcon,
	BookOpenTextIcon,
	BooksIcon,
	DesktopIcon,
	EyeSlashIcon,
	FilmStripIcon,
	GearSixIcon,
	LockKeyIcon,
	MoonIcon,
	PaletteIcon,
	SidebarSimpleIcon,
	SunIcon,
	TelevisionSimpleIcon,
} from "@phosphor-icons/react";
import { CommandPalette } from "@/components/ui/animated/overlay/palette/index.tsx";
import useCategories from "@/components/pages/Library/utils/useCategories.ts";
import { catTab } from "@/components/pages/Library/utils/categories.ts";
import { groupsForMode } from "@/components/pages/Settings/utils/index.ts";
import { useSidebarStore } from "@/stores/sidebarStore.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { PALETTE_LABELS, type EntenPalette } from "@/utils/consts/palettes.ts";
import { OPEN_PALETTE_EVENT, childHref, pathForId } from "@/utils/functions/helpers.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useNavigate } from "react-router";
import useSeriesSearch from "../utils/useSeriesSearch.ts";
import useOpenVideo from "@/components/session/utils/useOpenVideo.ts";
import { WINDOWS } from "@/components/session/utils/players.ts";

import type { CommandItem } from "@/components/ui/animated/overlay/palette/utils/utils.ts";
import type { Theme } from "@/types/index.ts";
import type { ReactNode } from "react";

/** The palette dialog closes first; the palette wipe starts once it is gone so its blurred backdrop is not in the old snapshot. */
const PALETTE_AFTER_CLOSE_MS = 160;

const APPEARANCE_BASES: ReadonlyArray<{ id: Theme; labelKey: string; icon: CommandItem["icon"]; keywords: Array<string> }> = [
	{ id: "light", labelKey: "settings.appearance.base.light", icon: SunIcon, keywords: ["theme", "day"] },
	{ id: "dark", labelKey: "settings.appearance.base.dark", icon: MoonIcon, keywords: ["theme", "night"] },
	{ id: "system", labelKey: "command.theme.system", icon: DesktopIcon, keywords: ["theme", "os", "auto"] },
];

/**
 * The shell's command palette: go to a page (incl. Settings groups via `?g=`) or to a category of the Library, find a series and go on with it, switch mode,
 * set appearance base and palette, collapse the sidebar, and session actions.
 *
 * Pages come from the app nav (`useLayout().nav`), the same list the sidebar draws; children appear as "Parent: Child".
 * Opens from the sidebar button (the `enten:palette` window event) and from ⌘/Ctrl+K,
 * which the palette primitive registers itself. Navigation uses the same
 * `pathForId` as the sidebar links, so a command lands exactly where its sidebar item does.
 *
 * @example
 * <ShellCommandPalette />
 */
export default function ShellCommandPalette(): ReactNode {
	// Refs
	/** Of this render, so the list is not made again for it. */
	const pickRef = useRef<() => void>(() => undefined);

	// State
	const [open, setOpen] = useState<boolean>(false);

	// Hooks
	const navigate = useNavigate();
	const t = useT();
	const openVideo = useOpenVideo();
	const { mode, setMode, theme, setTheme, palette, setPalette, toggleCollapsed, nav } = useLayout();
	// Only the open palette shows this, so a toggle with it closed changes nothing here
	const collapsed = useSidebarStore((state) => open && state.collapsed);
	const { categories } = useCategories(mode, open);
	const search = useSeriesSearch(mode, open);
	const incognito = useSessionStore((state) => state.incognito);

	// Memoized Constants
	const items = useMemo<Array<CommandItem>>(() => {
		const nextMode = mode === "anime" ? "manga" : "anime";
		const goTo = t("command.group.goTo");
		const doIt = t("command.group.actions");
		const look = t("command.group.appearance");
		// The other words people type for a command, in the app's language; the English ones always work too.
		const words = (key: string): Array<string> => t(`command.words.${key}`).split(", ");
		const pages: Array<CommandItem> = nav.flatMap(
			({ id, labelKey, shortcut, icon, hint, children = [] }): Array<CommandItem> => [
				{
					id,
					label: t(labelKey),
					group: goTo,
					hint: shortcut,
					keywords: hint ? [hint] : [],
					// ponytail: every nav icon is a Phosphor icon; `NavItemDef.icon` is only typed wider than `CommandItem.icon`.
					icon: icon as CommandItem["icon"],
					onSelect: (): void => void navigate(pathForId(id)),
				},
				...children.map(
					(child): CommandItem => ({
						id: child.id,
						label: `${t(labelKey)}: ${t(child.labelKey)}`,
						group: goTo,
						keywords: [t(labelKey), t(child.labelKey)],
						icon: child.icon as CommandItem["icon"],
						onSelect: (): void => void navigate(childHref(child)),
					}),
				),
			],
		);
		const shelves = categories.map(
			({ id, name }): CommandItem => ({
				id: catTab(id),
				icon: BooksIcon,
				group: t("library.cat.title"),
				label: name,
				keywords: [t("library.cat.title"), t("nav.library")],
				onSelect: (): void => void navigate(`${pathForId("library")}?tab=${catTab(id)}`),
			}),
		);
		const settings: CommandItem = {
			id: "settings",
			label: t("settings.title"),
			icon: GearSixIcon,
			group: goTo,
			onSelect: (): void => void navigate(pathForId("settings")),
		};
		const settingsGroups: Array<CommandItem> = groupsForMode(mode).map((group) => {
			const label = t(group.labelKey);
			return {
				id: `settings-${group.id}`,
				label: `${t("settings.title")}: ${label}`,
				icon: group.icon,
				group: t("settings.title"),
				keywords: [group.id, group.mark, label, t(group.titleKey)],
				onSelect: (): void => void navigate(pathForId(`settings?g=${group.id}`)),
			};
		});
		const appearance: Array<CommandItem> = [
			{
				id: "toggle-mode",
				label: t("sidebar.mode.switch", { mode: nextMode }),
				icon: nextMode === "manga" ? BookOpenTextIcon : TelevisionSimpleIcon,
				group: look,
				keywords: ["anime", "manga"],
				onSelect: (): void => setMode(nextMode),
			},
			...APPEARANCE_BASES.filter((entry) => entry.id !== theme).map(
				(entry): CommandItem => ({
					id: `theme-${entry.id}`,
					label: t("command.theme", { name: t(entry.labelKey) }),
					icon: entry.icon,
					group: look,
					keywords: [...entry.keywords, ...words("theme")],
					onSelect: (): void => setTheme(entry.id),
				}),
			),
			...(Object.keys(PALETTE_LABELS) as Array<EntenPalette>)
				.filter((id) => id !== palette)
				.map((id): CommandItem => {
					const { en, ja } = PALETTE_LABELS[id];
					return {
						id: `palette-${id}`,
						label: t("command.colours", { name: `${en} ${ja}` }),
						icon: PaletteIcon,
						group: look,
						keywords: [en, ja, id, "palette", "colours", "colors", ...words("theme")],
						onSelect: (): void => void window.setTimeout((): void => setPalette(id), PALETTE_AFTER_CLOSE_MS),
					};
				}),
		];
		const session = useSessionStore.getState();
		const player: Array<CommandItem> = WINDOWS
			? [
					{
						group: doIt,
						icon: FilmStripIcon,
						id: "act-open-video",
						label: t("watch.open"),
						keywords: ["play", "watch", "film", "movie", "file", ...words("video")],
						onSelect: (): void => pickRef.current(),
					},
				]
			: [];
		const actions: Array<CommandItem> = [
			{ id: "nav-notif", label: t("sidebar.notifications", { count: 0 }), icon: BellSimpleIcon, group: goTo, onSelect: (): void => session.setPanelOpen(true) },
			{
				id: "toggle-sidebar",
				label: t(collapsed ? "sidebar.expand" : "sidebar.collapse"),
				icon: SidebarSimpleIcon,
				group: doIt,
				hint: "⌘B",
				keywords: ["rail", "sidebar", "collapse", "expand", "ctrl+b", "cmd+b"],
				onSelect: (): void => toggleCollapsed("keyboard"),
			},
			{
				group: doIt,
				icon: EyeSlashIcon,
				id: "act-incognito",
				keywords: ["private", "privacy", ...words("incognito")],
				onSelect: (): void => session.setIncognito(!incognito),
				label: t(incognito ? "command.incognito.off" : "command.incognito.on"),
			},
			{
				id: "act-lock",
				label: t("command.lock"),
				icon: LockKeyIcon,
				group: doIt,
				hint: "⌘L",
				keywords: [...words("lock"), "pin", "security", "lock", "ctrl+l", "cmd+l"],
				onSelect: session.lock,
			},
		];
		return [...pages, ...shelves, settings, ...settingsGroups, ...player, ...actions, ...appearance];
	}, [nav, navigate, mode, setMode, theme, setTheme, palette, setPalette, collapsed, toggleCollapsed, incognito, categories, t]);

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
	useEffect(() => {
		pickRef.current = (): void => void openVideo.pick();
	});

	return (
		<CommandPalette
			open={open}
			width="md"
			shortcut="k"
			items={items}
			closeOnSelect
			search={search}
			backdrop="blur"
			animation="snappy"
			onOpenChange={setOpen}
			label={t("command.title")}
			listLabel={t("command.list")}
			emptyMessage={t("command.empty")}
			drawerHint={t("command.drawerHint")}
			placeholder={t("command.placeholder")}
			countLabel={(count: number): string => t("command.count", { count })}
		/>
	);
}
