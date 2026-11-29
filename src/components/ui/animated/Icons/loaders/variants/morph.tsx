import { EASE_IN_OUT } from "@/utils/consts/ease.ts";
import { m } from "motion/react";

import type { PartProps } from "../shared.ts";
import type { ReactNode } from "react";

const MORPH_POINTS = 24;

function ngonRadius(ang: number, n: number, phase = 0) {
	const seg = (2 * Math.PI) / n;
	const a = ang - phase;
	const local = (((a % seg) + seg) % seg) - seg / 2;
	return Math.cos(Math.PI / n) / Math.cos(local);
}

function morphPath(radiusAt: (ang: number) => number): string {
	const parts: Array<string> = [];
	for (let i = 0; i < MORPH_POINTS; i++) {
		const ang = (i / MORPH_POINTS) * 2 * Math.PI - Math.PI / 2;
		const r = Math.min(1.05, radiusAt(ang));
		const x = (50 + Math.cos(ang) * 46 * r).toFixed(2);
		const y = (50 + Math.sin(ang) * 46 * r).toFixed(2);
		parts.push(`${i === 0 ? "M" : "L"}${x} ${y}`);
	}
	return `${parts.join(" ")} Z`;
}

const MORPH_CIRCLE = morphPath(() => 1);
const MORPH_PATHS: Array<string> = [
	MORPH_CIRCLE,
	morphPath((a) => ngonRadius(a, 4, Math.PI / 4)),
	morphPath((a) => ngonRadius(a, 3)),
	morphPath((a) => ngonRadius(a, 6)),
	morphPath((a) => ngonRadius(a, 4)),
];

const MORPH_SEQ: Array<string> = [...MORPH_PATHS.flatMap((p) => [p, p]), MORPH_CIRCLE];
const MORPH_ROT = [0, 0, 72, 72, 144, 144, 216, 216, 288, 288, 360];
const MORPH_SCALE = [1, 1, 0.88, 0.88, 1, 1, 0.88, 0.88, 1, 1, 1];

/**
 * Path-morph blob. Reduced motion is a static circle.
 *
 * @example
 * ```tsx
 * <Morph size={24} speed={0.8} reduce={false} />
 * ```
 */
export default function Morph({ size, speed, reduce }: PartProps): ReactNode {
	return (
		<svg width={size} height={size} viewBox="0 0 100 100" role="img">
			<title>Loading</title>
			<m.path
				d={MORPH_CIRCLE}
				fill="currentColor"
				style={{ transformBox: "fill-box", transformOrigin: "center" }}
				animate={reduce ? undefined : { d: MORPH_SEQ, rotate: MORPH_ROT, scale: MORPH_SCALE }}
				transition={reduce ? undefined : { duration: speed * 5, ease: EASE_IN_OUT, repeat: Infinity }}
			/>
		</svg>
	);
}
