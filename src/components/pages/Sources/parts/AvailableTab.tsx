import { hasNewerVersion, sourcesAvailableOptions, sourcesInstall, type AvailablePlugin } from "@/api/Sources/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import EmptyNote from "@/components/ui/EmptyNote.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import Chip from "@/components/ui/Chip.tsx";
import { SOURCE_TYPE_LABEL } from "../utils/index.ts";
import { needsOk, useHeldUpdates } from "../utils/updates.ts";

type AvailableTabProps = {
	repoCount: number;
	onAddRepository: () => void;
	onInstalled: () => void;
};

/**
 * F85 Available: plugins from added repos for the current mode, Install / already yours. An update that may reach a
 * new site or runs another way says so and asks *Allow and update*: the user's press is the OK auto-update never gives.
 */
export default function AvailableTab({ repoCount, onAddRepository, onInstalled }: AvailableTabProps): ReactNode {
	// State
	const [query, setQuery] = useState<string>("");
	const [busyId, setBusyId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const { mode } = useLayout();
	const queryClient = useQueryClient();
	const held = useHeldUpdates((state) => state.held);
	const { data: plugins = [], isLoading } = useQuery({ ...sourcesAvailableOptions(mode), enabled: isTauriRuntime() && repoCount > 0 });

	// Memoized Constants
	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return plugins;
		return plugins.filter(
			(plugin) =>
				plugin.name.toLowerCase().includes(q) ||
				plugin.id.toLowerCase().includes(q) ||
				plugin.repoName.toLowerCase().includes(q) ||
				plugin.lang.toLowerCase().includes(q),
		);
	}, [plugins, query]);
	const updates = useMemo(() => filtered.filter(hasNewerVersion), [filtered]);
	const fresh = useMemo(() => filtered.filter((plugin) => !plugin.installed), [filtered]);
	const yours = useMemo(() => filtered.filter((plugin) => plugin.installed && !hasNewerVersion(plugin)), [filtered]);

	// Functions
	async function install(plugin: AvailablePlugin): Promise<void> {
		if (busyId) return;
		setBusyId(plugin.id);
		setError(null);
		try {
			if (isTauriRuntime()) await sourcesInstall(plugin.repoUrl, plugin.id);
			await queryClient.invalidateQueries({ queryKey: sourcesAvailableOptions(mode).queryKey });
			onInstalled();
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.available.installError")));
		} finally {
			setBusyId(null);
		}
	}

	if (repoCount === 0) {
		return (
			<EmptyNote>
				{t("sources.available.noRepos")}{" "}
				<button type="button" className="font-medium text-foreground underline-offset-2 hover:underline" onClick={onAddRepository}>
					{t("sources.available.addRepo")}
				</button>
			</EmptyNote>
		);
	}

	if (!isTauriRuntime()) {
		return <EmptyNote>{t("sources.available.needsApp")}</EmptyNote>;
	}

	return (
		<div className="pt-1">
			<div className="mb-4 min-w-[min(100%,320px)]">
				<Input
					value={query}
					isClearable
					aria-label={t("sources.available.filter")}
					placeholder={t("sources.available.filter")}
					startContent={<MagnifyingGlassIcon className="size-4 text-muted-foreground" />}
					onValueChange={setQuery}
					className="[&_input]:h-10"
				/>
			</div>
			<FormError className="mb-3 text-[13px]">{error}</FormError>
			{isLoading ? (
				<p className="text-[13.5px] text-muted-foreground">{t("sources.available.loading")}</p>
			) : filtered.length === 0 ? (
				<EmptyNote>{t("sources.available.empty")}</EmptyNote>
			) : (
				<div className="space-y-6">
					{updates.length > 0 && (
						<PluginGroup title={t("sources.available.updates")} plugins={updates} busyId={busyId} action="update" held={held} onAction={install} />
					)}
					{fresh.length > 0 && <PluginGroup title={t("sources.available.notInstalled")} plugins={fresh} busyId={busyId} action="install" onAction={install} />}
					{yours.length > 0 && <PluginGroup title={t("sources.available.yours")} plugins={yours} busyId={busyId} action="none" onAction={install} />}
				</div>
			)}
		</div>
	);
}

