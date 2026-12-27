import { breakablePath, cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import useDriveFacts from "@/utils/hooks/useDriveFacts.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useRef, type ReactNode } from "react";
import MoveFacts from "./MoveFacts.tsx";
import { m } from "motion/react";

import type { LibraryFolder } from "@/api/Library/index.ts";

type MoveQuestionProps = {
	/** The main folder of today. */
	from: LibraryFolder;
	/** The one that takes its place. */
	to: string;
	busy: boolean;
	/** The list has no place for one more folder. */
	full: boolean;
	/** Takes the focus when it opens. Not while the user types the path. */
	focus?: boolean;
	onAnswer: (old: "move" | "keep") => void;
	onCancel: () => void;
};

const PILL = cn(FOCUS_RING, "h-8 rounded-full px-4 text-[13px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-45");

/**
 * Asked when the main folder of the library changes (D-88): do its files move, or stay where they are? It says first how many they are, whether they fit
 * and how long that is. Settings and Setup ask the same.
 *
 * @example
 * ```tsx
 * <MoveQuestion focus from={main} to="E:\\Anime" busy={false} full={false} onAnswer={answer} onCancel={close} />
 * ```
 */
export default function MoveQuestion({ from, to, busy, full, focus = false, onAnswer, onCancel }: MoveQuestionProps): ReactNode {
	// Refs
	const cancelRef = useRef<HTMLButtonElement>(null);

	// Hooks
	const t = useT();
	const facts = useDriveFacts(from.path, to, from.bytes);

	// Constants
	const away = facts === null || facts === undefined;
	const title = t("library.move.title", { files: from.files, size: formatSizeBytes(from.bytes) });

	// Effects
	useEffect(() => {
		if (focus) cancelRef.current?.focus();
	}, [focus]);

	return (
		<m.div
			role="group"
			data-move-question
			aria-label={title}
			initial={{ opacity: 0, height: 0 }}
			animate={{ opacity: 1, height: "auto" }}
			transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
			onKeyDown={(event): void => {
				if (event.key === "Escape") onCancel();
			}}
			className="overflow-clip [overflow-clip-margin:4px]"
		>
			<p className="text-[14px] leading-snug font-semibold text-pretty">{title}</p>
			<p className="mt-1 mb-2 text-[12.5px] leading-snug wrap-anywhere text-muted-foreground">{t("library.move.to", { path: breakablePath(to) })}</p>
			<div className="max-w-[62ch]">
				<MoveFacts facts={facts} />
				<p className="mt-1.5 text-[12.5px] leading-relaxed text-pretty text-muted-foreground">
					{full ? t("library.move.keepFull") : t("library.move.keepHint")}
				</p>
			</div>
			<div className="mt-3 flex flex-wrap gap-2">
				<button
					type="button"
					data-move
					disabled={busy || away || !facts.fits || !from.online}
					onClick={(): void => onAnswer("move")}
					className={cn(PILL, "bg-foreground text-background hover:bg-foreground/85")}
				>
					{t("library.move.move")}
				</button>
				<button
					type="button"
					data-keep
					disabled={busy || away || full}
					onClick={(): void => onAnswer("keep")}
					className={cn(PILL, "border border-border hover:bg-foreground/5")}
				>
					{t("library.move.keep")}
				</button>
				<button type="button" ref={cancelRef} onClick={onCancel} className={cn(PILL, "text-muted-foreground hover:bg-foreground/5 hover:text-foreground")}>
					{t("library.move.cancel")}
				</button>
			</div>
		</m.div>
	);
}
