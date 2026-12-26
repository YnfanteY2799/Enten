import WidgetDownloads from "./WidgetDownloads.tsx";
import WidgetNumbers from "./WidgetNumbers.tsx";
import WidgetStorage from "./WidgetStorage.tsx";
import WidgetSearch from "./WidgetSearch.tsx";
import WidgetClock from "./WidgetClock.tsx";
import WidgetNext from "./WidgetNext.tsx";
import WidgetNote from "./WidgetNote.tsx";
import WidgetPick from "./WidgetPick.tsx";
import WidgetTodo from "./WidgetTodo.tsx";
import WidgetMissing from "./WidgetMissing.tsx";
import WidgetAdd from "./WidgetAdd.tsx";
import WidgetCleanup from "./WidgetCleanup.tsx";
import WidgetDays from "./WidgetDays.tsx";
import WidgetSeason from "./WidgetSeason.tsx";

import type { HomeBlock } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

/**
 * One widget: a small card with its own look, that shares its row with others.
 *
 * To add one: its part here, its line in `SECTIONS`, `home.block.*` and `home.say.*` in both locales, and its kind in Rust
 * (`HomeBlockType`). The database takes any kind Rust knows.
 *
 * @example
 * ```tsx
 * <Widget block={block} />
 * ```
 */
export default function Widget({ block, quiet = false }: { block: HomeBlock; quiet?: boolean }): ReactNode {
	switch (block.type) {
		case "widget_clock":
			return <WidgetClock block={block} />;
		case "widget_next":
			return <WidgetNext block={block} />;
		case "widget_pick":
			return <WidgetPick block={block} />;
		case "widget_downloads":
			return <WidgetDownloads block={block} />;
		case "widget_storage":
			return <WidgetStorage block={block} />;
		case "widget_numbers":
			return <WidgetNumbers block={block} />;
		case "widget_search":
			return <WidgetSearch block={block} quiet={quiet} />;
		case "widget_note":
			return <WidgetNote block={block} quiet={quiet} />;
		case "widget_todo":
			return <WidgetTodo block={block} />;
		case "widget_missing":
			return <WidgetMissing block={block} />;
		case "widget_add":
			return <WidgetAdd block={block} quiet={quiet} />;
		case "widget_cleanup":
			return <WidgetCleanup block={block} />;
		case "widget_days":
			return <WidgetDays block={block} />;
		case "widget_season":
			return <WidgetSeason block={block} />;
		default:
			return null;
	}
}
