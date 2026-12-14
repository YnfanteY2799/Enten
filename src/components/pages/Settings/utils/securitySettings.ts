export type AutoLock = "30s" | "1" | "5" | "15" | "never";

export type LockFlags = {
	autoLock: AutoLock;
	lockOnStart: boolean;
	lockOnMinimize: boolean;
	lockOnSystemLock: boolean;
	passkey: boolean;
	secureScreen: boolean;
};

export type LockStatus = {
	enabled: boolean;
	locked: boolean;
	waitS: number;
	flags: LockFlags;
};

export type PrivacyFlags = {
	hide18: boolean;
	blurIncognito: boolean;
};

export type PinFlow = "off" | "enable-enter" | "enable-confirm" | "disable" | "change-old" | "change-enter" | "change-confirm";

export const DEFAULT_LOCK_FLAGS: LockFlags = {
	autoLock: "5",
	lockOnStart: true,
	lockOnMinimize: false,
	lockOnSystemLock: true,
	passkey: true,
	secureScreen: true,
};

export const DEFAULT_PRIVACY: PrivacyFlags = { hide18: true, blurIncognito: true };

export const AUTO_LOCK_OPTIONS: Array<{ value: AutoLock; titleKey: string; bodyKey?: string; shortKey: string }> = [
	{ value: "30s", titleKey: "settings.security.autoLock.30s", bodyKey: "settings.security.autoLock.30sBody", shortKey: "settings.security.autoLock.short.30s" },
	{ value: "1", titleKey: "settings.security.autoLock.1", shortKey: "settings.security.autoLock.short.1" },
	{ value: "5", titleKey: "settings.security.autoLock.5", shortKey: "settings.security.autoLock.short.5" },
	{ value: "15", titleKey: "settings.security.autoLock.15", shortKey: "settings.security.autoLock.short.15" },
	{ value: "never", titleKey: "settings.security.autoLock.never", bodyKey: "settings.security.autoLock.neverBody", shortKey: "settings.security.autoLock.short.never" },
];

export function isAutoLock(value: unknown): value is AutoLock {
	return value === "30s" || value === "1" || value === "5" || value === "15" || value === "never";
}

export function readLockFlags(raw: unknown): LockFlags {
	if (!raw || typeof raw !== "object") return DEFAULT_LOCK_FLAGS;
	const bag = raw as Record<string, unknown>;
	return {
		autoLock: isAutoLock(bag.autoLock) ? bag.autoLock : DEFAULT_LOCK_FLAGS.autoLock,
		lockOnStart: typeof bag.lockOnStart === "boolean" ? bag.lockOnStart : DEFAULT_LOCK_FLAGS.lockOnStart,
		lockOnMinimize: typeof bag.lockOnMinimize === "boolean" ? bag.lockOnMinimize : DEFAULT_LOCK_FLAGS.lockOnMinimize,
		lockOnSystemLock: typeof bag.lockOnSystemLock === "boolean" ? bag.lockOnSystemLock : DEFAULT_LOCK_FLAGS.lockOnSystemLock,
		passkey: typeof bag.passkey === "boolean" ? bag.passkey : DEFAULT_LOCK_FLAGS.passkey,
		secureScreen: typeof bag.secureScreen === "boolean" ? bag.secureScreen : DEFAULT_LOCK_FLAGS.secureScreen,
	};
}

export function readPrivacy(security: unknown): PrivacyFlags {
	if (!security || typeof security !== "object") return DEFAULT_PRIVACY;
	const bag = security as Record<string, unknown>;
	return {
		hide18: typeof bag.hide18 === "boolean" ? bag.hide18 : DEFAULT_PRIVACY.hide18,
		blurIncognito: typeof bag.blurIncognito === "boolean" ? bag.blurIncognito : DEFAULT_PRIVACY.blurIncognito,
	};
}

export function autoLockShort(t: (key: string) => string, value: AutoLock): string {
	const hit = AUTO_LOCK_OPTIONS.find((option) => option.value === value);
	return hit ? t(hit.shortKey) : value;
}
