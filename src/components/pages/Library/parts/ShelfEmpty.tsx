import { removedOptions } from "@/api/Library/index.ts";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { ArrowCounterClockwiseIcon, CheckSquareIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery } from "@tanstack/react-query";
import AddFilesMenu from "./AddFilesMenu.tsx";
import { Link } from "react-router";

import type { ShelfTab } from "../utils/shelf.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type ShelfEmptyProps = {
	mode: Mode;
	tab: ShelfTab;
	/** The category that is open. Its *Choose series* goes to the whole shelf with *Select* on. */
	category?: { name: string; onChoose: () => void } | null;
	/** The library has nothing at all, whatever the tab. */
	bare: boolean;
	/** Set while the filter hides what the tab has. */
	onClear?: () => void;
};

const ACTION = cn(
	FOCUS_RING,
	"inline-flex h-10 items-center gap-2 rounded-full border border-border px-5 text-[13.5px] font-medium transition-colors hover:bg-foreground/5",
);

const FACES: Record<ShelfTab | "filtered" | "category", ReadonlyArray<string>> = {
	all: ["(・_・ヾ", "( ˘･з･)"],
	current: ["(｡•̀ᴗ-)✧", "(・∀・)ノ", "( •_•)>⌐■-■"],
	completed: ["(ง •̀_•́)ง", "ᕙ(⇀‸↼‶)ᕗ", "(•̀o•́)ง"],
	planning: ["(￣ω￣;)", "( ´-ω･)︻", "(・・ )?"],
	favorites: ["(♡˙︶˙♡)", "( ˘ ³˘)♥", "(｡♥‿♥｡)"],
	paused: ["(－_－) zzZ", "( ˘ω˘ )", "(´-ω-`)"],
	dropped: ["(・_・)", "( ´_ゝ`)", "(￣ー￣)"],
	category: ["(・∀・)つ□", "( ˘▽˘)っ□", "(つ✧ω✧)つ"],
	filtered: ["(⊙_⊙)?", "┐('～`;)┌", "(・・;)ゞ"],
};

/**
 * An empty shelf: Kaeru at his bookcase when the library has nothing, a face when only this tab or filter has nothing.
 *
 * @example
 * ```tsx
 * <ShelfEmpty mode="anime" tab="completed" bare={false} />
 * ```
 */
export default function ShelfEmpty({ mode, tab, category, bare, onClear }: ShelfEmptyProps): ReactNode {
	// Hooks
	const t = useT();
	const { data: removed } = useQuery({ ...removedOptions(mode), enabled: bare && isTauriRuntime() });

	if (bare) {
		return (
			<KaomojiEmpty
				key={mode}
				kind="library"
				mascot="shelving"
				line={t("library.empty.line")}
				hint={t("library.empty.hint", { mode })}
				action={
					<div className="flex flex-wrap justify-center gap-2">
						<Link to="/Search" className={ACTION}>
							<MagnifyingGlassIcon aria-hidden weight="bold" className="size-3.5" />
							{t("library.empty.search")}
						</Link>
						<AddFilesMenu className={ACTION} />
						{removed && removed.length > 0 && (
							<Link to="/Library?removed=1" className={ACTION}>
								<ArrowCounterClockwiseIcon aria-hidden weight="bold" className="size-3.5" />
								{t("library.removed.title")}
							</Link>
						)}
					</div>
				}
			/>
		);
	}

	const kind = onClear ? "filtered" : category ? "category" : tab;
	return (
		<KaomojiEmpty
			key={`${mode}-${kind}`}
			kind={`library-${kind}`}
			faces={FACES[kind]}
			line={t(`library.empty.${kind}`, { mode, name: category?.name ?? "" })}
			hint={kind === "all" ? undefined : t(`library.empty.${kind}.hint`, { mode })}
			action={
				onClear ? (
					<button type="button" onClick={onClear} className={ACTION}>
						{t("library.empty.clear")}
					</button>
				) : (
					category && (
						<button type="button" data-choose-series onClick={category.onChoose} className={ACTION}>
							<CheckSquareIcon aria-hidden weight="bold" className="size-3.5" />
							{t("library.empty.category.choose")}
						</button>
					)
				)
			}
		/>
	);
}
