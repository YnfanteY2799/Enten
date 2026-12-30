import { GridNineIcon, RowsIcon, SquaresFourIcon, type Icon } from "@phosphor-icons/react";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { UNIT_VIEWS, type UnitView } from "../utils/useUnitPages.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

const GLYPHS: Record<UnitView, Icon> = { cards: SquaresFourIcon, list: RowsIcon, numbers: GridNineIcon };

/**
 * How the episodes or chapters are shown: cards, a list, or numbers.
 *
 * @example
 * ```tsx
 * <ViewPicker view={view} onView={setView} />
 * ```
 */
export default function ViewPicker({ view, onView }: { view: UnitView; onView: (view: UnitView) => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<Segmented
			size="xs"
			value={view}
			onValueChange={onView}
			aria-label={t("series.view")}
			options={UNIT_VIEWS.map((value) => {
				const Glyph = GLYPHS[value];
				const name = t(`series.view.${value}`);
				return {
					value,
					label: (
						<span title={name}>
							<Glyph aria-hidden weight="bold" className="size-4" />
							<span className="sr-only">{name}</span>
						</span>
					),
				};
			})}
		/>
	);
}
