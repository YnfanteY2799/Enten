import { relative } from "@/components/pages/Home/utils/words.ts";
import { genreName } from "@/utils/i18n/genre.ts";

import type { IntlState, MessageValues } from "@/utils/i18n/types.ts";
import type { PickReason } from "@/api/ForYou/index.ts";
import type { Mode } from "@/types/common.ts";

/** In the middle of a sentence. */
function genreWord(genre: string, { t, locale }: IntlState): string {
	return genreName(genre, t).toLocaleLowerCase(locale);
}

function valuesOf(reason: PickReason, words: IntlState): MessageValues {
	const { intl } = words;
	switch (reason.kind) {
		case "shares":
			return { title: reason.title, genres: intl.formatList(reason.genres.map((genre) => genreWord(genre, words))) };
		case "genre":
			return { genre: genreName(reason.genre, words.t), share: reason.share };
		case "score":
			return { score: intl.formatNumber(reason.score) };
		case "finished":
		case "coming":
			return { when: relative(reason.at, intl) };
		default:
			return reason;
	}
}

/**
 * Why a series is there. `card`: a few words under a cover. `beside`: the same on a shelf that names the other series already. `whole`: a
 * sentence of its own.
 *
 * @example
 * ```ts
 * reasonText({ kind: "after", title: "Orb" }, "whole", "anime", words); // "You finished Orb, and this is what comes next."
 * ```
 */
export function reasonText(reason: PickReason, as: "card" | "beside" | "whole", mode: Mode, words: IntlState): string {
	return words.t(`foryou.${as}.${reason.kind}`, { ...valuesOf(reason, words), mode });
}
