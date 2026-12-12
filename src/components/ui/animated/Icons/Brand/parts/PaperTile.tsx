import { memo, type ReactNode } from "react";
import { SoftBlobs } from "./KoiArt.tsx";
import { toUrl, type EntenIconIds } from "../enten-icon-svg.ts";
import { VIEW_SIZE } from "../enten-icon-motion.ts";
import { PAPER_ART } from "../enten-icon-art.ts";
import { PALETTE } from "../art/palette.ts";
import { createPrintLook } from "../art/print-look.ts";
import { useVariant } from "./variant-context.ts";

/** Grain and fibres are only a hint: enough to read as paper, not as noise. */
const CLOUD_OPACITY = { light: 0.3, dark: 0.11 } as const;
const PULP_OPACITY = 0.13;

const GRAIN = { lightOpacity: 0.22, darkOpacity: 0.08, fibreOpacity: 0.16, fibreWidth: 1 } as const;

/** The print's paper: flat, with the woodgrain of the block showing faintly through (`ukiyoe` look). */
const PRINT_GRAIN = { width: 1.6, opacity: 0.2, knotOpacity: 0.16 } as const;
const PRINT_LOOK = createPrintLook(41);

function PrintTile(): ReactNode {
	return (
		<g>
			<rect width={VIEW_SIZE} height={VIEW_SIZE} fill={PALETTE.printPaper} />
			<path d={PRINT_LOOK.woodgrain} fill="none" stroke={PALETTE.printGrain} strokeWidth={PRINT_GRAIN.width} strokeOpacity={PRINT_GRAIN.opacity} />
			<path d={PRINT_LOOK.knots} fill="none" stroke={PALETTE.printGrain} strokeWidth={PRINT_GRAIN.width} strokeOpacity={PRINT_GRAIN.knotOpacity} />
			<path d={PAPER_ART.lightSpecks} fill={PALETTE.paperLight} fillOpacity={GRAIN.lightOpacity * 0.6} />
		</g>
	);
}

/** The washi tile: base colour, soft pulp clouds, a pulp noise texture, grain specks and fibres (or the print's paper). Static; clipped to the tile by the parent. */
export default memo(function PaperTile({ ids }: { ids: EntenIconIds }): ReactNode {
	if (useVariant() === "ukiyoe") return <PrintTile />;
	return (
		<g>
			<rect width={VIEW_SIZE} height={VIEW_SIZE} fill={PALETTE.paper} />
			<SoftBlobs blobs={PAPER_ART.lightClouds} gradientId={ids.cloudLight} opacity={CLOUD_OPACITY.light} />
			<SoftBlobs blobs={PAPER_ART.darkClouds} gradientId={ids.cloudDark} opacity={CLOUD_OPACITY.dark} />
			<rect width={VIEW_SIZE} height={VIEW_SIZE} filter={toUrl(ids.paperTexture)} opacity={PULP_OPACITY} />
			<path d={PAPER_ART.lightSpecks} fill={PALETTE.paperLight} fillOpacity={GRAIN.lightOpacity} />
			<path d={PAPER_ART.darkSpecks} fill={PALETTE.paperDark} fillOpacity={GRAIN.darkOpacity} />
			<path
				d={PAPER_ART.fibres}
				fill="none"
				stroke={PALETTE.paperDark}
				strokeWidth={GRAIN.fibreWidth}
				strokeLinecap="round"
				strokeOpacity={GRAIN.fibreOpacity}
			/>
		</g>
	);
});
