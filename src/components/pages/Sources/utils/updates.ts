import { hasNewerVersion, type AvailablePlugin, type Source } from "@/api/Sources/index.ts";
import { create } from "zustand";

/**
 * Updates *Update all* left for the user this session, as `id@version`: they are no longer offered, since a second
 * press would leave them again. A newer version is offered anew.
 */
export const useHeldUpdates = create<{ held: ReadonlySet<string> }>(() => ({ held: new Set() }));

export function heldKey(plugin: AvailablePlugin): string {
	return `${plugin.id}@${plugin.version}`;
}

/** Remembers, for the session, the updates of `plugins` that Enten left for the user (`ids`). */
export function holdUpdates(plugins: ReadonlyArray<AvailablePlugin>, ids: ReadonlyArray<string>): void {
	const waiting = new Set(ids);
	if (waiting.size === 0) return;
	useHeldUpdates.setState((state) => ({ held: new Set([...state.held, ...plugins.filter((plugin) => waiting.has(plugin.id)).map(heldKey)]) }));
}

/**
 * Whether an update waits for the user's OK: its index says it may reach a new host or runs another way, or Enten
 * already left it for the user this session (the index need not list a source's hosts; the manifest does).
 */
export function needsOk(plugin: AvailablePlugin, held: ReadonlySet<string>): boolean {
	return plugin.newHosts.length > 0 || plugin.wasType !== null || held.has(heldKey(plugin));
}

/**
 * The updates *Update all* would touch: an installed source whose own repository lists another version. One row per
 * source, since a source can be listed by more than one repository and only its own one updates it.
 */
export function pendingUpdates(plugins: ReadonlyArray<AvailablePlugin>, sources: ReadonlyArray<Source>): Array<AvailablePlugin> {
	const repoOf = new Map(sources.map((source) => [source.id, source.repoUrl]));
	const seen = new Map<string, AvailablePlugin>();
	for (const plugin of plugins) {
		if (hasNewerVersion(plugin) && repoOf.get(plugin.id) === plugin.repoUrl && !seen.has(plugin.id)) seen.set(plugin.id, plugin);
	}
	return [...seen.values()];
}
