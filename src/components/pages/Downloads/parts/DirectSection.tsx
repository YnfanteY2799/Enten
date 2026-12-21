import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import { LinkSimpleIcon, PauseCircleIcon, PlusIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useId, type ReactNode } from "react";
import RemoveDialog from "./RemoveDialog.tsx";
import { fullTitle } from "../utils/queueOrder.ts";
import { isHeld } from "../utils/index.ts";
import DirectRow from "./DirectRow.tsx";

import type { DirectCommands } from "../utils/useDirectCommands.ts";
import type { DirectQueue } from "../utils/useDirectQueue.ts";

type DirectSectionProps = { queue: DirectQueue; commands: DirectCommands; onAdd: () => void };

/**
 * Files that come straight from a host over HTTPS, next to the torrents (F64).
 *
 * Why it also shows when it is empty: nothing else on the page says that a plain link works here.
 *
 * @example
 * ```tsx
 * <DirectSection queue={direct} commands={commands} onAdd={openAddDialog} />
 * ```
 */
export default function DirectSection({ queue, commands, onAdd }: DirectSectionProps): ReactNode {
	// Hooks
	const t = useT();
	const titleId = useId();
	const { value: limits } = useSettingsSlice("directSources");

	// Constants
	const { rows, hold, stats, names, ahead } = queue;
	const { removing } = commands;
	const waits = hold !== null && rows.some((row) => row.state === "queued");

	return (
		<Tooltip.Provider delay={300} side="top" sideOffset={8} preset="snappy">
			<section aria-labelledby={titleId} className="@container min-w-0">
				<header className="flex items-start justify-between gap-4 px-2.5">
					<div className="min-w-0">
						<h2 id={titleId} className="flex items-baseline gap-2 font-heading text-[22px] leading-tight font-bold tracking-tight">
							{t("downloads.tab.direct")}
							<span aria-hidden lang="ja" className="text-[15px] font-medium text-primary">
								直接
							</span>
						</h2>
						<p className="mt-1.5 max-w-[60ch] text-[13px] leading-relaxed text-pretty text-muted-foreground">{t("downloads.direct.body")}</p>
					</div>
					{rows.length > 0 && (
						<Button type="button" variant="outline" className="h-8 shrink-0 rounded-full bg-transparent px-3 text-[12.5px]" onClick={onAdd}>
							<PlusIcon weight="bold" className="size-3.5" />
							{t("downloads.direct.add")}
						</Button>
					)}
				</header>
				{waits && (
					<p className="mx-2.5 mt-3 flex items-center gap-2 rounded-xl bg-foreground/5 px-3 py-2 text-[12.5px] text-foreground/80">
						<PauseCircleIcon aria-hidden weight="fill" className="size-4 shrink-0 opacity-70" />
						{t(`downloads.direct.hold.${hold}`)}
					</p>
				)}
				<FormError className="mx-2.5 mt-3">{commands.error}</FormError>
				{rows.length === 0 ? (
					<div className="mx-2.5 mt-4 flex items-center gap-3.5 rounded-2xl border border-dashed border-border p-4">
						<span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-foreground/6 text-foreground/70">
							<LinkSimpleIcon weight="bold" className="size-4" />
						</span>
						<p className="min-w-0 flex-1 text-[13px] leading-snug text-foreground/80">{t("downloads.direct.empty")}</p>
						<Button type="button" variant="outline" className="h-8 shrink-0 rounded-full bg-transparent px-3.5 text-[12.5px]" onClick={onAdd}>
							{t("downloads.direct.add")}
						</Button>
					</div>
				) : (
					<ul className="m-0 mt-2 list-none p-0">
						{rows.map((transfer) => (
							<li key={transfer.id}>
								<DirectRow
									transfer={transfer}
									held={hold !== null}
									commands={commands}
									perHost={limits.perHost}
									stats={stats[transfer.id]}
									ahead={ahead[transfer.id]}
									name={names[transfer.name]}
								/>
							</li>
						))}
					</ul>
				)}
				<RemoveDialog
					onRemove={(id, deleteFile): void => commands.remove(id, deleteFile, removing ? fullTitle(names[removing.name], removing.name) : "")}
					onClose={(): void => commands.askRemove(null)}
					target={
						removing && {
							id: removing.id,
							held: isHeld(removing, removing.state),
							name: fullTitle(names[removing.name], removing.name),
							partial: removing.state !== "completed" && !isHeld(removing, removing.state),
						}
					}
				/>
			</section>
		</Tooltip.Provider>
	);
}
