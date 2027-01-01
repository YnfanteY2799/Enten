import Fold from "@/components/pages/Search/parts/Fold.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { CaretDownIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { FOLD } from "@/components/pages/Search/utils/motion.ts";
import { nameOf } from "./addWords.ts";

import type { AddLook } from "@/api/Library/index.ts";

/** In this order. Anything else is the last one. */
const REASONS: ReadonlyArray<string> = ["type_mismatch", "no_permission", "file_missing", "own", "no_video", "other_mode", "not_media"];

/**
 * What of a drop does not go in, by why. Closed while something else does.
 *
 * @example
 * ```tsx
 * <AddLeftOut look={look} alone={false} />
 * ```
 */
export default function AddLeftOut({ look: { refused, refusedCount }, alone }: { look: AddLook; alone: boolean }): ReactNode {
	// Refs
	const sectionRef = useRef<HTMLElement>(null);

	// State
	/** `null`: nobody opened or closed it yet. */
	const [turned, setTurned] = useState<boolean | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const open = turned ?? alone;
	const groups = [...REASONS, "other"]
		.map((reason) => ({ reason, files: refused.filter((one) => (reason === "other" ? !REASONS.includes(one.reason) : one.reason === reason)) }))
		.filter(({ files }) => files.length > 0);

	// Effects
	useEffect(() => {
		if (!open || alone) return;
		// It opens below the edge of the list.
		const opened = window.setTimeout(() => sectionRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), FOLD.duration * 1000);
		return (): void => window.clearTimeout(opened);
	}, [open, alone]);

	if (refusedCount === 0) return null;

	return (
		<section ref={sectionRef} data-add-out className="border-t border-border/60 first:border-t-0">
			<button
				type="button"
				aria-expanded={open}
				onClick={(): void => setTurned(!open)}
				className={cn(
					FOCUS_RING,
					"flex w-full items-center gap-2 rounded-xl px-3 py-3 text-left text-[13.5px] font-medium transition-colors hover:bg-foreground/5",
				)}
			>
				<span className="min-w-0 flex-1 tabular-nums">{t("library.add.out", { count: refusedCount })}</span>
				<CaretDownIcon
					aria-hidden
					weight="bold"
					className={cn("size-3.5 text-muted-foreground transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")}
				/>
			</button>
			<Fold open={open}>
				<div className="flex flex-col gap-3 px-3 pb-4">
					{groups.map(({ reason, files }) => (
						<div key={reason}>
							<h4 className="text-[13px] font-semibold">{t(`library.add.out.${reason}`)}</h4>
							<ul className="m-0 mt-0.5 list-none p-0 text-[12.5px] leading-relaxed text-muted-foreground">
								{files.map(({ path }) => (
									<li key={path} title={path} className="truncate">
										{nameOf(path)}
									</li>
								))}
							</ul>
						</div>
					))}
					{refusedCount > refused.length && (
						<p className="text-[12.5px] text-muted-foreground">{t("library.unsorted.more", { count: refusedCount - refused.length })}</p>
					)}
				</div>
			</Fold>
		</section>
	);
}
