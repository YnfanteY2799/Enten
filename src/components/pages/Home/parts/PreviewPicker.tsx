import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { XIcon } from "@phosphor-icons/react";
import AddSection from "./AddSection.tsx";

import type { SectionKind } from "../utils/catalog.ts";
import type { KeyboardEvent, ReactNode, RefObject } from "react";
import type { HomeBlock } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";

type PreviewPickerProps = {
	ref: RefObject<HTMLDivElement | null>;
	open: boolean;
	mode: Mode;
	blocks: ReadonlyArray<HomeBlock>;
	onAdd: (kind: SectionKind) => void;
	onClose: () => void;
};

/**
 * The list of sections over the foot of the live preview, to add one right where + was pressed. Escape closes it.
 *
 * @example
 * ```tsx
 * <PreviewPicker ref={pickerRef} open={picking !== null} mode="anime" blocks={blocks} onAdd={addHere} onClose={closeGap} />
 * ```
 */
export default function PreviewPicker({ ref, open, mode, blocks, onAdd, onClose }: PreviewPickerProps): ReactNode {
	// Hooks
	const t = useT();
	const reduced = Boolean(useReducedMotion());

	// Functions
	function onPickerKey(event: KeyboardEvent): void {
		if (event.key !== "Escape") return;
		event.stopPropagation();
		onClose();
	}

	return (
		<AnimatePresence>
			{open && (
				<m.div
					ref={ref}
					role="dialog"
					aria-label={t("home.preview.addHere")}
					onKeyDown={onPickerKey}
					initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24 }}
					animate={{ opacity: 1, y: 0 }}
					exit={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
					transition={{ duration: 0.2, ease: "easeOut" }}
					className="absolute inset-x-2 bottom-2 z-40 flex max-h-[62%] flex-col rounded-[20px] border border-border bg-card shadow-[0_-18px_40px_-24px_rgb(0_0_0/0.8)]"
				>
					<div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
						<h3 className="text-[14px] font-semibold">{t("home.preview.addHere")}</h3>
						<button
							type="button"
							title={t("home.preview.closeAdd")}
							aria-label={t("home.preview.closeAdd")}
							onClick={onClose}
							className={cn(FOCUS_RING, "grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-foreground/8 hover:text-foreground")}
						>
							<XIcon aria-hidden weight="bold" className="size-3.5" />
						</button>
					</div>
					<div className="overflow-y-auto overscroll-contain px-4 pb-4">
						<AddSection missing mode={mode} blocks={blocks} onAdd={onAdd} />
					</div>
				</m.div>
			)}
		</AnimatePresence>
	);
}
