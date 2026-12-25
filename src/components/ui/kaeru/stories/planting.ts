import {
	AHEAD,
	breathe,
	burst,
	butterfly,
	between,
	glints,
	hopAt,
	mainInk,
	notes,
	onHead,
	rays,
	recolour,
	rock,
	standing,
	stars,
	sun,
	toward,
	type Scene,
	type SceneFrame,
	type Stage,
} from "../acting.ts";
import { dots, line, stamp, type Ink, type Layer, type Pixel } from "../sprites.ts";

import type { BloomEnd, Rows } from "../casts.ts";

const POT = stamp(["WWWWWWWWW", "DDDDDDDDD", ".WWWWWWW.", ".WWWWWWW.", ".WWWWWWW.", "..WWWWW.."], 31, 15);
const TALL = 10;

const petal = (ink: Ink, index: number): Rows => (index % 2 ? [ink + ink, `.${ink}`] : [ink + ink]);

/** The plant in its pot, `height` rows tall, with a flower on it or a bud. */
function plant(height: number, flower: Rows | "bud" | null, sway = 0): Array<Layer> {
	const top = 14 - height;
	return [
		...(height > 0 ? [line("G", [35, 14], [35 + sway, top])] : []),
		...(height > 3 ? stamp(["GG...", ".GGG.", "..GG."], 30, 11) : []),
		...(height > 5 ? stamp(["...GG", ".GGG.", ".GG.."], 36, 9) : []),
		...(flower === "bud"
			? stamp(["CC", "CC", "GG"], 35 + sway, top - 1)
			: flower
				? standing(flower, 35.5 + sway, top + 2)
				: height > 0
					? stamp(["GG.GG", ".GGG."], 33 + sway, top - 1)
					: []),
		...POT,
	];
}
/** Swaying a little. After dark the flower has a light in it. */
const bloomed = ({ frame, night, cast }: Stage): Array<Layer> => [
	...plant(TALL, cast.bloom.art, Math.floor(frame / 10) % 4 === 1 ? 1 : 0),
	...(night ? glints([35, 2], frame, 8) : []),
];

/** The watering can in his raised hand, and what comes out of it. */
const can = (at: number): Partial<SceneFrame> => ({
	pose: "wave",
	beat: at % 12 < 6 ? 0 : 1,
	held: [...stamp(["..CCC....C", ".CCCCC..CC", "CCCCCCCCC.", ".CCCCCC...", ".XXXXX...."], 25, 1), line("X", [27, 6], [27, 8])],
});
const drops = (at: number): Array<Layer> => [
	dots(
		"A",
		[0, 1, 2, 3].map((index): Pixel => [35 + (index % 2) * 2, 3 + ((at + index * 3) % 9) * 1.3]),
	),
];

