import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { TIMES, type Time } from "../../utils/evening.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/** *How long do you have?* (D-87), over the box of sticks. */
export default function PickTime({ time, onTime }: { time: Time; onTime: (time: Time) => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div data-pick-time className="absolute top-6 left-125 w-95">
			<p id="pick-time" className="mb-2 text-[13.5px] font-semibold">
				{t("library.pick.time")}
			</p>
			<Segmented
				value={String(time)}
				aria-labelledby="pick-time"
				options={TIMES.map((one) => ({ value: String(one), label: t(`library.pick.time.${one ?? "any"}`) }))}
				onValueChange={(value): void => onTime(TIMES.find((one) => String(one) === value) ?? null)}
			/>
		</div>
	);
}
