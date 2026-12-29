import { playerDetectOptions, type PlayerKind } from "@/api/Player/index.ts";
import { tellsPosition } from "@/components/session/utils/players.ts";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { RING } from "../RoundButton.tsx";

import type { ReactNode } from "react";

/**
 * *Open in another player*: the same episode, from where it is now.
 *
 * @example
 * ```tsx
 * <ElsewherePanel onOpen={(kind) => void openIn(kind)} />
 * ```
 */
export default function ElsewherePanel({ onOpen }: { onOpen: (kind: PlayerKind) => void }): ReactNode {
	// Hooks
	const t = useT();
	const { data: found = [], isPending } = useQuery({ ...playerDetectOptions, enabled: isTauriRuntime() });

	// Constants
	const others = found.filter(({ kind }) => kind !== "enten");

	return (
		<>
			<p className="mt-0 mb-3 text-[12.5px] text-pretty text-white/70">
				{t(others.length === 0 && !isPending ? "watch.elsewhere.none" : "watch.elsewhere.about")}
			</p>
			<ul className="m-0 flex list-none flex-col gap-2 p-0">
				{others.map(({ kind, name }) => (
					<li key={kind}>
						<button
							type="button"
							onClick={(): void => onOpen(kind)}
							className={`${RING} flex w-full items-center gap-3 rounded-xl border border-white/15 px-3 py-2.5 text-left hover:bg-white/10`}
						>
							<ArrowSquareOutIcon aria-hidden className="size-5 shrink-0" />
							<span className="min-w-0">
								<span className="block font-medium">{name}</span>
								<span className="block text-[12.5px] text-white/70">{t(tellsPosition(kind) ? "player.follows" : "player.blind")}</span>
							</span>
						</button>
					</li>
				))}
			</ul>
		</>
	);
}