/** How the old flower makes room for the next one. `at` runs to 44, and the pot is empty at the end. */
const ENDS: Record<BloomEnd, (at: number, stage: Stage) => Partial<SceneFrame>> = {
	petals: (at, { cast }) => ({
		look: [1, -1],
		mouth: "open",
		props: [0, 1, 2, 3, 4, 5].flatMap((index) =>
			stamp(
				petal(mainInk(cast.bloom.art), index),
				Math.round(33 + index + at * (0.5 + index * 0.12)),
				Math.round(3 + index - at * 0.6 + Math.sin(at * 0.5 + index)),
			),
		),
	}),
	// One last song, right to the end.
	sing: (at, { cast }) => ({
		...rock(at, 3),
		look: [1, 1],
		eyes: at % 20 < 10 ? "closed" : "happy",
		mouth: "laugh",
		props: [...(at < 38 ? standing(cast.bloom.art, 35.5 + (at % 6 < 3 ? 0 : 1), 6 + (at % 6 < 3 ? 0 : 1)) : []), ...notes([40, 0], at, 1)],
	}),
	light: (at, { cast }) => ({
		look: [1, 1],
		eyes: at < 26 ? "wide" : "open",
		mouth: at < 26 ? "open" : "smile",
		props: [
			...(at < 30 ? standing(cast.bloom.art, 35.5, 6) : []),
			...(at < 30 ? rays([35, 3], 7, 8 + (at % 5), "Y", 10) : []),
			...burst("Y", [35, 3], at - 28, 4, 12),
		],
	}),
	// Not that kind of flower.
	bite: (at, { cast }) => {
		const snap = (at >= 8 && at < 11) || (at >= 18 && at < 21);
		return {
			look: [1, 1],
			sway: at >= 8 && at < 30 ? -1 : 0,
			eyes: snap ? "squeezed" : at < 30 ? "wide" : "half",
			mouth: at < 30 ? "grit" : "flat",
			sink: snap ? 2 : 0,
			props:
				at < 34
					? [...(snap ? [line("G", [30, 8], [35, 13])] : []), ...standing(cast.bloom.art, snap ? 29 : 35.5, snap ? 11 : 6)]
					: burst("H", [35, 6], at - 34, 3),
		};
	},
	// It has somewhere to be.
	float: (at, { cast }) => ({
		look: [1, -1],
		mouth: at < 20 ? "open" : "smile",
		props: standing(cast.bloom.art, 35.5 + at * 0.4 + 2 * Math.sin(at * 0.3), 6 - at * 0.7),
	}),
	// Ripe.
	drop: (at, { cast }) => {
		const t = Math.min(1, at / 10);
		const on = at >= 10 && at < 38;
		return {
			look: on ? [0, -1] : [1, -1],
			sink: at === 10 || at === 11 ? 2 : 0,
			eyes: at >= 10 && at < 14 ? "squeezed" : on ? (at < 24 ? "open" : "happy") : "open",
			mouth: at < 10 ? "open" : at < 24 ? "flat" : "laugh",
			...(on ? { worn: onHead(cast.bloom.art) } : {}),
			props: at < 10 ? standing(cast.bloom.art, 35.5 - 22 * t, 6 - 14 * Math.sin(t * Math.PI) - 1) : [],
		};
	},
	wilt: (at, { cast }) => {
		const limp = Math.min(6, Math.floor(at / 4));
		return {
			look: [1, 1],
			eyes: at < 16 ? "open" : at < 34 ? "half" : "closed",
			mouth: at < 16 ? "flat" : "sad",
			props: [
				...(at < 36 ? standing(at < 14 ? cast.bloom.art : recolour(cast.bloom.art, at < 24 ? "X" : "D", "S"), 35.5 + Math.floor(limp / 2), 6 + limp) : []),
				dots(
					mainInk(cast.bloom.art),
					[0, 1, 2, 3].map(
						(index): Pixel => [31 + index * 3 + Math.round(2 * Math.sin(at * 0.3 + index)), Math.min(20, 5 + Math.floor((at * (3 + index)) / 8))],
					),
				),
			],
		};
	},
	pop: (at, { cast }) => ({
		look: [1, 1],
		eyes: at < 14 ? "open" : at < 28 ? "wide" : "happy",
		mouth: at < 14 ? "flat" : at < 28 ? "open" : "laugh",
		sink: at === 14 ? 2 : 0,
		props: [
			...(at < 14 ? standing(cast.bloom.art, 35.5 + (at % 2), 6) : []),
			...rays([35, 3], at - 12, at < 20 ? at - 10 : 0, "S", at >= 14 && at < 20 ? 10 : 0),
			...burst("Y", [35, 4], at - 14, 2, 12),
			...burst("C", [35, 4], at - 15, 9, 12),
			...burst("H", [35, 4], at - 18, 5, 10),
		],
	}),
	// It waters itself.
	rain: (at, { cast }) => ({
		look: [1, at < 20 ? -1 : 1],
		mouth: at < 20 ? "open" : "laugh",
		eyes: at < 20 ? "wide" : "open",
		props: [
			...standing(cast.bloom.art, 35.5, 6 - Math.floor(at / 6)),
			...[0, 1, 2, 3].map((index): Layer => {
				const y = 7 + ((at * 2 + index * 4) % 9);
				return line("A", [32 + index * 2, y], [32 + index * 2, y + 1]);
			}),
		],
	}),
	// Up and up and up.
	shoot: (at, { cast }) => {
		const top = Math.max(-22, 4 - at);
		return {
			look: [1, at < 8 ? 1 : -1],
			eyes: at < 10 ? "open" : "wide",
			mouth: "open",
			props:
				at < 38
					? [
							line("G", [35, top], [35, 14]),
							dots(
								"X",
								Array.from({ length: 8 }, (_, index): Pixel => [35, 12 - index * 4]).filter(([, y]) => y > top),
							),
							...(top > -16 ? standing(cast.bloom.art, 35.5, top + 2) : []),
						]
					: burst("G", [35, 12], at - 38, 3),
		};
	},
};

