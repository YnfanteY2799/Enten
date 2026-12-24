import { hasNewerVersion, sourcesAvailableOptions, sourcesUpdateAll, type AvailablePlugin, type Source, type UpdateAllResult } from "@/api/Sources/index.ts";
import { showToast, useHiddenKeys } from "@/stores/undoStore.ts";
import { cn, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { ArrowCircleUpIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, type ReactNode } from "react";
import { create } from "zustand";

import type { Mode } from "@/types/common.ts";

type UpdatesStripProps = {
	mode: Mode;
	repoCount: number;
	sources: ReadonlyArray<Source>;
	className?: string;
	/** Shown on Installed: opens Available, where each update has its own button. */
	onSeeThem?: () => void;
	/** The toast's *Open Available* after some updates were held back. */
	onOpenAvailable: () => void;
};

/** Names shown before the rest are counted. */
const MAX_NAMES = 3;

/**
 * Updates *Update all* left for the user this session, as `id@version`: the strip stops offering them, since a second
 * press would leave them again. A newer version is offered anew.
 */
const useHeldUpdates = create<{ held: ReadonlySet<string> }>(() => ({ held: new Set() }));

function heldKey(plugin: AvailablePlugin): string {
	return `${plugin.id}@${plugin.version}`;
}

/**
 * F85 strip on Installed and Available: "n sources have a newer version" and *Update all*.
 *
 * Counts what *Update all* would touch: an installed source of this mode whose own repository lists another version.
 * Like Remove, the work waits for the undo toast to run out; then a second toast says what came of it. An update held
 * back (it may reach a new site) is no longer offered here; the strip says it needs the user's OK in Available.
 *
 * @example
 * ```tsx
 * <UpdatesStrip mode="anime" repoCount={2} sources={sources} onOpenAvailable={() => setTab("available")} />
 * ```
 */
export default function UpdatesStrip({ mode, repoCount, sources, className, onSeeThem, onOpenAvailable }: UpdatesStripProps): ReactNode {
	// Hooks
	const t = useT();
	const hidden = useHiddenKeys();
	const held = useHeldUpdates((state) => state.held);
	const queryClient = useQueryClient();
	const { data: plugins = [] } = useQuery({ ...sourcesAvailableOptions(mode), enabled: isTauriRuntime() && repoCount > 0 });

	// Memoized Constants
	const pending = useMemo(() => pendingUpdates(plugins, sources), [plugins, sources]);
	const offered = useMemo(() => pending.filter((plugin) => !held.has(heldKey(plugin))), [pending, held]);
	const stripKey = `updates-strip-${mode}`;

	// Functions
	function summary(result: UpdateAllResult): string {
		const parts = [t("sources.updates.done", { count: result.updated })];
		if (result.waitingForApproval.length > 0) parts.push(t("sources.updates.waiting", { count: result.waitingForApproval.length }));
		if (result.failed.length > 0) parts.push(t("sources.updates.failed", { count: result.failed.length }));
		return parts.join(" ");
	}

	async function run(): Promise<void> {
		try {
			const result = await sourcesUpdateAll(mode);
			const waiting = new Set(result.waitingForApproval);
			const held = waiting.size > 0;
			if (held) {
				useHeldUpdates.setState((state) => ({
					held: new Set([...state.held, ...offered.filter((plugin) => waiting.has(plugin.id)).map(heldKey)]),
				}));
			}
			showToast({
				key: `update-all-done-${mode}`,
				text: summary(result),
				tone: result.failed.length > 0 ? "error" : "done",
				action: held ? { label: t("sources.updates.openAvailable"), run: onOpenAvailable } : undefined,
			});
		} catch (cause) {
			showToast({ key: `update-all-done-${mode}`, tone: "error", text: ipcMessage(cause, t("sources.updates.error")) });
		} finally {
			await Promise.all([queryClient.invalidateQueries({ queryKey: ["sources"] }), queryClient.invalidateQueries({ queryKey: ["sources-available", mode] })]);
		}
	}

	function updateAll(): void {
		showToast({
			key: `update-all-${mode}`,
			text: t("sources.updates.updating", { count: offered.length }),
			hides: [stripKey],
			// Nothing has run yet: Undo only brings the strip back.
			undo: () => {},
			commit: run,
		});
	}

	if (pending.length === 0 || hidden.has(stripKey)) return null;

	// Only held updates left: the strip says they need the user's OK and has nothing to press but *See them*.
	const onlyHeld = offered.length === 0;
	const shown = onlyHeld ? pending : offered;
	const names = shown.slice(0, MAX_NAMES).map((plugin) => plugin.name);
	const more = shown.length - names.length;

	return (
		<section
			aria-label={t("sources.updates.label")}
			data-test="updates-strip"
			className={cn("flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-2xl bg-primary/[0.06] px-4 py-3 ring-1 ring-primary/25", className)}
		>
			<ArrowCircleUpIcon aria-hidden weight="duotone" className="size-6 shrink-0 text-primary" />
			<div className="min-w-0 flex-1">
				<p className="text-[14.5px] font-semibold">
					{onlyHeld ? t("sources.updates.held", { count: pending.length }) : t("sources.updates.strip", { count: offered.length })}
				</p>
				<p className="truncate text-[12.5px] text-muted-foreground">
					{names.join(" · ")}
					{more > 0 ? ` · ${t("sources.updates.more", { count: more })}` : ""}
				</p>
			</div>
			<div className="flex items-center gap-2">
				{onSeeThem && (
					<button
						type="button"
						onClick={onSeeThem}
						className="h-9 rounded-full px-3 text-[13.5px] font-medium text-foreground/80 hover:bg-foreground/5 hover:text-foreground"
					>
						{t("sources.updates.see")}
					</button>
				)}
				{!onlyHeld && (
					<button
						type="button"
						onClick={updateAll}
						className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-[13.5px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
					>
						{t("sources.updates.all")}
					</button>
				)}
			</div>
		</section>
	);
}

/** One row per source: a source can be listed by more than one repository, and only its own one updates it. */
function pendingUpdates(plugins: ReadonlyArray<AvailablePlugin>, sources: ReadonlyArray<Source>): Array<AvailablePlugin> {
	const repoOf = new Map(sources.map((source) => [source.id, source.repoUrl]));
	const seen = new Map<string, AvailablePlugin>();
	for (const plugin of plugins) {
		if (hasNewerVersion(plugin) && repoOf.get(plugin.id) === plugin.repoUrl && !seen.has(plugin.id)) seen.set(plugin.id, plugin);
	}
	return [...seen.values()];
}
