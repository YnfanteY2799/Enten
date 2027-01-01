import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import Chip from "@/components/ui/Chip.tsx";

import type { InstallEntry } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type InstallEntryRowProps = { entry: InstallEntry; checked: boolean; onToggle: () => void };

/**
 * One source of the file: what it is, what it may reach, and why it cannot be installed when it cannot.
 *
 * @example
 * ```tsx
 * <InstallEntryRow entry={entry} checked={picked.has(entry.id)} onToggle={() => toggle(entry.id)} />
 * ```
 */
export default function InstallEntryRow({ entry, checked, onToggle }: InstallEntryRowProps): ReactNode {
	// Hooks
	const t = useT();
	const { hide18 } = useSettingsSlice("security").value;

	// Constants
	const blocked = entry.blocked !== null;
	const facts = [
		t(`sources.file.mode.${entry.mode}`),
		entry.lang,
		entry.tier === 2 ? t("sources.file.tier2") : t("sources.file.tier1"),
		entry.version ? `v${entry.version}` : null,
	].filter(Boolean);

	return (
		<li className={cn("flex flex-col gap-1.5 px-4 py-3", blocked && "opacity-70")}>
			<div className="flex items-center gap-3">
				<Checkbox checked={checked && !blocked} disabled={blocked} label={entry.name || entry.id} onCheckedChange={onToggle} />
				<div className="ms-auto flex shrink-0 gap-1.5">
					{entry.nsfw && <Chip className="bg-foreground/6 text-foreground/75">18+</Chip>}
					{entry.installed && (
						<Chip className="bg-foreground/6 text-foreground/75">
							{entry.installedVersion ? t("sources.file.update", { version: entry.installedVersion }) : t("sources.file.here")}
						</Chip>
					)}
				</div>
			</div>
			<p className="ps-7 text-[12.5px] text-muted-foreground">{facts.join(" · ")}</p>
			{entry.hosts.length > 0 && (
				<p className="ps-7 text-[12.5px] break-words text-foreground/80">{t("sources.file.hosts", { hosts: entry.hosts.join(", ") })}</p>
			)}
			{entry.nsfw && !blocked && (
				<p className="ps-7 text-[12.5px] text-amber-700 dark:text-amber-400">{t(hide18 ? "sources.available.hide18" : "sources.available.notAllowed")}</p>
			)}
			{blocked && <p className="ps-7 text-[12.5px] font-medium text-amber-700 dark:text-amber-400">{t(`sources.file.blocked.${entry.blocked}`)}</p>}
		</li>
	);
}
