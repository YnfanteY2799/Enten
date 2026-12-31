import { bytesOf, calledOf, filesOf, folderOf, idOf, type UnsortedGroup } from "../../utils/unsorted.ts";
import { ArrowCounterClockwiseIcon, CaretDownIcon } from "@phosphor-icons/react";
import Fold from "@/components/pages/Search/parts/Fold.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useId, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

type LeftOutProps = {
	/** By name. Nothing shows without any. */
	groups: ReadonlyArray<UnsortedGroup>;
	onBack: (groups: ReadonlyArray<UnsortedGroup>) => void;
};

const BACK = `${FOCUS_RING} inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-border/70 px-4 text-[13.5px] font-medium whitespace-nowrap transition-colors hover:bg-foreground/6`;

/**
 * The names the user said are no series, folded at the foot of *Unsorted*, each with a way back. They are asked about again then.
 *
 * @example
 * ```tsx
 * <LeftOut groups={leftOut} onBack={putBack} />
 * ```
 */
export default function LeftOut({ groups, onBack }: LeftOutProps): ReactNode {
	// State
	const [open, setOpen] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const id = useId();

	if (groups.length === 0) return null;
	return (
		<section data-left-out aria-labelledby={id} className="mt-10 border-t border-border/60 pt-3">
			<div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2">
				<h2 id={id} className="mr-auto text-[15px] font-semibold">
					<button
						type="button"
						aria-expanded={open}
						onClick={(): void => setOpen(!open)}
						className={cn(FOCUS_RING, "-ml-2 inline-flex h-10 items-center gap-2.5 rounded-xl px-2 transition-colors hover:bg-foreground/5")}
					>
						{t("library.unsorted.leave")}
						<span className="text-[13.5px] font-normal text-muted-foreground tabular-nums">
							{t("library.add.files", { count: filesOf(groups) })} · {formatSizeBytes(bytesOf(groups))}
						</span>
						<CaretDownIcon
							aria-hidden
							weight="bold"
							className={cn("size-3.5 text-muted-foreground transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")}
						/>
					</button>
				</h2>
				{open && groups.length > 1 && (
					<button type="button" data-back-all onClick={(): void => onBack(groups)} className={BACK}>
						{t("library.unsorted.backAll")}
					</button>
				)}
			</div>
			<Fold open={open}>
				<p className="pb-2 text-[13.5px] text-muted-foreground">{t("library.unsorted.left.hint")}</p>
				<ul className="m-0 list-none p-0">
					{groups.map((group) => {
						const name = calledOf(group, t);
						const [first] = group.files;
						const facts = [t("library.add.files", { count: group.files.length }), formatSizeBytes(bytesOf([group])), first && folderOf(first.file.path)];
						return (
							<li key={idOf(group)} data-left={group.title} className="flex items-center gap-4 border-b border-border/50 py-3 last:border-0">
								<span className="min-w-0 flex-1">
									<span className="block truncate text-[14.5px] font-medium">{name}</span>
									<span title={first?.file.path} className="block truncate text-[13px] text-muted-foreground tabular-nums">
										{facts.filter(Boolean).join(" · ")}
									</span>
								</span>
								<button type="button" data-back onClick={(): void => onBack([group])} aria-label={t("library.unsorted.back.label", { name })} className={BACK}>
									<ArrowCounterClockwiseIcon aria-hidden weight="bold" className="size-4" />
									{t("library.unsorted.back")}
								</button>
							</li>
						);
					})}
				</ul>
			</Fold>
		</section>
	);
}
