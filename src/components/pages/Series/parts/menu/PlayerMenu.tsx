import { MENU_ITEM, SubMenu } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { playerName } from "@/components/session/utils/players.ts";
import { CheckIcon, PlayIcon } from "@phosphor-icons/react";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { seriesSetPlayer, type PlayerFound, type PlayerKind } from "@/api/Player/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { Menu } from "@base-ui/react/menu";

import type { SeriesDetail } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type PlayerMenuProps = {
	detail: SeriesDetail;
	/** The player everything else opens in. */
	usual: PlayerKind | "none";
	/** The players of this computer. */
	found: ReadonlyArray<PlayerFound>;
};

/** The choice for "the usual one". */
const USUAL = "usual";

/**
 * *Open with*: the player this series opens in (F124). Nothing when there is only the usual one.
 *
 * @example
 * ```tsx
 * <PlayerMenu detail={detail} usual="enten" found={found} />
 * ```
 */
export default function PlayerMenu({ detail, usual, found }: PlayerMenuProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { player, series } = detail;
	const others = found.filter(({ kind }) => kind !== usual);

	// Functions
	function openWith(choice: string): void {
		const kind = found.find((one) => one.kind === choice)?.kind ?? null;
		if (series.seriesId === null || series.seriesId === undefined) return;
		void seriesSetPlayer(series.seriesId, kind).catch((cause: unknown) =>
			showToast({ key: "player", tone: "error", text: ipcMessage(cause, t("undo.failed")) }),
		);
	}

	if (usual === "none" || (others.length === 0 && player === null)) return null;
	return (
		<SubMenu icon={PlayIcon} label={t("series.more.openWith")}>
			<Menu.RadioGroup aria-label={t("series.openWith")} value={player ?? USUAL} onValueChange={openWith}>
				{[USUAL, ...others.map(({ kind }) => kind)].map((choice) => (
					<Menu.RadioItem key={choice} value={choice} closeOnClick className={MENU_ITEM}>
						<span className="grid size-4 shrink-0 place-items-center">
							<Menu.RadioItemIndicator>
								<CheckIcon aria-hidden weight="bold" className="size-3.5 text-primary" />
							</Menu.RadioItemIndicator>
						</span>
						{choice === USUAL ? t("series.openWith.usual", { player: playerName(usual, t) }) : (found.find(({ kind }) => kind === choice)?.name ?? choice)}
					</Menu.RadioItem>
				))}
			</Menu.RadioGroup>
		</SubMenu>
	);
}
