import { invoke } from "@tauri-apps/api/core";

import type { Mode } from "@/components/ui/sidebar/utils/utils";
import { queryOptions } from "@tanstack/react-query";

export type Source = {
	type: "rss" | "torznab" | "json" | "html" | "extension";
	settings: Record<string, unknown>;
	health: "ok" | "slow" | "failing";
	mode: "anime" | "manga" | "both";
	version: string | null;
	repoUrl: string | null;
	unsigned: boolean;
	enabled: boolean;
	priority: number;
	name: string;
	id: string;
};

async function getSourcesList(mode: Mode): Promise<Array<Source>> {
	console.log({ mode });

	const totalSources = await invoke<Array<Source>>("sources_list", { mode });

	console.log({ totalSources, ttsl: totalSources.length });

	return totalSources;
}

export function sourcesListOptions(mode: Mode) {
	return queryOptions({ queryKey: ["sources", mode] as const, queryFn: () => getSourcesList(mode) });
}
