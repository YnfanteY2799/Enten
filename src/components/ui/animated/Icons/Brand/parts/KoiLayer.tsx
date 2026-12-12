import { useMotionValueEvent } from "motion/react";
import { useState, type ReactNode } from "react";
import { KoiBody, KoiFins } from "./KoiArt.tsx";
import { toUrl, type EntenIconIds } from "../enten-icon-svg.ts";
import LayerSvg from "./LayerSvg.tsx";
import { VIEW_SIZE } from "../enten-icon-motion.ts";
import type { EntenArt } from "../enten-icon-art.ts";
import type { EntenIconValues } from "../enten-icon-values.ts";

type KoiLayerProps = {
	ids: EntenIconIds;
	art: EntenArt;
	values: EntenIconValues;
};

/**
 * The two spinning koi layers (fins sway slightly ahead of the body), painted on by the wipe mask during the intro.
 *
 * Each is its own `<svg>` turned as a whole, so spinning never repaints the drawing (see `LayerSvg`). The wipe mask
 * sits inside the turning layer, which is fine because the koi only start to turn after the wipe has finished.
 */
export default function KoiLayer({ ids, art, values }: KoiLayerProps): ReactNode {
	// Spin about the disc centre, as a percentage of the layer box (= the 1024 canvas).
	const [centerX, centerY] = art.center;
	const transformOrigin = `${(centerX / VIEW_SIZE) * 100}% ${(centerY / VIEW_SIZE) * 100}%`;

	// Once painted, drop the mask entirely. Re-renders only when this flips (twice per intro).
	const [isWiping, setIsWiping] = useState(() => values.isWipeActive.get());
	useMotionValueEvent(values.isWipeActive, "change", setIsWiping);
	const mask = isWiping ? toUrl(ids.wipe) : undefined;

	return (
		<>
			<LayerSvg style={{ rotate: values.finAngle, opacity: values.finOpacity, transformOrigin }}>
				<g mask={mask}>
					<KoiFins art={art} />
				</g>
			</LayerSvg>
			<LayerSvg style={{ rotate: values.bodyAngle, transformOrigin }}>
				<g mask={mask}>
					<KoiBody ids={ids} art={art} values={values} />
				</g>
			</LayerSvg>
		</>
	);
}
