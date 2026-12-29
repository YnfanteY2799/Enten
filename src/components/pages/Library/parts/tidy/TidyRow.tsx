import { ArrowRightIcon, CheckSquareIcon, LockSimpleIcon, SquareIcon } from "@phosphor-icons/react";
import NamePath from "@/components/ui/cards/folder/NamePath.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { TidyFile } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type TidyRowProps = { file: TidyFile; ticked: boolean; disabled: boolean; onToggle: () => void };

/** The old name. Without its folders when those stay as they are: the new one says them. */
function oldName({ from, to }: TidyFile): string {
	const at = from.lastIndexOf("/") + 1;
	return from.slice(0, at) === to.slice(0, to.lastIndexOf("/") + 1) ? from.slice(at) : from;
}

/**
 * One line of *Tidy names*: how it is called, how it would be, and what goes with it. Pressing it ticks it.
 *
 * @example
 * ```tsx
 * <TidyRow file={file} ticked={isTicked(file, flipped)} disabled={busy} onToggle={toggle} />
 * ```
 */
export default function TidyRow({ file, ticked, disabled, onToggle }: TidyRowProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { fileId, from, to, locked, along, count } = file;
	const Box = locked ? LockSimpleIcon : ticked ? CheckSquareIcon : SquareIcon;
	const facts = [
		count > 1 && t("library.tidy.extras", { count }),
		along > 0 && t("library.tidy.along", { count: along }),
		locked && t(`library.tidy.${locked}`),
	].filter((fact) => typeof fact === "string");

	return (
		<li>
			<button
				type="button"
				data-tidy={fileId}
				onClick={onToggle}
				aria-pressed={ticked}
				aria-disabled={locked !== null || undefined}
				disabled={disabled && locked === null}
				aria-label={[t("library.tidy.row", { from, to }), ...facts].join(". ")}
				className={cn(
					FOCUS_RING,
					"flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left transition-colors disabled:pointer-events-none",
					locked ? "cursor-default" : "hover:bg-foreground/6",
				)}
			>
				<Box
					aria-hidden
					weight={ticked || locked ? "fill" : "regular"}
					className={cn("mt-px size-5 shrink-0", ticked ? "text-primary" : "text-muted-foreground")}
				/>
				<span className="min-w-0 flex-1">
					<span className="block font-mono text-[12px] leading-relaxed wrap-anywhere text-muted-foreground">{oldName(file).split("/").join(" / ")}</span>
					<span className="flex items-start gap-1.5">
						<ArrowRightIcon aria-hidden weight="bold" className="mt-1 size-3 shrink-0 text-muted-foreground" />
						<NamePath path={to} className="min-w-0" />
					</span>
					{facts.length > 0 && <span className="mt-0.5 block text-[12.5px] text-foreground/80">{facts.join(" · ")}</span>}
				</span>
			</button>
		</li>
	);
}
