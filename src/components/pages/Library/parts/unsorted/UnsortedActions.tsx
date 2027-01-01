import { CaretDownIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import LeaveButton from "./LeaveButton.tsx";
import { PILL } from "./classes.ts";

import type { UnsortedGroup } from "../../utils/unsorted.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { ReactNode } from "react";

type UnsortedActionsProps = {
	/** What the files call it. */
	name: string;
	group: UnsortedGroup;
	/** The series it most likely is. */
	first: SeriesCard | undefined;
	open: boolean;
	busy: boolean;
	onOpen: (group: UnsortedGroup) => void;
	onPick: (group: UnsortedGroup, series: SeriesCard) => void;
	onLeave: (group: UnsortedGroup) => void;
};

/**
 * The buttons of a name on the page of *Unsorted*: agree with the guess, or open the row for another one.
 *
 * @example
 * ```tsx
 * <UnsortedActions name={name} group={group} first={first} open={open} busy={busy} onOpen={open} onPick={pick} onLeave={leave} />
 * ```
 */
export default function UnsortedActions({ name, group, first, open, busy, onOpen, onPick, onLeave }: UnsortedActionsProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			{first && (
				<button
					type="button"
					data-take
					disabled={busy}
					onClick={(): void => onPick(group, first)}
					aria-label={t("library.unsorted.take.label", { name, series: first.title })}
					className={cn(PILL, "bg-primary text-primary-foreground hover:bg-primary/90")}
				>
					{t(busy ? "library.unsorted.saving" : "library.unsorted.take")}
				</button>
			)}
			{/* Without a suggestion it is often no series at all, so it is in sight. */}
			{!first && <LeaveButton name={name} busy={busy} onLeave={(): void => onLeave(group)} />}
			<button
				type="button"
				data-other
				disabled={busy}
				aria-expanded={open}
				onClick={(): void => onOpen(group)}
				aria-label={t("library.unsorted.other.label", { name })}
				className={cn(PILL, first ? "border border-border/70 hover:bg-foreground/6" : "bg-primary text-primary-foreground hover:bg-primary/90")}
			>
				{t(first ? "library.unsorted.other" : "library.unsorted.pick")}
				<CaretDownIcon
					aria-hidden
					weight="bold"
					className={cn("size-3.5 transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")}
				/>
			</button>
		</>
	);
}
