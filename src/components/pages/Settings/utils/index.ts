import { MOTION_DURATION, MOTION_EASE_EXIT, MOTION_EASE_OUT, REDUCED_FADE_ENTER, REDUCED_FADE_EXIT } from "@/components/ui/animated/shared/motion-presets.ts";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { Icon } from "@phosphor-icons/react";
import type { Variants } from "motion/react";
import {
	InfoIcon,
	PaletteIcon,
	GearSixIcon,
	BookOpenIcon,
	LockKeyIcon,
	DevicesIcon,
	PlayCircleIcon,
	HardDrivesIcon,
	ShieldCheckIcon,
	PlugsConnectedIcon,
	GlobeHemisphereEastIcon,
} from "@phosphor-icons/react";

/** Settings groups shown in the sticky index (`#/Settings?g=<id>`). */
export type SettingsGroupId = "general" | "appearance" | "sources" | "downloads" | "network" | "safety" | "security" | "devices" | "playback" | "reader" | "about";

export type SettingsGroup = {
	id: SettingsGroupId;
	/** ICU message id for the nav label. */
	labelKey: string;
	/** Kanji / short mark beside the pane title. */
	mark: string;
	/** ICU message id for the pane eyebrow. */
	titleKey: string;
	icon: Icon;
	/** When set, the group only appears in that mode. */
	mode?: Mode;
};

export const SETTINGS_GROUPS: ReadonlyArray<SettingsGroup> = [
	{ id: "general", labelKey: "settings.nav.general", titleKey: "settings.general.title", mark: "一般", icon: GearSixIcon },
	{ id: "appearance", labelKey: "settings.nav.appearance", titleKey: "settings.appearance.title", mark: "外見", icon: PaletteIcon },
	{ id: "sources", labelKey: "settings.nav.sources", titleKey: "settings.sources.title", mark: "源", icon: PlugsConnectedIcon },
	{ id: "downloads", labelKey: "settings.nav.downloads", titleKey: "settings.downloads.title", mark: "取得", icon: HardDrivesIcon },
	{ id: "network", labelKey: "settings.nav.network", titleKey: "settings.network.title", mark: "接", icon: GlobeHemisphereEastIcon },
	{ id: "safety", labelKey: "settings.nav.safety", titleKey: "settings.safety.title", mark: "安全", icon: ShieldCheckIcon },
	{ id: "security", labelKey: "settings.nav.security", titleKey: "settings.security.title", mark: "鍵", icon: LockKeyIcon },
	{ id: "devices", labelKey: "settings.nav.devices", titleKey: "settings.devices.title", mark: "端末", icon: DevicesIcon },
	{ id: "playback", labelKey: "settings.nav.playback", titleKey: "settings.playback.title", mark: "再生", icon: PlayCircleIcon, mode: "anime" },
	{ id: "reader", labelKey: "settings.nav.reader", titleKey: "settings.reader.title", mark: "読書", icon: BookOpenIcon, mode: "manga" },
	{ id: "about", labelKey: "settings.nav.about", titleKey: "settings.about.title", mark: "情報", icon: InfoIcon },
];

/** Shared chrome for the compact native fields (text, number, select) so they line up with `Segmented`. */
export const FIELD_CLASS =
	"h-8 rounded-full border border-border/70 bg-foreground/3 px-3.5 text-[13px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-primary disabled:opacity-50";

const GROUP_IDS = new Set<string>(SETTINGS_GROUPS.map((group) => group.id));

export function groupsForMode(mode: Mode): ReadonlyArray<SettingsGroup> {
	return SETTINGS_GROUPS.filter((group) => group.mode === undefined || group.mode === mode);
}

export function isSettingsGroupId(value: string): value is SettingsGroupId {
	return GROUP_IDS.has(value);
}

/** Resolve `?g=` against the mode-visible list; fall back to Appearance. Old `household` deep links land on Devices (D-55). */
export function parseSettingsGroup(raw: string | null, mode: Mode): SettingsGroupId {
	const id = raw === "household" ? "devices" : raw;
	const visible = groupsForMode(mode);
	return id && isSettingsGroupId(id) && visible.some((group) => group.id === id) ? id : "appearance";
}

/** Directional pane swap — `custom` is travel sign (`1` down the nav, `-1` up). */
export const SECTION_VARIANTS: Variants = {
	enter: (direction: number) => ({ opacity: 0, x: direction * 28 }),
	center: { x: 0, opacity: 1, transition: { duration: MOTION_DURATION.enter, ease: MOTION_EASE_OUT } },
	exit: (direction: number) => ({ opacity: 0, x: direction * -20, transition: { duration: MOTION_DURATION.exit, ease: MOTION_EASE_EXIT } }),
};

export const SECTION_REDUCED: Variants = {
	enter: { opacity: 0 },
	exit: { opacity: 0, transition: REDUCED_FADE_EXIT },
	center: { opacity: 1, transition: REDUCED_FADE_ENTER },
};
