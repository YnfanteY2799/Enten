import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { ProhibitIcon } from "@phosphor-icons/react";
import { Link } from "react-router";

import type { Source } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type SourceSheetIneligibleProps = {
	reason: NonNullable<Source["ineligible"]>;
	disabled: boolean;
	/** Switches the source's own *Allow 18+ results* on. */
	onAllow: () => void;
};

/**
 * On an installed 18+ source that Search passes over (F33): why, and the one thing that changes it. With the 18+ filter on that is the
 * setting; with it off, the source's own permission.
 *
 * @example
 * ```tsx
 * <SourceSheetIneligible reason="hide18" disabled={false} onAllow={allow} />
 * ```
 */
export default function SourceSheetIneligible({ reason, disabled, onAllow }: SourceSheetIneligibleProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<section data-test="sheet-ineligible" className="flex items-start gap-3 rounded-[18px] border border-amber-600/45 bg-amber-500/[0.07] px-5 py-4">
			<ProhibitIcon aria-hidden weight="duotone" className="mt-0.5 size-5 shrink-0 text-amber-700 dark:text-amber-400" />
			<div className="min-w-0 flex-1">
				<p className="text-[14px] font-semibold text-foreground">{t("sources.sheet.ineligible")}</p>
				<p className="mt-0.5 text-[13px] leading-snug text-foreground/80">{t(`sources.sheet.ineligible.${reason}`)}</p>
				{reason === "hide18" ? (
					<Link to="/Settings?g=security" className="mt-2.5 inline-block text-[13px] font-medium text-primary underline-offset-4 hover:underline">
						{t("sources.ineligible.openFilter")}
					</Link>
				) : (
					<Button type="button" size="sm" variant="outline" disabled={disabled} className="mt-3 rounded-full" onClick={onAllow}>
						{t("sources.sheet.prefs.nsfw")}
					</Button>
				)}
			</div>
		</section>
	);
}
