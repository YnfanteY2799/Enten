import { GROUPS, sectionKey, SECTIONS, type SectionKind } from "../utils/catalog.ts";
import { CheckIcon, LockSimpleIcon, PlusIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { HomeBlock } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type AddSectionProps = {
	mode: Mode;
	blocks: ReadonlyArray<HomeBlock>;
	onAdd: (kind: SectionKind) => void;
	/** Needed unless `missing`, where nothing is ticked. */
	onRemove?: (id: string) => void;
	/** Lists only what can be added now: not the ones on Home, nor the ones that wait for Sync. */
	missing?: boolean;
};

/**
 * Every section Enten has, as chips by where it gets its items. Pressing one adds it at the bottom; one already on Home is ticked, and
 * pressing it again takes it off. Kinds with a choice of their own (a genre, a source) add another one each time.
 *
 * @example
 * ```tsx
 * <AddSection mode="anime" blocks={board.blocks} onAdd={add} onRemove={board.remove} />
 * ```
 */
export default function AddSection({ mode, blocks, onAdd, onRemove, missing = false }: AddSectionProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const kinds = SECTIONS.filter(({ only }) => only === undefined || only === mode).filter(
		(kind) => !missing || (kind.group !== "trackers" && (kind.many || !blocks.some((block) => block.type === kind.type))),
	);

	return (
		<div className="flex flex-col gap-4">
			{GROUPS.filter((group) => kinds.some((kind) => kind.group === group)).map((group) => (
				<fieldset key={group} aria-label={t(`home.group.${group}`)} className="min-w-0">
					<p className="mb-2 text-[12.5px] text-muted-foreground">
						<b className="font-semibold text-foreground/90">{t(`home.group.${group}`)}</b> · {t(`home.group.${group}.say`)}
					</p>
					<div className="flex flex-wrap gap-1.5">
						{kinds
							.filter((kind) => kind.group === group)
							.map((kind) => {
								const locked = group === "trackers";
								const placed = kind.many ? undefined : blocks.find((block) => block.type === kind.type);
								const Sign = locked ? LockSimpleIcon : placed ? CheckIcon : PlusIcon;
								return (
									<button
										key={kind.type}
										type="button"
										disabled={locked}
										title={t(sectionKey("say", kind.type, mode))}
										aria-pressed={locked || kind.many ? undefined : placed !== undefined}
										onClick={(): void => (placed ? onRemove?.(placed.id) : onAdd(kind))}
										className={cn(
											FOCUS_RING,
											"inline-flex h-8.5 items-center gap-2 rounded-full border px-3 text-[13px] font-semibold transition-colors disabled:opacity-50",
											placed ? "border-primary/50 bg-primary/10" : "border-border enabled:hover:border-foreground/30 enabled:hover:bg-foreground/5",
										)}
									>
										<Sign aria-hidden weight="bold" className={cn("size-3", placed ? "text-primary" : "text-muted-foreground")} />
										{t(sectionKey("block", kind.type, mode))}
									</button>
								);
							})}
					</div>
				</fieldset>
			))}
		</div>
	);
}
