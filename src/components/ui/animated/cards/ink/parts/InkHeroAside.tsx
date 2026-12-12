import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { m } from "motion/react";
import type { ReactNode } from "react";

type InkHeroAsideProps = {
	aside: ReactNode;
	reduced: boolean;
};

/**
 * Right-side card slot for the ink hero; fades up unless reduced motion is on.
 *
 * @example
 * ```tsx
 * <InkHeroAside aside={<StatusCard />} reduced={false} />
 * ```
 */
export default function InkHeroAside({ aside, reduced }: InkHeroAsideProps): ReactNode {
	return (
		<m.div
			initial={reduced ? false : { opacity: 0, y: 14 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: 0.5, delay: 0.12, ease: MOTION_EASE_OUT }}
		>
			{aside}
		</m.div>
	);
}
