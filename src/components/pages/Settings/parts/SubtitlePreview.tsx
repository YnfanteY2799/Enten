import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SubtitleStyle } from "@/api/Player/index.ts";
import type { CSSProperties, ReactNode } from "react";

/** As thick as mpv's, for the size of this picture. */
const OUTLINE = "0 0 2px #000, 1px 1px 0 #000, -1px 1px 0 #000, 1px -1px 0 #000, -1px -1px 0 #000";

/**
 * A line of subtitles on a night sky, drawn about as the player draws it.
 *
 * @example
 * ```tsx
 * <SubtitlePreview look={look} />
 * ```
 */
export default function SubtitlePreview({ look }: { look: SubtitleStyle }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const line: CSSProperties = {
		fontFamily: look.font ? `"${look.font}", sans-serif` : "sans-serif",
		textShadow: look.outline ? OUTLINE : "none",
		fontSize: `${String(0.052 * look.size)}cqw`,
		background: look.background ? "rgb(0 0 0 / 0.69)" : undefined,
	};

	return (
		<div
			data-subs-preview
			className="@container relative my-3 aspect-[16/6] w-full overflow-hidden rounded-[14px] bg-[linear-gradient(#0f1b3a,#3a4a78_55%,#c98a6a)] text-white"
		>
			<p style={{ bottom: `${String(100 - look.position + 5)}%` }} className="absolute inset-x-4 m-0 text-center leading-tight font-medium">
				<span style={line} className="box-decoration-clone px-1.5">
					{t("settings.playback.subs.line")}
				</span>
			</p>
		</div>
	);
}
