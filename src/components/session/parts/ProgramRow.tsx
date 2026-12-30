import { CaretRightIcon, type Icon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type ProgramRowProps = { icon: Icon; name: string; hint: string; title?: string; onPick: () => void };

/**
 * One program in the list of *Which player do you use?* and of the same question for manga.
 *
 * @example
 * ```tsx
 * <ProgramRow icon={FilmSlateIcon} name="VLC" hint="Goes on where you left it" onPick={use} />
 * ```
 */
export default function ProgramRow({ icon: RowIcon, name, hint, title, onPick }: ProgramRowProps): ReactNode {
	return (
		<li>
			<button
				type="button"
				title={title}
				onClick={onPick}
				className={cn(FOCUS_RING, "flex w-full items-center gap-3 rounded-[16px] px-3 py-2.5 text-left transition-colors hover:bg-foreground/6")}
			>
				<RowIcon aria-hidden weight="duotone" className="size-6 shrink-0 text-primary" />
				<span className="min-w-0 flex-1">
					<span className="block text-[15px] font-semibold">{name}</span>
					<span className="block text-[13px] text-muted-foreground">{hint}</span>
				</span>
				<CaretRightIcon aria-hidden weight="bold" className="size-3.5 shrink-0 text-muted-foreground" />
			</button>
		</li>
	);
}
