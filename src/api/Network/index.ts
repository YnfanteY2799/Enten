import { invoke } from "@tauri-apps/api/core";

export type ProxyTestResult = { ok: boolean; latencyMs?: number; error?: { message?: string } };
export type NetInterface = { name: string; label: string; up: boolean; vpnLikely: boolean };
export type BlocklistStats = { ranges: number; blockedSession: number };

export type Blocklist = {
	id: string;
	src: string;
	name: string;
	ranges: number;
	enabled: boolean;
	updatedAt: number;
	kind: "url" | "file";
};

export function blocklistList(): Promise<Array<Blocklist>> {
	return invoke<Array<Blocklist>>("blocklist_list");
}

export function blocklistStats(): Promise<BlocklistStats> {
	return invoke<BlocklistStats>("blocklist_stats");
}

export function blocklistAdd(src: string, kind: "url" | "file" = "url"): Promise<void> {
	return invoke("blocklist_add", { src, kind });
}

export function blocklistRefresh(id?: string): Promise<void> {
	return invoke("blocklist_refresh", id === undefined ? {} : { id });
}

export function blocklistToggle(id: string, enabled: boolean): Promise<void> {
	return invoke("blocklist_toggle", { id, enabled });
}

export function blocklistRemove(id: string): Promise<void> {
	return invoke("blocklist_remove", { id });
}

export function proxySetPassword(password: string | null): Promise<void> {
	return invoke("proxy_set_password", { password });
}

export function proxyTest(): Promise<ProxyTestResult> {
	return invoke<ProxyTestResult>("proxy_test");
}

export function netInterfaces(): Promise<Array<NetInterface>> {
	return invoke<Array<NetInterface>>("net_interfaces");
}

export type NetCheckState = "run" | "ok" | "warn" | "bad";

export type NetCheckStep = {
	id: string;
	state: NetCheckState;
	detail: string;
};

export type NetCheckEvent = {
	handle: string;
	step: NetCheckStep;
	diagnosis?: string;
};

export function netCheckRun(): Promise<{ handle: string }> {
	return invoke<{ handle: string }>("net_check_run");
}

/** Why transfers are paused or slower than the user's own limit (F82, F101, F29). */
export type PowerReason = "gaming" | "away" | "metered" | "battery" | "week";

/** What the power loop does now: battery and metered rules, Gaming mode, *Only download while idle* and the week. Also the `enten:power` event. */
export type PowerStatus = {
	onBattery: boolean;
	batteryPct: number | null;
	/** Windows' battery saver (energy saver) is on, plugged in or not; scheduled source checks wait while it is. */
	batterySaver: boolean;
	metered: boolean;
	applied: "none" | "throttle" | "pause";
	reason: PowerReason | null;
	/** KiB/s ceiling for downloads while Gaming mode or a slow hour of the week slows them. */
	capKbps: number | null;
	/** Gaming mode is on now, by hand or because a game runs, whatever `reason` names first. */
	gaming: boolean;
	/** The file name of the game that *Auto* found, such as `witcher3.exe`. */
	game: string | null;
	/** This system can tell when a game runs. */
	gamesSupported: boolean;
	/** This system can tell how long the keyboard and mouse have been still. */
	idleSupported: boolean;
	/** *Only download while idle* is on and nobody has used the computer for long enough. */
	away: boolean;
	/** What this hour of the week says, also while something stricter counts. `null`: the week is switched off. */
	week: "full" | "slow" | "paused" | null;
	/** When another speed begins, in Unix milliseconds. `null`: the whole week is the same. */
	weekUntil: number | null;
	/** The user said *Full speed*: the week does not count until then. */
	weekSkippedUntil: number | null;
};

export function powerStatus(): Promise<PowerStatus> {
	return invoke<PowerStatus>("power_status");
}