type PluginGroupProps = {
	title: string;
	plugins: ReadonlyArray<AvailablePlugin>;
	busyId: string | null;
	action: "install" | "update" | "none";
	/** Updates *Update all* left for the user this session. */
	held?: ReadonlySet<string>;
	onAction: (plugin: AvailablePlugin) => void;
};

function PluginGroup({ title, plugins, busyId, action, held, onAction }: PluginGroupProps): ReactNode {
	// Hooks
	const t = useT();
	const { hide18 } = useSettingsSlice("security").value;

	return (
		<section>
			<h3 className="mb-2 text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">{title}</h3>
			<ul className="divide-y divide-border/50 rounded-2xl border border-border/60">
				{plugins.map((plugin) => {
					const asksOk = action === "update" && held !== undefined && needsOk(plugin, held);
					return (
						<li key={`${plugin.repoUrl}:${plugin.id}`} data-needs-ok={asksOk || undefined} className="flex flex-wrap items-center gap-3 px-4 py-3">
							<div className="min-w-0 flex-1">
								<div className="flex flex-wrap items-center gap-2">
									<span className="truncate text-[14.5px] font-semibold">{plugin.name}</span>
									<Chip tone="outline" className="font-normal">
										{plugin.type}
									</Chip>
									{plugin.nsfw && (
										<Chip tone="warning" className="font-normal">
											18+
										</Chip>
									)}
								</div>
								<p className="mt-1 truncate text-[12.5px] text-muted-foreground">
									{plugin.repoName} · v{plugin.version}
									{plugin.installedVersion && plugin.installedVersion !== plugin.version
										? ` · ${t(hasNewerVersion(plugin) ? "sources.available.had" : "sources.available.yoursVersion", { version: plugin.installedVersion })}`
										: ""}
									{plugin.lang ? ` · ${plugin.lang}` : ""}
								</p>
								{plugin.deprecated && <p className="mt-1 text-[12px] text-amber-700 dark:text-amber-400">{plugin.deprecated}</p>}
								{plugin.nsfw && !plugin.installed && (
									<p className="mt-1.5 text-[12.5px] text-amber-700 dark:text-amber-400">
										{t(hide18 ? "sources.available.hide18" : "sources.available.notAllowed")}
									</p>
								)}
								{asksOk && <UpdateChanges plugin={plugin} />}
							</div>
							{action === "none" ? (
								<span className="text-[12.5px] text-muted-foreground">{t("sources.available.installed")}</span>
							) : (
								<Button type="button" size="sm" variant="outline" disabled={busyId !== null} className="rounded-full" onClick={(): void => onAction(plugin)}>
									{busyId === plugin.id
										? t("sources.available.installing")
										: action === "update"
											? asksOk
												? t("sources.available.allow")
												: t("sources.available.update")
											: t("sources.available.install")}
								</Button>
							)}
						</li>
					);
				})}
			</ul>
		</section>
	);
}

/** What an update would change that auto-update and *Update all* never accept alone (F14). */
function UpdateChanges({ plugin }: { plugin: AvailablePlugin }): ReactNode {
	// Hooks
	const t = useT();

	const lines: Array<string> = [];
	if (plugin.newHosts.length > 0) lines.push(t("sources.available.newHosts", { count: plugin.newHosts.length, hosts: plugin.newHosts.join(", ") }));
	if (plugin.wasType !== null) {
		const labels: Readonly<Record<string, string>> = SOURCE_TYPE_LABEL;
		const next = labels[plugin.type.toLowerCase()] ?? plugin.type;
		lines.push(t("sources.available.newType", { type: next, was: SOURCE_TYPE_LABEL[plugin.wasType] }));
	}
	// Enten held it back, but the index lists no hosts: the manifest named one the installed version cannot reach.
	if (lines.length === 0) lines.push(t("sources.available.newSite"));

	return (
		<p className="mt-1.5 text-[12.5px] text-amber-700 dark:text-amber-400">
			<span className="font-semibold">{t("sources.available.needsOk")}</span> {lines.join(" ")}
		</p>
	);
}
