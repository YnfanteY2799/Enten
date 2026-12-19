import {
	sourcesAvailableOptions,
	sourcesInstall,
	type AvailablePlugin,
} from "@/api/Sources/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useLayout } from "@/components/providers/MainAppProvider/utils/useLayout.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { ipcMessage } from "../utils/index.ts";
import TabPlaceholder from "./TabPlaceholder.tsx";

type AvailableTabProps = {
	repoCount: number;
	onAddRepository: () => void;
	onInstalled: () => void;
};

/**
 * F85 Available: plugins from added repos for the current mode, Install / already yours.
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
	const { data: plugins = [], isLoading } = useQuery({
		...sourcesAvailableOptions(mode),
		enabled: isTauriRuntime() && repoCount > 0,
	});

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
	const updates = useMemo(
		() =>
			filtered.filter(
				(plugin) => plugin.installed && plugin.installedVersion !== null && plugin.installedVersion !== undefined && plugin.installedVersion !== plugin.version,
			),
		[filtered],
	);
	const fresh = useMemo(() => filtered.filter((plugin) => !plugin.installed), [filtered]);
	const yours = useMemo(
		() => filtered.filter((plugin) => plugin.installed && (plugin.installedVersion === plugin.version || !plugin.installedVersion)),
		[filtered],
	);

	// Functions
	async function install(plugin: AvailablePlugin): Promise<void> {
		if (busyId) return;
		setBusyId(plugin.id);
		setError(null);
		try {
			if (isTauriRuntime()) await sourcesInstall(plugin.repoUrl, plugin.id);
			await queryClient.invalidateQueries({ queryKey: ["sources-available", mode] });
			onInstalled();
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.available.installError")));
		} finally {
			setBusyId(null);
		}
	}

	if (repoCount === 0) {
		return (
			<TabPlaceholder>
				{t("sources.available.noRepos")}{" "}
				<button type="button" className="font-medium text-foreground underline-offset-2 hover:underline" onClick={onAddRepository}>
					{t("sources.available.addRepo")}
				</button>
			</TabPlaceholder>
		);
	}

	if (!isTauriRuntime()) {
		return <TabPlaceholder>{t("sources.available.needsApp")}</TabPlaceholder>;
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
			{error && (
				<p role="alert" className="mb-3 text-[13px] text-destructive">
					{error}
				</p>
			)}
			{isLoading ? (
				<p className="text-[13.5px] text-muted-foreground">{t("sources.available.loading")}</p>
			) : filtered.length === 0 ? (
				<p className="rounded-2xl border border-dashed border-border px-6 py-10 text-center text-[13.5px] text-muted-foreground">
					{t("sources.available.empty")}
				</p>
			) : (
				<div className="space-y-6">
					{updates.length > 0 && <PluginGroup title={t("sources.available.updates")} plugins={updates} busyId={busyId} action="update" onAction={install} />}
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
	onAction: (plugin: AvailablePlugin) => void;
};

function PluginGroup({ title, plugins, busyId, action, onAction }: PluginGroupProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<section>
			<h3 className="mb-2 text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">{title}</h3>
			<ul className="divide-y divide-border/50 rounded-2xl border border-border/60">
				{plugins.map((plugin) => (
					<li key={`${plugin.repoUrl}:${plugin.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3">
						<div className="min-w-0 flex-1">
							<div className="flex flex-wrap items-center gap-2">
								<span className="truncate text-[14.5px] font-semibold">{plugin.name}</span>
								<span className="rounded-full px-2 py-0.5 text-[11px] text-muted-foreground ring-1 ring-border/80">{plugin.type}</span>
								{plugin.nsfw && (
									<span className="rounded-full px-2 py-0.5 text-[11px] text-amber-700 ring-1 ring-amber-500/30 dark:text-amber-400">18+</span>
								)}
							</div>
							<p className="mt-1 truncate text-[12.5px] text-muted-foreground">
								{plugin.repoName} · v{plugin.version}
								{plugin.installedVersion && plugin.installedVersion !== plugin.version ? ` · had v${plugin.installedVersion}` : ""}
								{plugin.lang ? ` · ${plugin.lang}` : ""}
							</p>
							{plugin.deprecated && <p className="mt-1 text-[12px] text-amber-700 dark:text-amber-400">{plugin.deprecated}</p>}
						</div>
						{action === "none" ? (
							<span className="text-[12.5px] text-muted-foreground">{t("sources.available.installed")}</span>
						) : (
							<Button
								type="button"
								size="sm"
								variant="outline"
								disabled={busyId !== null}
								className="rounded-full"
								onClick={(): void => onAction(plugin)}
							>
								{busyId === plugin.id
									? t("sources.available.installing")
									: action === "update"
										? t("sources.available.update")
										: t("sources.available.install")}
							</Button>
						)}
					</li>
				))}
			</ul>
		</section>
	);
}