export const planting: Scene = {
	rest: (stage) => ({ props: bloomed(stage), mouth: "smile" }),
	acts: [
		{
			// The flower has its day, and he grows the next one.
			length: 156,
			play: (at, stage) => {
				if (at < 12) return { look: [1, 1], mouth: "smile", props: bloomed(stage) };
				if (at < 56) {
					const end = ENDS[stage.cast.bloom.end](at - 12, stage);
					const stem = Math.max(0, Math.min(TALL, Math.floor((56 - at) / 2)));
					return { sink: breathe(at), ...end, props: [...plant(stem, []), ...(end.props ?? [])], busy: true };
				}
				const height = Math.min(TALL, Math.floor((at - 58) / 6));
				if (at > 130) return { ...hopAt((at - 131) % 9), eyes: "happy", mouth: "laugh", props: plant(TALL, stage.cast.bloom.art), busy: true };
				const watering = at >= 62 && at < 90;
				return {
					look: [1, 1],
					mouth: at > 112 ? "open" : "smile",
					sway: at > 90 ? 1 : 0,
					eyes: at % 30 === 0 ? "closed" : at > 122 ? "wide" : "open",
					...(watering ? can(at) : {}),
					props: [...plant(Math.max(0, height), height > 6 ? "bud" : null, height > 6 && at % 12 < 6 ? 1 : 0), ...(watering ? drops(at) : [])],
					busy: true,
				};
			},
		},
		{
			length: 64,
			play: (at, stage) =>
				at < 6 || at >= 54
					? { eyes: at >= 54 ? "happy" : "open", props: bloomed(stage) }
					: { ...can(at), look: [1, 1], mouth: "smile", props: [...bloomed(stage), ...drops(at)], busy: true },
		},
		{
			// A guest for the flower. Then it tries him.
			length: 88,
			play: (at, stage) => {
				const here: Pixel =
					at < 20
						? between([50, -12], [35, -2], at / 20)
						: at < 44
							? [35, -2]
							: at < 56
								? between([35, -2], [13, 0], (at - 44) / 12)
								: at < 76
									? [13, 0]
									: between([13, 0], [-14, -14], (at - 76) / 12);
				const flying = at < 20 || (at >= 44 && at < 56) || at >= 76;
				const crowned = at >= 56 && at < 76;
				return {
					look: crowned ? [0, -1] : toward(here),
					mouth: crowned ? "laugh" : "smile",
					sink: 0,
					...(crowned ? { worn: butterfly([13, 0], at, true) } : {}),
					props: [...bloomed(stage), ...(crowned ? [] : butterfly([here[0], here[1] + (flying ? Math.round(2 * Math.sin(at)) : 0)], at, !flying))],
					busy: true,
				};
			},
		},
		{
			// He smells it. It goes to his head.
			length: 72,
			play: (at, stage) => ({
				look: at < 40 ? [1, 1] : AHEAD,
				sway: at >= 8 && at < 34 ? 1 : at >= 40 ? (rock(at, 4).sway ?? 0) : 0,
				sink: at >= 8 && at < 34 ? (at % 8 < 4 ? 0 : 1) : 0,
				eyes: at >= 8 && at < 34 ? "closed" : at >= 40 ? "happy" : "open",
				mouth: at >= 40 ? "laugh" : "smile",
				props: [
					...bloomed(stage),
					...(at >= 8 && at < 34
						? [
								dots(
									mainInk(stage.cast.bloom.art),
									[0, 1, 2].map((index): Pixel => {
										const t = ((at + index * 4) % 12) / 12;
										return [Math.round(31 - 14 * t), Math.round(3 + 4 * t + Math.sin(t * 8 + index))];
									}),
								),
							]
						: []),
				],
				busy: true,
			}),
		},
		{
			// Everybody likes the sun.
			length: 80,
			when: "day",
			play: (at, stage) => ({
				...rock(at, 5),
				behind: sun(at, 80),
				look: [-1, -1],
				eyes: at % 40 < 26 ? "closed" : "happy",
				mouth: "smile",
				props: plant(TALL, stage.cast.bloom.art, ([-1, 0, 1, 0] as const)[Math.floor(at / 5) % 4] ?? 0),
				busy: true,
			}),
		},
		{
			// At night the lights come to it.
			length: 88,
			when: "night",
			play: (at, stage) => ({
				look: at < 60 ? [1, 1] : [0, -1],
				eyes: at > 30 && at < 60 ? "wide" : "open",
				mouth: at > 30 ? "laugh" : "smile",
				behind: stars(at, Math.min(4, Math.floor(at / 6))),
				props: [
					...plant(TALL, stage.cast.bloom.art),
					...glints([35, 2], at, 8),
					...[0, 1, 2, 3, 4, 5].flatMap((index) => {
						const angle = at * 0.12 + index * 1.05;
						const reach = Math.max(9, 34 - at * 0.7) + (at > 66 ? (at - 66) * 1.6 : 0);
						return (at + index * 3) % 10 < 7
							? stamp(["YY", "YY"], Math.round(35 + reach * Math.cos(angle)), Math.round(3 + reach * 0.6 * Math.sin(angle)))
							: [];
					}),
				],
				busy: true,
			}),
		},
	],
};
