import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import { animate } from "motion/react";

import type { PartProps } from "../shared.ts";

/**
 * Counter-rotating dashed rings. Reduced motion is a static pair.
 * `accentRing` paints the outer or inner arc with the primary color.
 * Rotation uses imperative `animate()` so parent Resizable/variant trees cannot swallow it.
 *
 * @example
 * ```tsx
 * <Rings size={24} speed={0.8} reduce={false} accentRing="outer" />
 * ```
 */
export default function Rings({ size, speed, reduce, accentRing }: PartProps): ReactNode {
	// Refs
	const outerRef = useRef<SVGSVGElement>(null);
	const innerRef = useRef<SVGSVGElement>(null);

	// Constants
	const stroke = Math.max(1.5, size * 0.07);
	const cx = size / 2;
	const cy = size / 2;
	const rOuter = (size - stroke) / 2;
	const rInner = rOuter * 0.62;
	const outerClass = accentRing === "outer" ? "text-primary" : undefined;
	const innerClass = accentRing === "inner" ? "text-primary" : undefined;

	// Functions
	function dash(r: number): string {
		const c = 2 * Math.PI * r;
		const arc = c * 0.25;
		return `${arc} ${arc}`;
	}

	// Effects
	useEffect(() => {
		if (reduce) return;
		const outer = outerRef.current;
		const inner = innerRef.current;
		if (outer === null || inner === null) return;

		const outerAnim = animate(outer, { rotate: [0, 360] }, { duration: speed, ease: "linear", repeat: Infinity });
		const innerAnim = animate(inner, { rotate: [0, -360] }, { duration: speed * 1.15, ease: "linear", repeat: Infinity });
		return () => {
			outerAnim.stop();
			innerAnim.stop();
		};
	}, [reduce, speed]);

	return (
		<span className="relative inline-flex" style={{ width: size, height: size }}>
			<svg ref={outerRef} width={size} height={size} className={cn("absolute inset-0", outerClass)} viewBox={`0 0 ${size} ${size}`}>
				<circle
					cx={cx}
					cy={cy}
					r={rOuter}
					fill="none"
					stroke="currentColor"
					strokeWidth={stroke}
					strokeLinecap="round"
					strokeDasharray={dash(rOuter)}
				/>
				{reduce ? (
					<circle
						cx={cx}
						cy={cy}
						r={rInner}
						fill="none"
						stroke="currentColor"
						strokeWidth={stroke}
						strokeLinecap="round"
						strokeDasharray={dash(rInner)}
						strokeOpacity={0.55}
						transform={`rotate(90 ${cx} ${cy})`}
						className={innerClass}
					/>
				) : null}
			</svg>
			{reduce ? null : (
				<svg ref={innerRef} width={size} height={size} className={cn("absolute inset-0", innerClass)} viewBox={`0 0 ${size} ${size}`}>
					<circle
						cx={cx}
						cy={cy}
						r={rInner}
						fill="none"
						strokeWidth={stroke}
						strokeOpacity={0.55}
						stroke="currentColor"
						strokeLinecap="round"
						strokeDasharray={dash(rInner)}
						transform={`rotate(90 ${cx} ${cy})`}
					/>
				</svg>
			)}
		</span>
	);
}
