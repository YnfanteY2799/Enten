import NumberStepper from "@/components/ui/settings/NumberStepper.tsx";
import useCountDraft from "../../utils/useCountDraft.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useId, type ReactNode } from "react";

import type { LibraryItem } from "@/api/Library/index.ts";

/** As `units_set_done` takes it, for a series whose length nobody knows. */
export const MOST_UNITS = 5000;

/**
 * How many episodes, chapters or volumes are watched or read, up or down. It is one change once the pressing stops or the field is left, so
 * Undo goes back to where it started.
 *
 * @example
 * ```tsx
 * <DoneField item={item} onSave={(done) => edits.setDone(item, done)} />
 * ```
 */
export default function DoneField({ item, onSave }: { item: LibraryItem; onSave: (done: number) => void }): ReactNode {
	// Hooks
	const t = useT();
	const id = useId();
	const { value, setDraft, save } = useCountDraft(item.done, onSave);

	// Constants
	const { done, totalUnits, mode, next } = item;
	const kind = mode === "anime" ? "episode" : next?.kind === "volume" ? "volume" : "chapter";
	const label = t(`library.editor.done.${kind}`);

	return (
		<fieldset
			aria-labelledby={id}
			className="m-0 flex min-w-0 flex-wrap items-center justify-between gap-3 border-0 p-0"
			onBlur={(event): void => {
				if (!event.currentTarget.contains(event.relatedTarget)) save();
			}}
		>
			<p id={id} className="text-[13.5px] font-semibold">
				{label}
			</p>
			<div className="flex items-center gap-2.5">
				<NumberStepper min={0} step={1} ariaLabel={label} value={value} max={Math.max(done, totalUnits ?? MOST_UNITS)} onChange={setDraft} />
				{totalUnits !== null && <span className="text-[13.5px] text-muted-foreground tabular-nums">{t("library.editor.done.of", { count: totalUnits })}</span>}
			</div>
		</fieldset>
	);
}
