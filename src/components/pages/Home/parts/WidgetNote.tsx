import { NOTE_MAX } from "../utils/catalog.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import useBoard from "../utils/useBoard.ts";
import WidgetCard from "./WidgetCard.tsx";

import type { HomeBlock } from "@/api/Home/index.ts";

/** Written down this long after the last key, so closing Enten in the middle of a note loses little. */
const SETTLE_MS = 800;

/** Ruled paper: a line under every line of text. */
const PAPER =
	"min-h-28 w-full flex-1 resize-none bg-[repeating-linear-gradient(transparent_0_27px,var(--border)_27px_28px)] bg-local font-heading text-[15px] leading-7 text-foreground";

/**
 * A note to yourself, written right on Home and saved as you pause and when you leave it. While Home is being arranged it is only shown.
 *
 * @example
 * ```tsx
 * <WidgetNote block={block} quiet={false} />
 * ```
 */
export default function WidgetNote({ block, quiet }: { block: HomeBlock; quiet: boolean }): ReactNode {
	// State
	const [draft, setDraft] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const { update } = useBoard(block.mode);

	// Constants
	const saved = block.config.note ?? "";

	// Functions
	const save = useEffectEvent((): void => {
		if (draft !== null && draft !== saved) update(block.id, { note: draft.trim() === "" ? undefined : draft });
	});

	// Effects
	useEffect(() => {
		if (draft === null) return;
		const timer = window.setTimeout(() => save(), SETTLE_MS);
		return (): void => window.clearTimeout(timer);
	}, [draft]);

	return (
		<WidgetCard block={block}>
			{quiet ? (
				<p className={`${PAPER} m-0 overflow-hidden whitespace-pre-wrap ${saved ? "" : "text-muted-foreground"}`}>{saved || t("home.widget.note.empty")}</p>
			) : (
				<textarea
					maxLength={NOTE_MAX}
					value={draft ?? saved}
					aria-label={t("home.widget.note.field")}
					placeholder={t("home.widget.note.empty")}
					onChange={(event): void => setDraft(event.target.value)}
					onBlur={(): void => {
						if (draft !== null && draft !== saved) update(block.id, { note: draft.trim() === "" ? undefined : draft });
						setDraft(null);
					}}
					className={`${PAPER} rounded-sm outline-none placeholder:text-muted-foreground focus-visible:bg-foreground/[0.03]`}
				/>
			)}
		</WidgetCard>
	);
}
