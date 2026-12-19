import { defaultConfigForType, type HomeBlock, type HomeBlockType, type HomeEmptyReason } from "@/api/Home/index.ts";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";

export const LOCAL_BLOCK_TYPES: ReadonlyArray<HomeBlockType> = ["hero", "continue", "followed_new", "recently_downloaded", "airing_today", "source_latest"];

export const TRACKER_BLOCK_TYPES: ReadonlyArray<HomeBlockType> = ["tracker_trending", "tracker_seasonal", "tracker_list"];

/** Demo board when the webview is not talking to Tauri. */
export function demoBlocks(mode: Mode): Array<HomeBlock> {
	return LOCAL_BLOCK_TYPES.filter((type) => type !== "source_latest").map((type, position) => ({
		id: `demo-${type}`,
		mode,
		type,
		position,
		config: defaultConfigForType(type),
	}));
}

export function emptyCopyKey(reason: HomeEmptyReason | undefined, type: HomeBlockType): string {
	switch (reason) {
		case "no_source":
			return "home.empty.noSource";
		case "no_tracker":
			return "home.empty.noTracker";
		case "offline_empty":
			return "home.empty.offline";
		case "error":
			return "home.empty.error";
		default:
			switch (type) {
				case "continue":
					return "home.empty.continue";
				case "followed_new":
					return "home.empty.followed";
				case "recently_downloaded":
					return "home.empty.downloads";
				case "airing_today":
					return "home.empty.airing";
				case "source_latest":
					return "home.empty.source";
				case "hero":
					return "home.empty.hero";
				default:
					return "home.empty.generic";
			}
	}
}

export function blockTitleKey(type: HomeBlockType): string {
	return `home.block.${type}`;
}

export function newBlock(mode: Mode, type: HomeBlockType, position: number, sourceId?: string): HomeBlock {
	const config = defaultConfigForType(type);
	if (sourceId) config.sourceId = sourceId;

	return { id: crypto.randomUUID(), mode, position, type, config };
}

export function ipcMessage(cause: unknown, fallback: string): string {
	if (typeof cause === "string" && cause) return cause;
	if (cause && typeof cause === "object" && "message" in cause) {
		const message = (cause as { message?: unknown }).message;
		if (typeof message === "string" && message) return message;
	}

	return cause instanceof Error && cause.message ? cause.message : fallback;
}
