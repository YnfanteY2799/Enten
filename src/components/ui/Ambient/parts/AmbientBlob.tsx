import { alongPath } from "@/components/ui/Ambient/drift.ts";
import { m, useTransform } from "motion/react";

import type { MotionValue } from "motion/react";
import type { ReactNode } from "react";

/** One cloud: where it lies, how big it is, and the path it drifts along in `duration` seconds. */
export type AmbientBlobSpec = { size: string; top: string; left: string; duration: number; x: ReadonlyArray<number>; y: ReadonlyArray<number> };

type AmbientBlobProps = { blob: AmbientBlobSpec; color: string | undefined; beat: MotionValue<number> };

/**
 * One cloud of the ambient mesh. It is where its path is at `beat`, the seconds that `Ambient` counts in steps, so it moves when the
 * beat does and not on every frame.
 * Trap: no `animate` here. See `drift.ts` for what a loop that the browser runs costs.
 *
 * @example
 * ```tsx
 * <AmbientBlob blob={blob} color="var(--primary)" beat={beat} />
 * ```
 */
export default function AmbientBlob({ blob, color, beat }: AmbientBlobProps): ReactNode {
	// Hooks
	const x = useTransform(beat, (seconds) => alongPath(blob.x, blob.duration, seconds));
	const y = useTransform(beat, (seconds) => alongPath(blob.y, blob.duration, seconds));

	return (
		<m.div
			className="absolute rounded-full"
			style={{ x, y, width: blob.size, height: blob.size, top: blob.top, left: blob.left, background: color, filter: "blur(48px)" }}
		/>
	);
}
