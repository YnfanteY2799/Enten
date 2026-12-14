import { invoke } from "@tauri-apps/api/core";

export type AutoLock = "30s" | "1" | "5" | "15" | "never";

export type LockFlags = {
	autoLock: AutoLock;
	lockOnStart: boolean;
	lockOnMinimize: boolean;
	lockOnSystemLock: boolean;
	passkey: boolean;
	secureScreen: boolean;
};

export type LockStatus = { enabled: boolean; locked: boolean; waitS: number; flags: LockFlags };

export type OsVerifyResult = { ok: boolean; reason?: string };

export function lockStatus(): Promise<LockStatus> {
	return invoke<LockStatus>("lock_status");
}

export function lockNow(): Promise<LockStatus> {
	return invoke<LockStatus>("lock_now");
}

export function lockCheck(pin: string): Promise<LockStatus> {
	return invoke<LockStatus>("lock_check", { pin });
}

export function lockSetPin(pin: string): Promise<LockStatus> {
	return invoke<LockStatus>("lock_set_pin", { pin });
}

export function lockDisable(pin: string): Promise<LockStatus> {
	return invoke<LockStatus>("lock_disable", { pin });
}

export function lockChange(old: string, pin: string): Promise<LockStatus> {
	return invoke<LockStatus>("lock_change", { old, pin });
}

export function lockSetFlags(patch: LockFlags): Promise<LockStatus> {
	return invoke<LockStatus>("lock_set_flags", { patch });
}

/** Probe or unlock via OS. Pass `unlock: true` only when a successful verify should clear the lock. */
export function lockOsVerify(unlock = false): Promise<OsVerifyResult> {
	return invoke<OsVerifyResult>("lock_os_verify", { unlock });
}

/** Drop a Forgot-PIN bypass. Back on the lock screen calls this so `lock_set_pin` needs the old PIN again. */
export function lockClearBypass(): Promise<void> {
	return invoke<void>("lock_clear_bypass");
}
