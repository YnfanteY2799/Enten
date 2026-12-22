import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

export type PlatformName = "windows" | "macos" | "linux" | "other";
export type WebkitVersion = { major: number; minor: number; micro: number };

export type PlatformInfo = {
	platform: PlatformName;
	/** The WebKitGTK loaded at runtime; `null` off Linux. A hint only: it never turns blur on by itself (D-59 b). */
	webkitgtk: WebkitVersion | null;
};

export function platformInfo(): Promise<PlatformInfo> {
	return invoke<PlatformInfo>("platform_info");
}

/** Read once at startup and kept for the session (`ipc.md`, F112). */
export const platformInfoOptions = queryOptions({
	queryKey: ["platform-info"],
	queryFn: platformInfo,
	staleTime: Number.POSITIVE_INFINITY,
	gcTime: Number.POSITIVE_INFINITY,
	retry: false,
});
