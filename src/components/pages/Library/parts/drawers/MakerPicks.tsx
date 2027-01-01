import { countWords } from "../../utils/filter.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import Chips from "./Chips.tsx";

import type { TrayProps } from "./Tray.tsx";

/** As many as fit without becoming a wall. The field finds the others. */
const MOST = 14;

/** The studios or authors of the library, the ones with the most first, with a field to find one. The ones that are on are always there. */
export default function MakerPicks(props: TrayProps): ReactNode {
	// Props
	const { items, mode, filter } = props;

	// State
	const [query, setQuery] = useState<string>("");

	// Hooks
	const t = useT();

	// Constants
	const makers = countWords(items.map(({ studio }) => studio).filter((studio) => studio !== null)).map(({ value }) => value);
	const wanted = query.trim().toLowerCase();
	const picked = Object.keys(filter.by);
	const taken = new Set(picked);
	const found = makers.filter((maker) => maker.toLowerCase().includes(wanted) && !taken.has(maker)).slice(0, MOST);

	return (
		<>
			{makers.length > MOST && (
				<input
					type="text"
					value={query}
					autoComplete="off"
					placeholder={t("library.maker.find", { mode })}
					aria-label={t("library.maker.find", { mode })}
					onChange={(event): void => setQuery(event.target.value)}
					className={cn(
						FOCUS_RING,
						"mb-3 h-9 w-full max-w-72 rounded-full border border-border/70 bg-foreground/3 px-3.5 text-[13.5px] placeholder:text-muted-foreground",
					)}
				/>
			)}
			<Chips {...props} pick="by" values={[...picked, ...found]} />
			{found.length === 0 && picked.length === 0 && <p className="text-[13.5px] text-muted-foreground">{t("library.maker.none", { mode })}</p>}
		</>
	);
}
