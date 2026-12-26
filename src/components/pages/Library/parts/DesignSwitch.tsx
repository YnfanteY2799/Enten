import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { LIBRARY_DESIGNS } from "../utils/choices.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { LibraryDesign } from "@/stores/settingsStore.ts";
import type { ReactNode } from "react";

/**
 * *Original · RC-18 · New* (F154), at the top of the page.
 *
 * @example
 * ```tsx
 * <DesignSwitch value={prefs.design} onChange={(design) => patch({ design })} />
 * ```
 */
export default function DesignSwitch({ value, onChange }: { value: LibraryDesign; onChange: (design: LibraryDesign) => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div data-design-switch className="mb-3 flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
			<span aria-hidden className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
				{t("library.design")}
			</span>
			<Segmented
				value={value}
				onValueChange={onChange}
				aria-label={t("library.design")}
				options={LIBRARY_DESIGNS.map((design) => ({ value: design, label: t(`library.design.${design}`) }))}
			/>
			<span className="text-[12px] text-muted-foreground max-md:hidden">{t(`library.design.${value}.say`)}</span>
		</div>
	);
}
