import { LIBRARY_SHOWS, roomFor, writesNative } from "../../utils/choices.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useId, type ReactNode } from "react";

import type { LibraryCard, LibraryLayout, LibraryShow } from "@/stores/settingsStore.ts";
import type { Mode } from "@/types/common.ts";

type CardShowPicksProps = {
	mode: Mode;
	look: LibraryCard;
	view: LibraryLayout;
	show: ReadonlyArray<LibraryShow>;
	/** `one`: what was pressed. */
	onChange: (show: ReadonlyArray<LibraryShow>, one: LibraryShow) => void;
};

const TOGGLE =
	"inline-flex h-8 cursor-pointer items-center rounded-full border px-3.5 text-[13px] font-medium transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default has-disabled:border-dashed has-disabled:opacity-50";

/**
 * What a card says. What its style has no room for is greyed out, and a line under it says why.
 *
 * @example
 * ```tsx
 * <CardShowPicks mode="anime" look="poster" view="grid" show={["next"]} onChange={setShow} />
 * ```
 */
export default function CardShowPicks({ mode, look, view, show, onChange }: CardShowPicksProps): ReactNode {
	// Hooks
	const t = useT();
	const id = useId();

	// Constants
	const room = roomFor(look, view);
	const on = new Set(show);
	const native = writesNative(look, view);
	const card = t(`library.card.${look}`);
	// Books have no badges.
	const shows = LIBRARY_SHOWS.filter((one) => one !== "marks" || mode === "anime");
	const cramped = shows.some((one) => !room.has(one) && !(one === "native" && native));
	const why = [cramped && t("library.cards.noRoom", { card, view }), native && t("library.cards.native", { card })].filter(Boolean);

	// Functions
	function toggle(one: LibraryShow): void {
		// In the order of the list, whatever the order they are pressed in.
		const next = LIBRARY_SHOWS.filter((other) => (other === one ? !on.has(one) : on.has(other)));
		onChange(next, one);
	}

	return (
		<fieldset className="m-0 min-w-0 border-0 border-b border-border/50 p-0 py-3.5" aria-describedby={why.length > 0 ? id : undefined}>
			<legend className="float-left mb-2.5 w-full text-[13.5px] font-medium">{t("library.cards.show")}</legend>
			<div className="clear-both flex flex-wrap gap-1.5">
				{shows.map((one) => {
					const fits = room.has(one);
					const checked = fits ? on.has(one) : one === "native" && native;
					return (
						<label
							key={one}
							data-card-show={one}
							className={cn(TOGGLE, checked ? "border-foreground bg-foreground text-background" : "border-border hover:bg-foreground/5")}
						>
							<input type="checkbox" checked={checked} disabled={!fits} onChange={(): void => toggle(one)} className="sr-only" />
							{t(`library.cards.show.${one}`, { mode })}
						</label>
					);
				})}
			</div>
			{why.length > 0 && (
				<p id={id} className="mt-2.5 text-[12px] leading-snug text-pretty text-muted-foreground">
					{why.join(" ")}
				</p>
			)}
		</fieldset>
	);
}
