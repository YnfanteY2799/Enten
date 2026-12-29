import NumberStepper from "@/components/ui/settings/NumberStepper.tsx";
import useCountDraft from "../../utils/useCountDraft.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

const MOST = 999;

/**
 * How often it was watched or read again. Enten counts by itself when *Rewatching* gets to the end; this is for the times before.
 *
 * @example
 * ```tsx
 * <RepeatsField item={item} onSave={(repeats) => edits.change(item, { repeats })} />
 * ```
 */
export default function RepeatsField({ item, onSave }: { item: LibraryItem; onSave: (repeats: number) => void }): ReactNode {
	// Hooks
	const t = useT();
	const { value, setDraft, save } = useCountDraft(item.repeats, onSave);

	// Constants
	const label = t("library.editor.repeats", { mode: item.mode });

	return (
		<fieldset
			aria-label={label}
			className="m-0 flex min-w-0 flex-wrap items-center justify-between gap-3 border-0 p-0"
			onBlur={(event): void => {
				if (!event.currentTarget.contains(event.relatedTarget)) save();
			}}
		>
			<p aria-hidden className="text-[13.5px] font-semibold">
				{label}
			</p>
			<NumberStepper min={0} step={1} max={MOST} ariaLabel={label} value={value} onChange={setDraft} />
		</fieldset>
	);
}
