import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { SCENE } from "../../utils/sticks.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Dialog } from "@base-ui/react/dialog";
import { LINK } from "../line/classes.ts";

import type { Time } from "../../utils/evening.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type PickNoneProps = {
	mode: Mode;
	time: number;
	/** The first longer time that something fits in. `null`: any. */
	next: Time;
	/** Something of what comes next is on this computer, only too long. */
	here: boolean;
	onTime: (time: Time) => void;
	onClose: () => void;
};

/** The box with nothing in it: no series fits in the time that was picked. Offers the next longer one. */
export default function PickNone({ mode, time, next, here, onTime, onClose }: PickNoneProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div data-pick-none className="absolute inset-0 select-none">
			<div aria-hidden className="absolute -inset-x-15 top-135 h-6.5 mask-[linear-gradient(90deg,#0000,#000_10%,#000_90%,#0000)]">
				<div className="lib-floor absolute inset-0" />
			</div>
			<div aria-hidden className="lib-tube absolute h-59 w-47.5 opacity-60" style={{ left: SCENE.home.x - 95, top: SCENE.home.y - 236 }} />
			<div className="absolute top-30 left-125 w-95">
				<div role="status">
					<Dialog.Title className="mb-2.5 font-heading text-[34px] leading-[1.15] font-bold text-balance">
						{t("library.pick.none", { time: t(`library.pick.time.${time as 20}`) })}
					</Dialog.Title>
					<Dialog.Description className="mb-5.5 text-[15px] text-muted-foreground">
						{t(here ? "library.pick.none.longer" : "library.pick.none.away", { mode })}
					</Dialog.Description>
				</div>
				<div className="flex flex-wrap items-center gap-4">
					<button
						type="button"
						data-pick-longer
						onClick={(): void => onTime(next)}
						className={cn(
							FOCUS_RING,
							"h-10 rounded-full bg-primary px-4.5 text-[14px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90",
						)}
					>
						{next === null ? t("library.pick.none.any") : t("library.pick.none.take", { time: t(`library.pick.time.${next}`) })}
					</button>
					<button type="button" onClick={onClose} className={LINK}>
						{t("library.pick.close")}
					</button>
				</div>
			</div>
		</div>
	);
}
