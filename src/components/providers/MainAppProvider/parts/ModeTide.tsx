import { AnimatePresence, m } from "motion/react";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { ReactNode } from "react";

export const MODE_TIDE_SWAP_MS = 190;
export const MODE_TIDE_DURATION_MS = 560;

const TIDE_EASE = [0.7, 0, 0.3, 1] as const;

type ModeTideProps = { target: Mode | null; waveId: number };

/**
 * RC-08 "ink tide" (墨潮) mode-flip transition overlay for the main stage.
 *
 * Sweeps a brush-edged wash in the incoming mode ink across the stage (left → right
 * into Anime, right → left into Manga) with a faint screentone and the 動 / 画 seal
 * stamping in with two koi-ripple rings while the stage is covered.
 *
 * @example
 * ```tsx
 * <ModeTide target={tideTarget} waveId={tideWave} />
 * ```
 */
export default function ModeTide({ target, waveId }: ModeTideProps): ReactNode {
	const isAnime = target === "anime";

	const inkVar = isAnime ? "var(--anime)" : "var(--manga)";
	const fgVar = isAnime ? "var(--anime-foreground)" : "var(--manga-foreground)";
	const washColor = `color-mix(in srgb, ${inkVar} 88%, var(--background) 12%)`;
	const startX = isAnime ? "-112%" : "112%";
	const endX = isAnime ? "112%" : "-112%";
	const seal = isAnime ? "動" : "画";

	return (
		<AnimatePresence>
			{target !== null && (
				<m.div
					key={waveId}
					aria-hidden="true"
					initial={{ opacity: 1 }}
					exit={{ opacity: 0, transition: { duration: 0.12 } }}
					className="pointer-events-none absolute inset-0 z-30 overflow-hidden"
				>
					<m.div
						className="absolute inset-x-[-12%] inset-y-0"
						style={{
							backgroundColor: washColor,
							backgroundSize: "10px 10px",
							color: `color-mix(in srgb, ${fgVar} 14%, transparent)`,
							backgroundImage: "radial-gradient(circle, currentColor 0.75px, transparent 0.75px)",
							maskImage: "linear-gradient(90deg, transparent 0%, #000 8%, #000 92%, transparent 100%)",
							WebkitMaskImage: "linear-gradient(90deg, transparent 0%, #000 8%, #000 92%, transparent 100%)",
						}}
						initial={{ x: startX }}
						animate={{ x: [startX, "0%", endX] }}
						transition={{ duration: MODE_TIDE_DURATION_MS / 1000, times: [0, 0.34, 1], ease: TIDE_EASE }}
					/>

					<div className="absolute inset-0 flex items-center justify-center">
						<m.span
							initial={{ scale: 0.55, opacity: 0 }}
							className="absolute size-56 rounded-full border-2"
							animate={{ scale: [0.55, 1.35], opacity: [0, 0.7, 0] }}
							transition={{ duration: 0.48, delay: 0.08, ease: "easeOut" }}
							style={{ borderColor: `color-mix(in srgb, ${fgVar} 40%, transparent)` }}
						/>
						<m.span
							initial={{ scale: 0.45, opacity: 0 }}
							className="absolute size-56 rounded-full border"
							animate={{ scale: [0.45, 1.65], opacity: [0, 0.5, 0] }}
							transition={{ duration: 0.52, delay: 0.14, ease: "easeOut" }}
							style={{ borderColor: `color-mix(in srgb, ${fgVar} 28%, transparent)` }}
						/>
						<m.span
							style={{ color: fgVar }}
							initial={{ scale: 1.35, rotate: -3, opacity: 0 }}
							animate={{ scale: [1.35, 1, 0.96], rotate: -3, opacity: [0, 0.92, 0] }}
							className="font-heading text-[160px] leading-none font-bold select-none"
							transition={{ duration: 0.44, delay: 0.06, times: [0, 0.4, 1], ease: TIDE_EASE }}
						>
							{seal}
						</m.span>
					</div>
				</m.div>
			)}
		</AnimatePresence>
	);
}
