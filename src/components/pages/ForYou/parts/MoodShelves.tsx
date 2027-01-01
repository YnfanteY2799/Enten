import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import ShelfTitle from "./ShelfTitle.tsx";
import PickShelf from "./PickShelf.tsx";

import type { ForYou, Mood } from "@/api/ForYou/index.ts";
import type { PickActions } from "../utils/types.ts";

const MARKS: Record<Mood, string> = { quiet: "静", tense: "烈", light: "笑" };

/**
 * *By mood*: quiet evenings, the edge of your seat or something light, one at a time. A mood nothing fits is not offered.
 *
 * @example
 * ```tsx
 * <MoodShelves moods={page.moods} actions={actions} />
 * ```
 */
export default function MoodShelves({ moods, actions }: { moods: ForYou["moods"]; actions: PickActions }): ReactNode {
	// State
	const [chosen, setChosen] = useState<Mood | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const shown = moods.find(({ mood }) => mood === chosen) ?? moods[0];

	if (!shown) return null;
	return (
		<section data-moods aria-labelledby="foryou-mood">
			<ShelfTitle id="foryou-mood" mark={MARKS[shown.mood]} aside={t(`foryou.mood.${shown.mood}.about`)}>
				{t("foryou.mood")}
			</ShelfTitle>
			<div className="mt-3">
				<Segmented
					value={shown.mood}
					onValueChange={setChosen}
					aria-labelledby="foryou-mood"
					options={moods.map(({ mood }) => ({ value: mood, label: t(`foryou.mood.${mood}`) }))}
				/>
			</div>
			<PickShelf key={shown.mood} picks={shown.picks} actions={actions} labelledBy="foryou-mood" />
		</section>
	);
}
