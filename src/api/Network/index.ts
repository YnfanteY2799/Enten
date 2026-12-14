import { invoke } from "@tauri-apps/api/core";

export type NetInterface = { name: string; label: string; up: boolean; vpnLikely: boolean };

export type Blocklist = {
	id: string;
	name: string;
	src: string;
	kind: "url" | "file";
	enabled: boolean;
	ranges: number;
	updatedAt: number;
};

export type BlocklistStats = { ranges: number; blockedSession: number };

export type ProxyTestResult = { ok: boolean; latencyMs?: number; error?: { message?: string } };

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
