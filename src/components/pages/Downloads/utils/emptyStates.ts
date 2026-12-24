import type { KaeruMood } from "@/components/ui/kaeru/useKaeru.ts";
import type { DownloadsTab } from "./index.ts";

/** Kaeru's mood on each empty tab: it looks around where something is missing, and sits content where empty is fine. */
export const EMPTY_MOODS: Record<DownloadsTab, KaeruMood> = {
	all: "empty",
	downloading: "empty",
	queued: "idle",
	paused: "idle",
	seeding: "idle",
	completed: "empty",
	direct: "empty",
	quarantine: "idle",
};
