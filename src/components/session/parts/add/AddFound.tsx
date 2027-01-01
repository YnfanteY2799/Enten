import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import AddGroupCard from "./AddGroupCard.tsx";
import AddLeftOut from "./AddLeftOut.tsx";
import type useAdding from "./useAdding.ts";

import type { AddGroup, AddLook } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type AddFoundProps = { look: AddLook; adding: ReturnType<typeof useAdding> };

const LINK = `${FOCUS_RING} rounded-sm font-medium text-foreground underline decoration-foreground/40 underline-offset-4 hover:decoration-primary`;
const LIST = "m-0 list-none p-0";

/**
 * What was found in a drop, by series: the new ones, the ones that are in the library already, and what is left out.
 *
 * @example
 * ```tsx
 * <AddFound look={look} adding={adding} />
 * ```
 */
export default function AddFound({ look, adding }: AddFoundProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { mode, busy } = adding;
	const turned = mode === "manga" ? "anime" : "manga";
	const none = look.groups.length === 0;
	const fresh = look.groups.filter(({ inLibrary }) => !inLibrary);
	const here = look.groups.filter(({ inLibrary }) => inLibrary);

	// Functions
	const card = (group: AddGroup): ReactNode => (
		<AddGroupCard
			mode={mode}
			busy={busy}
			group={group}
			key={group.paths[0]}
			ticked={adding.isIn(group)}
			series={adding.seriesOf(group)}
			onToggle={(): void => adding.toggle(group)}
			onPick={(series): void => adding.pick(group, series)}
		/>
	);

	return (
		<>
			{look.otherMode > 0 && !none && (
				<p className="border-b border-border/60 px-3 py-3 text-[13.5px] text-pretty">
					{t("library.add.others", { count: look.otherMode, mode: turned })}{" "}
					<button type="button" data-add-turn disabled={busy} onClick={(): void => adding.setMode(turned)} className={LINK}>
						{t("library.add.turn", { mode: turned })}
					</button>
				</p>
			)}
			{fresh.length > 0 && <ul className={LIST}>{fresh.map(card)}</ul>}
			{here.length > 0 && (
				<section aria-label={t("library.add.here")} className="border-t border-border/60 pt-4 first:border-t-0">
					<h3 className="px-3 text-[14px] font-semibold">{t("library.add.here")}</h3>
					<p className="mt-0.5 px-3 text-[13px] text-pretty text-muted-foreground">{t("library.add.hereHint")}</p>
					<ul className={LIST}>{here.map(card)}</ul>
				</section>
			)}
			<AddLeftOut key={mode} look={look} alone={none} />
		</>
	);
}
