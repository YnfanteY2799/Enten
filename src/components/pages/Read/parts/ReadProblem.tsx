import { RING } from "@/components/pages/Watch/parts/RoundButton.tsx";
import { readProblem } from "@/components/session/utils/useRead.ts";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SittingProblem } from "../utils/useSitting.ts";
import type { BookActions } from "../utils/useBook.ts";
import type { ReactNode } from "react";

const FACES = ["(・_・?)", "(｡•́︿•̀｡)", "┐(￣ヘ￣)┌"];

type ReadProblemProps = { problem: SittingProblem; actions: BookActions; onAgain: () => void };

/**
 * What stopped a book from opening, and what one can do about it. A kind of file that Enten does not read opens in the other program.
 *
 * @example
 * ```tsx
 * {problem && <ReadProblem problem={problem} actions={actions} onAgain={again} />}
 * ```
 */
export default function ReadProblem({ problem, actions, onAgain }: ReadProblemProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { fileId, outside, back, openOutside } = actions;
	const foreign = problem.code === "reader_kind" && fileId !== null;

	return (
		<div role="alert" className="absolute inset-0 grid place-items-center bg-black px-6">
			<KaomojiEmpty
				kind="read"
				faces={FACES}
				line={foreign ? t("reader.error.reader_kind") : readProblem(problem.cause, t)}
				action={
					<div className="flex flex-wrap justify-center gap-2">
						<button
							type="button"
							onClick={foreign ? openOutside : onAgain}
							className={`${RING} h-10 rounded-full bg-white px-5 text-[14px] font-semibold text-black`}
						>
							{foreign ? outside : t("watch.again")}
						</button>
						<button type="button" onClick={back} className={`${RING} h-10 rounded-full border border-white/25 px-5 text-[14px] font-medium hover:bg-white/10`}>
							{t("reader.back")}
						</button>
					</div>
				}
			/>
		</div>
	);
}
