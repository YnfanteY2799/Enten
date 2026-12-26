import { useIntl } from "@/utils/i18n/IntlProvider.tsx";

import type { CSSProperties, ReactNode } from "react";

type StampPictureProps = {
	/** The date on the seal: when it came out, comes out or arrived. Without one there is no seal. */
	at?: number | null;
	/** Printed in the corner, as the value of a stamp: the episode or chapter it is about. */
	value?: string | null;
	children: ReactNode;
};

/** One tooth of the edge: a tile with a quarter of a hole in each corner. */
const TOOTH = `url("data:image/svg+xml,${encodeURIComponent(
	"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' preserveAspectRatio='none'><path d='M3 0H9A3 3 0 0 0 12 3V9A3 3 0 0 0 9 12H3A3 3 0 0 0 0 9V3A3 3 0 0 0 3 0Z'/></svg>",
)}")`;

/** Holes along the edge only: the middle is covered by the second layer. `round` fits a whole number of teeth in, so each corner has one. */
const EDGE: CSSProperties = {
	maskImage: `${TOOTH}, linear-gradient(#000 0 0)`,
	maskSize: "12px 12px, calc(100% - 12px) calc(100% - 12px)",
	maskRepeat: "round, no-repeat",
	maskPosition: "0 0, center",
};

/** The round red date stamp of a Japanese counter. */
function Seal({ at }: { at: number }): ReactNode {
	// Hooks
	const { intl } = useIntl();

	return (
		<svg aria-hidden viewBox="0 0 48 48" className="absolute top-1 right-1 size-[clamp(2.5rem,34cqw,3.4rem)] rotate-12 text-[#b3261e]">
			<circle cx="24" cy="24" r="22.5" fill="#f7f2e6" fillOpacity="0.93" stroke="currentColor" strokeWidth="2" />
			<path d="M3.4 17.5H44.6M3.4 30.5H44.6" stroke="currentColor" strokeWidth="1.2" />
			<g fill="currentColor" textAnchor="middle" className="font-heading font-bold tabular-nums">
				<text x="24" y="13.6" fontSize="8">
					{intl.formatDate(at, { year: "numeric" })}
				</text>
				<text x="24" y="27.8" fontSize="10.5">
					{intl.formatDate(at, { day: "2-digit", month: "2-digit" })}
				</text>
				<text x="24" y="40.5" fontSize="8">
					{intl.formatDate(at, { weekday: "short" })}
				</text>
			</g>
		</svg>
	);
}

/**
 * The picture of a *Stamp* card: a postage stamp with a perforated edge, and its date as the red seal of a post office.
 *
 * Trap: decorative. The caption under it says the same.
 *
 * @example
 * ```tsx
 * <StampPicture at={itemTime(item)} value="E8"><Cover item={item} className="size-full" /></StampPicture>
 * ```
 */
export default function StampPicture({ at, value, children }: StampPictureProps): ReactNode {
	return (
		<span aria-hidden className="@container relative block aspect-2/3 w-full drop-shadow-[0_8px_10px_rgb(0_0_0/0.32)]">
			<span style={EDGE} className="absolute inset-0 block bg-[#f7f2e6] p-2.5">
				<span className="relative block size-full overflow-hidden ring-1 ring-black/20">
					{children}
					{value && (
						<span className="absolute right-0 bottom-0 bg-[#f7f2e6] px-1.5 pt-1 pb-0.5 font-heading text-[15px] leading-none font-bold text-[#26221c] tabular-nums">
							{value}
						</span>
					)}
				</span>
			</span>
			{at && <Seal at={at} />}
		</span>
	);
}
