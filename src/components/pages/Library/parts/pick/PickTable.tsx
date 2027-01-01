import { kanjiNumber, makeBox } from "../../utils/sticks.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import useStickBox from "./useStickBox.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { Dialog } from "@base-ui/react/dialog";
import { cn } from "@/utils/functions/helpers.ts";
import { LINK } from "../line/classes.ts";
import PickSlip from "./PickSlip.tsx";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Time } from "../../utils/evening.ts";
import type { Mode } from "@/types/common.ts";

type PickTableProps = {
	mode: Mode;
	/** One series for each stick in the box. */
	sticks: ReadonlyArray<LibraryItem>;
	/** How many the box was filled from. */
	from: number;
	/** What the box was filled for. */
	time: Time;
	/** The scene is drawn this much smaller, to fit the window. */
	scale: number;
	/** This series came out. */
	onTaken: (seriesId: number) => void;
	onBack: () => void;
	onClose: () => void;
};

/** One round with the box of sticks. A new round is a new one of these. */
export default function PickTable({ mode, sticks, from, time, scale, onTaken, onBack, onClose }: PickTableProps): ReactNode {
	// Refs
	const shakeRef = useRef<HTMLButtonElement>(null);

	// State
	/** The stick Tab lands on. The others are reached with the arrows. */
	const [stop, setStop] = useState<number>(0);
	/** How long each stick is. The simulation measures them the same way. */
	const [lengths] = useState<ReadonlyArray<number>>(() => makeBox(sticks.length).sticks.map(({ length }) => length));

	// Hooks
	const t = useT();
	const { phase, taken, sceneRef, sinkRef, urnRef, shadeRef, freeRef, shake, pull, grab, drag, letGo } = useStickBox({ count: sticks.length, scale, onTold });

	// Constants
	const middle = (sticks.length - 1) / 2;
	const picked = taken === null ? undefined : sticks[taken];
	const busy = phase === "shaking" || phase === "out";

	// Effects
	useEffect(() => {
		// Whoever goes through the times with the arrows stays there.
		if (!document.activeElement?.closest("[data-pick-time]")) shakeRef.current?.focus({ preventScroll: true });
	}, []);

	// Functions
	function onTold(index: number): void {
		const item = sticks[index];
		if (item) onTaken(item.seriesId);
	}

	function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
		const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
		if (step === 0) return;
		event.preventDefault();
		const next = (stop + step + sticks.length) % sticks.length;
		setStop(next);
		urnRef.current?.querySelectorAll<HTMLElement>("[data-stick]")[next]?.focus();
	}

	return (
		<div ref={sceneRef} data-pick-scene={phase} className="absolute inset-0 select-none">
			<div aria-hidden className="absolute -inset-x-15 top-135 h-6.5 mask-[linear-gradient(90deg,#0000,#000_10%,#000_90%,#0000)]">
				<div className="lib-floor absolute inset-0" />
			</div>
			{picked && taken !== null ? (
				<PickSlip time={time} item={picked} number={taken + 1} onBack={onBack} onClose={onClose} />
			) : (
				<>
					<div ref={sinkRef}>
						<div ref={shadeRef} aria-hidden className="absolute top-0 -left-26.25 h-3 w-52.5 bg-[radial-gradient(closest-side,#000,#0000)]" />
						<fieldset
							ref={urnRef}
							onPointerUp={letGo}
							onPointerDown={grab}
							onPointerMove={drag}
							onKeyDown={onKeyDown}
							onPointerCancel={letGo}
							aria-label={t("library.pick.sticks")}
							className="absolute top-0 left-0 m-0 size-0 min-w-0 cursor-grab touch-none border-0 p-0 active:cursor-grabbing"
						>
							{sticks.map((item, index) => (
								<button
									key={item.seriesId}
									type="button"
									data-stick
									disabled={busy}
									tabIndex={index === stop ? 0 : -1}
									onClick={(): void => pull(index)}
									onFocus={(): void => setStop(index)}
									aria-label={t("library.pick.stick", { n: index + 1 })}
									style={{ height: lengths[index], zIndex: 10 - Math.round(Math.abs(index - middle) / 2) }}
									className={cn(FOCUS_RING, "lib-stick cursor-pointer")}
								>
									<span lang="ja" aria-hidden>
										{kanjiNumber(index + 1)}
									</span>
								</button>
							))}
							<div className="lib-tube absolute bottom-0 -left-23.75 z-20 grid h-59 w-47.5 place-items-center">
								<b
									lang="ja"
									aria-hidden
									className="grid h-28 w-18.5 place-items-center bg-[#f4ebd8] font-heading text-[50px] text-[var(--lib-seal)] shadow-[inset_0_0_0_3px_#f4ebd8,inset_0_0_0_5px_var(--lib-seal)]"
								>
									籤
								</b>
							</div>
						</fieldset>
					</div>
					<div className="absolute top-30 left-125 w-95">
						<Dialog.Title className="mb-2.5 font-heading text-[34px] leading-[1.15] font-bold text-balance">{t(`library.pick.title.${phase}`)}</Dialog.Title>
						<Dialog.Description className="mb-5.5 text-[15px] text-muted-foreground">
							{phase === "out"
								? t("library.pick.out")
								: t(from > sticks.length ? "library.pick.some" : "library.pick.body", {
										mode,
										count: from,
										sticks: sticks.length,
										fits: time === null ? "no" : "yes",
									})}
						</Dialog.Description>
						<div className="flex flex-wrap items-center gap-4">
							<button
								type="button"
								ref={shakeRef}
								disabled={busy}
								onClick={shake}
								className={cn(
									FOCUS_RING,
									"h-10 rounded-full bg-primary px-4.5 text-[14px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-45",
								)}
							>
								{t("library.pick.shake")}
							</button>
							<button type="button" onClick={onClose} className={LINK}>
								{t("library.pick.close")}
							</button>
						</div>
					</div>
				</>
			)}
			<span ref={freeRef} aria-hidden data-free="true" className="lib-stick invisible z-30">
				<span lang="ja" />
			</span>
		</div>
	);
}
