import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { PanelTitle } from "../WatchPanel.tsx";

import type { ReactNode } from "react";

/** Each with what it does and its keys. A name in small letters is a word that is translated. */
export type KeyGroups = ReadonlyArray<[string, ReadonlyArray<[string, ReadonlyArray<string>]>]>;

/** What `useWatchKeys` does. */
const GROUPS: KeyGroups = [
	[
		"watch.keys.play",
		[
			["watch.keys.toggle", ["space"]],
			["watch.keys.hold", ["hold"]],
			["watch.keys.jump", ["←", "→"]],
			["watch.keys.chapter", ["pageDown", "pageUp"]],
			["watch.keys.next", ["N"]],
			["watch.keys.speed", ["−", "+"]],
			["watch.keys.frame", [",", "."]],
			["watch.keys.loop", ["L"]],
		],
	],
	[
		"watch.keys.sound",
		[
			["watch.keys.volume", ["↑", "↓"]],
			["watch.keys.wheel", ["wheel"]],
			["watch.keys.mute", ["M"]],
			["watch.keys.voices", ["D"]],
			["watch.keys.subtitles", ["C"]],
			["watch.keys.lines", ["T"]],
			["watch.keys.delay", ["Z", "X"]],
		],
	],
	[
		"watch.keys.window",
		[
			["watch.keys.fullscreen", ["F"]],
			["watch.keys.pip", ["P"]],
			["watch.keys.fill", ["W"]],
			["watch.keys.anime4k", ["Ctrl+4"]],
			["watch.keys.escape", ["Esc"]],
		],
	],
	[
		"watch.panel.capture",
		[
			["watch.keys.still", ["S"]],
			["watch.keys.part", ["I", "O"]],
		],
	],
];

const WORDS: Partial<Record<string, string>> = {
	space: "watch.keys.name.space",
	hold: "watch.keys.name.hold",
	wheel: "watch.keys.name.wheel",
	pageUp: "watch.keys.name.pageUp",
	pageDown: "watch.keys.name.pageDown",
	shiftSpace: "watch.keys.name.shiftSpace",
	ctrlWheel: "watch.keys.name.ctrlWheel",
	doubleClick: "watch.keys.name.doubleClick",
	home: "watch.keys.name.home",
	end: "watch.keys.name.end",
};

/**
 * *Keys*: everything the keyboard and the mouse do in the player, or what `groups` says. It opens with `?`.
 *
 * @example
 * ```tsx
 * <KeysPanel />
 * ```
 */
export default function KeysPanel({ groups = GROUPS }: { groups?: KeyGroups }): ReactNode {
	// Hooks
	const t = useT();

	return groups.map(([title, rows]) => (
		<section key={title} className="mt-5 first:mt-0">
			<PanelTitle>{t(title)}</PanelTitle>
			<dl className="m-0">
				{rows.map(([label, keys]) => (
					<div key={label} className="flex items-center justify-between gap-4 border-b border-white/8 py-2 last:border-0">
						<dt className="min-w-0 text-pretty">{t(label)}</dt>
						<dd className="m-0 flex shrink-0 gap-1">
							{keys.map((key) => {
								const word = WORDS[key];
								return (
									<kbd
										key={key}
										className="inline-grid h-6 min-w-6 place-items-center rounded-md border border-white/25 bg-white/10 px-1.5 font-sans text-[12px] font-medium whitespace-nowrap"
									>
										{word ? t(word) : key}
									</kbd>
								);
							})}
						</dd>
					</div>
				))}
			</dl>
		</section>
	));
}
