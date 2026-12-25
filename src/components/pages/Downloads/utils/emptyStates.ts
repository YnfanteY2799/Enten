import type { KaeruScene } from "@/components/ui/kaeru/scenes.ts";
import type { DownloadsTab } from "./index.ts";

/** What Kaeru does on each empty tab. Each acts out that tab's text, and no two are the same. */
export const EMPTY_SCENES: Record<DownloadsTab, KaeruScene> = {
	all: "hunting",
	downloading: "fishing",
	queued: "waiting",
	paused: "asleep",
	seeding: "planting",
	completed: "unboxing",
	direct: "planes",
	quarantine: "guarding",
};
