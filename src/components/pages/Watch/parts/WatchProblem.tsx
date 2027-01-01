import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FACES } from "../utils/words.ts";
import { RING } from "./RoundButton.tsx";

import type { ReactNode } from "react";

/**
 * Why the video does not play, with a way to try again and one to leave.
 *
 * @example
 * ```tsx
 * {problem && <WatchProblem line={problem} onAgain={again} onBack={back} />}
 * ```
 */
export default function WatchProblem({ line, onAgain, onBack }: { line: string; onAgain: () => void; onBack: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div role="alert" className="absolute inset-0 grid place-items-center px-6">
			<KaomojiEmpty
				kind="watch"
				faces={FACES}
				line={line}
				action={
					<div className="flex flex-wrap justify-center gap-2">
						<button type="button" onClick={onAgain} className={`${RING} h-10 rounded-full bg-white px-5 text-[14px] font-semibold text-black`}>
							{t("watch.again")}
						</button>
						<button
							type="button"
							onClick={onBack}
							className={`${RING} h-10 rounded-full border border-white/25 px-5 text-[14px] font-medium hover:bg-white/10`}
						>
							{t("watch.back")}
						</button>
					</div>
				}
			/>
		</div>
	);
}
