import { defaultSchedule } from "@/components/ui/sidebar/utils/schedule.ts";
import { create } from "zustand";

import type { ScheduleCell, SidebarNotice, SidebarProfile } from "@/components/ui/sidebar/utils/utils.ts";

/**
 * Placeholder session state: notices, profiles, incognito, app lock and the
 * bandwidth schedule. Everything here is fake and lives only in memory.
 *
 * ponytail: this one file is the swap point. When the Tauri commands exist,
 * replace each field with a hook that reads them (notices from the events log,
 * profiles from the profile store, lock and schedule from settings) and keep
 * the same shape, so the session parts and the sidebar do not change.
 */

/** ponytail: the real lock hashes a PIN; the placeholder compares against this. */
export const PLACEHOLDER_PIN = "1234";

/** ponytail: RC-12 ships with the lock off (so no lock button). On here so the button can be seen and used. */
const LOCK_ENABLED = true;

const NOTICES: Array<SidebarNotice> = [
	{
		id: "n1",
		kind: "completed",
		title: "Frieren · Episode 28 is ready",
		body: "Filed to Anime/Frieren. Safety: checked, 1 extra skipped.",
		at: "07:12",
		read: false,
		to: "series/frieren",
	},
	{
		id: "n2",
		at: "06:58",
		read: false,
		kind: "grabbed",
		to: "downloads",
		title: "Dandadan · Episode 19 is downloading",
		body: "Rule matched SubsPlease 1080p from Nyaa (RSS).",
	},
	{ id: "n3", kind: "completed", title: "Dandadan · Ch 178 ready to read", body: "34 MiB · CBZ verified", at: "06:40", read: false, to: "read/dandadan_m" },
	{
		id: "n4",
		kind: "conflict",
		title: "2 sync conflicts",
		body: "AniList and this PC disagree on The Apothecary Diaries.",
		at: "Yesterday",
		read: false,
		to: "sync?tab=conflicts",
	},
	{ id: "n5", kind: "update", title: "Enten 1.0.3 is ready", body: "Restart to update. Never installs during active downloads.", at: "Yesterday", read: true },
	{
		id: "n6",
		kind: "source",
		title: "Home Jackett is failing",
		body: "3 timeouts in a row. Search still uses your other sources.",
		at: "Sun",
		read: true,
		to: "sources?sheet=home-jackett",
	},
	{
		id: "n7",
		kind: "nothing",
		title: "No release of Kaiju No. 8 E13 yet",
		body: "Twice the usual wait. Check groups in the rule?",
		at: "Sun",
		read: true,
		to: "following",
	},
	{
		id: "n8",
		kind: "reconnect",
		title: "Kitsu needs reconnecting",
		body: "Restored from a backup: tokens are never in backups.",
		at: "Sat",
		read: true,
		to: "sync",
	},
	{
		id: "n9",
		kind: "disk",
		title: "Disk space low · 4.2 GB left",
		body: "Queue paused. Free up space to resume.",
		at: "Fri",
		read: true,
		to: "settings?g=storage",
	},
];

const PROFILES: Array<SidebarProfile> = [
	{ id: "me", name: "Yassett", glyph: "Y", hue: 14 },
	{ id: "ana", name: "Ana", glyph: "A", hue: 200, pin: true },
	{ id: "kids", name: "Mika", glyph: "M", hue: 145, kids: true },
];

type SessionState = {
	incognito: boolean;
	setIncognito: (on: boolean) => void;
	lockEnabled: boolean;
	locked: boolean;
	lock: () => void;
	/** Returns false on a wrong PIN. */
	unlock: (pin: string) => boolean;
	notices: Array<SidebarNotice>;
	panelOpen: boolean;
	setPanelOpen: (open: boolean) => void;
	markAllRead: () => void;
	profiles: Array<SidebarProfile>;
	activeProfileId: string;
	switchProfile: (id: string) => void;
	/** 336 half-hour cells, Monday first. */
	schedule: Array<ScheduleCell>;
};

/** Placeholder session state (lock, notices, profiles, schedule). See the file note on swapping it for real data. */
export const useSessionStore = create<SessionState>((set, get) => ({
	incognito: false,
	setIncognito: (incognito: boolean): void => set({ incognito }),
	lockEnabled: LOCK_ENABLED,
	locked: false,
	lock: (): void => {
		if (get().lockEnabled) set({ locked: true });
	},
	unlock: (pin: string): boolean => {
		if (pin !== PLACEHOLDER_PIN) return false;
		set({ locked: false });
		return true;
	},
	notices: NOTICES,
	panelOpen: false,
	setPanelOpen: (panelOpen: boolean): void => set({ panelOpen }),
	markAllRead: (): void => set((state) => ({ notices: state.notices.map((notice) => ({ ...notice, read: true })) })),
	profiles: PROFILES,
	activeProfileId: "me",
	switchProfile: (activeProfileId: string): void => set({ activeProfileId }),
	schedule: defaultSchedule(),
}));
