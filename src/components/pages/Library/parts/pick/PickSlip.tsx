import { factsText, fitText, nextText, waitingText } from "../../utils/words.ts";
import { fitting, type Time } from "../../utils/evening.ts";
import { kanjiNumber } from "../../utils/sticks.ts";
import { isLatin, posterName } from "../../utils/face.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { m, useReducedMotion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { SLIP_AT } from "./useStickBox.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import { LINK } from "../line/classes.ts";
import GoOnButton from "../GoOnButton.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";

type PickSlipProps = {
	item: LibraryItem;
	/** The number on the stick, from 1. */
	number: number;
	/** How long the user has. The slip then says what fits. */
	time: Time;
	onBack: () => void;
	onClose: () => void;
};

/** The stick that came out, opened: the name on a paper slip beside its cover, and what to do with it. */
export default function PickSlip({ item, number, time, onBack, onClose }: PickSlipProps): ReactNode {
	// Refs
	const toldRef = useRef<HTMLDivElement>(null);

	// Hooks
	const words = useIntl();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const { t } = words;
	const name = posterName(item);
	const fit = time === null ? null : fitting(item, time);
	const size = Math.min(36, Math.floor(420 / Math.max(1, name.length * (isLatin(name) ? 0.58 : 1))));

	// Effects
	useEffect(() => toldRef.current?.querySelector<HTMLElement>("a, button")?.focus({ preventScroll: true }), []);

	return (
		<>
			<div aria-hidden className="absolute top-7.5 h-120 w-90" style={{ left: SLIP_AT.x - 85 }}>
				<m.div
					animate={{ opacity: 1, x: 0, rotate: 0 }}
					className="absolute top-19.5 left-35 h-81 w-54"
					initial={reduce ? false : { opacity: 0, x: -130, rotate: -7 }}
					transition={{ type: "spring", stiffness: 190, damping: 19, delay: 0.22 }}
				>
					<ShelfPicture item={item} className="size-full" />
				</m.div>
				<m.div
					animate={{ scaleX: 1 }}
					initial={reduce ? false : { scaleX: 0.06 }}
					transition={{ type: "spring", stiffness: 260, damping: 18 }}
					className="lib-slip absolute top-0 left-0 z-10 flex h-120 w-42.5 flex-row-reverse justify-center gap-3 px-3.5 py-6.5 font-heading font-bold shadow-[8px_0_18px_-10px_#000]"
				>
					<b
						lang="ja"
						style={{ fontSize: Math.max(13, size) }}
						className="max-h-full overflow-hidden leading-tight whitespace-nowrap [writing-mode:vertical-rl]"
					>
						{name}
					</b>
					<span lang="ja" className="text-[16px] text-[var(--lib-seal)] [writing-mode:vertical-rl]">
						{`第${kanjiNumber(number)}番`}
					</span>
				</m.div>
			</div>
			<div ref={toldRef} data-picked={item.seriesId} className="absolute top-30 left-125 w-95">
				<div role="status">
					<h2 className="mb-2.5 line-clamp-4 font-heading text-[34px] leading-[1.15] font-bold text-balance">{item.title}</h2>
					<p className="mb-5.5 text-[15px] text-muted-foreground">
						{[
							fit ? fitText(item, fit, t) : nextText(item, words),
							factsText(item, t),
							item.waiting > 0 ? waitingText(item.waiting, item.mode, t) : t("library.pick.away"),
						]
							.filter(Boolean)
							.join(" · ")}
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-4">
					<GoOnButton item={item} onGo={onClose} />
					<button type="button" onClick={onBack} className={LINK}>
						{t("library.pick.back")}
					</button>
					<button type="button" onClick={onClose} className={LINK}>
						{t("library.pick.close")}
					</button>
				</div>
			</div>
		</>
	);
}
