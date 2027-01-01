import { AHEAD, breathe, burst, flip, glints, hopAt, picture, progress, rays, rise, standing, wisps, toward, between, type Act } from "../acting.ts";
import { dots, line, stamp, type Ink, type Layer, type Pixel, type Sword } from "../sprites.ts";

/** His sword in his raised right hand (on the left), pointing up. */
const raised = (sword: Sword | undefined): Array<Layer> =>
	sword
		? [
				...stamp(sword.blade, -5, 7 - sword.blade.length),
				line(sword.guard, [-5, 7], [-1, 7]),
				line(sword.grip, [-3, 8], [-3, 12]),
				line(sword.grip, [-2, 8], [-2, 12]),
				line(sword.pommel, [-3, 13], [-2, 13]),
			]
		: [];

/** What comes off a drawn blade, `age` frames after it left the sheath. Its point is around column -3, row -7. */
type Flourish = (age: number) => Array<Layer>;

/** He draws it, holds it up, and puts it back. */
const showing = (flourish: Flourish): Act => ({
	length: 80,
	play: (at, { sword }) => {
		if (at < 10) return { pose: "hold", eyes: "closed", mouth: "flat", sink: at > 6 ? 2 : 1, look: AHEAD, busy: true };
		if (at >= 66)
			return {
				pose: at < 70 ? "hold" : "sit",
				eyes: at < 70 ? "closed" : "happy",
				mouth: at < 70 ? "flat" : "smirk",
				sink: at < 68 ? 1 : 0,
				look: AHEAD,
				busy: true,
			};
		const age = at - 10;
		return {
			pose: "wave",
			mirror: true,
			beat: 0,
			drawn: true,
			look: age < 40 ? [-1, -1] : AHEAD,
			eyes: age < 6 ? "fierce" : age < 40 ? "open" : "calm",
			mouth: age < 6 ? "grit" : "smirk",
			held: [...raised(sword), ...(age < 8 ? glints([-3, -5], age * 2, 4, "E") : [])],
			props: age > 4 ? flourish(age - 4) : [],
			busy: true,
		};
	},
});

/** 淵天: rings of water run out from the blade. */
export const showKoi = showing((age) =>
	[0, 12, 24].flatMap((late): Array<Layer> => {
		const reach = (age - late) * 0.9;
		if (reach <= 2 || reach > 16) return [];
		return [
			dots(
				"A",
				Array.from({ length: 16 }, (_, index): Pixel => [-3 + reach * Math.cos(index * 0.393), 1 + reach * 0.45 * Math.sin(index * 0.393)]),
			),
		];
	}),
);

/** 勾罪: petals wind down around it. */
export const showLily = showing((age) => [
	dots(
		"H",
		Array.from({ length: 9 }, (_, index): ReadonlyArray<Pixel> => {
			const fall = (age + index * 5) % 30;
			const x = -3 + 8 * Math.cos(fall * 0.35 + index);
			return [
				[x, -9 + fall],
				[x + 1, -9 + fall],
			];
		}).flat(),
	),
]);

/** 飛宗: feathers come loose and sail off. */
export const showFeather = showing((age) =>
	[0, 7, 14, 21].flatMap((late, index): Array<Layer> => {
		const flown = age - late;
		return flown < 0 || flown > 28
			? []
			: stamp([".KK", "KU.", "S.."], Math.round(-6 - flown * 0.5), Math.round(-6 + index * 3 + 3 * Math.sin(flown * 0.3) + flown * 0.3));
	}),
);

/** 枯夜: lotus flowers open on the ground under it. */
export const showLotus = showing((age) =>
	[-16, -9, -2].flatMap((x, index): Array<Layer> => {
		const open = Math.min(3, Math.floor((age - index * 6) / 4));
		const bloom = [["..G.."], ["..T..", ".GGG."], [".T.T.", "TTSTT", ".GGG."]][open - 1];
		return bloom ? standing(bloom, x) : [];
	}),
);

/** 刳雲: lightning finds the point. */
export const showStorm = showing((age) => {
	const beat = age % 16;
	if (beat > 5) return [];
	const side = Math.floor(age / 16) % 2 ? 1 : -1;
	return [
		line("Y", [-2 + side * 6, -20], [-2 + side * 2, -14]),
		line("Y", [-2 + side * 2, -14], [-2 + side * 5, -13]),
		line("Y", [-2 + side * 5, -13], [-2, -8]),
		...(beat < 3 ? rays([-2, -6], 4, 7, "Y", 7) : []),
	];
});

/** 無銘: it still throws sparks. */
export const showForge = showing((age) => [
	...burst("S", [-3, -6], age % 10, age - (age % 10), 7),
	...burst("C", [-3, -4], (age + 5) % 10, age - (age % 10) + 9, 4),
]);

/** 夜無銘: straight out of the hot water. */
export const showSteam = showing((age) => [
	...wisps([-5, -5], age, 3),
	...wisps([0, -3], age + 9, 2),
	dots(
		"A",
		[0, 1, 2].map((index): Pixel => [-4 + index * 2, 4 + ((age + index * 6) % 16)]),
	),
]);

/** 淵天: a goldfish swims a lap around him, through the air. */
const GOLDFISH = [
	["HH...HHH..", "HHH.HHHHH.", ".HHHHEHHPH", ".HHHHEHHHH", "HHH.HHHHH.", "HH...SHH.."],
	["......HHH.", "HHH.HHHHH.", "HHHHHEHHPH", "HHHHHEHHHH", "HHH.HHHHH.", ".....SHH.."],
];
export const goldfish: Act = {
	length: 88,
	play: (at) => {
		const angle = Math.PI + at * 0.145;
		const x = Math.round(12 + 21 * Math.cos(angle));
		const y = Math.round(5 + 7 * Math.sin(angle));
		const rows = GOLDFISH[Math.floor(at / 3) % 2] ?? [];
		const front = Math.sin(angle) > 0;
		const fish = stamp(front ? flip(rows) : rows, x - 4, y - 2);
		return {
			look: toward([x, front ? 6 : y]),
			eyes: at > 78 ? "happy" : "open",
			mouth: at % 44 > 30 ? "laugh" : "smile",
			behind: front ? [] : fish,
			props: front ? fish : [],
			busy: true,
		};
	},
};

/** 淵天, after dark: one cut, and the ink in it is full of fish. */
const INK_FISH = [
	["KK..KKK..", "KKKKKKEK.", ".KKKKKKKK", "KKKKKKKK.", "KK..KKK.."],
	["....KKK..", "KKKKKKEK.", "KKKKKKKKK", "KKKKKKKK.", "....KKK.."],
];
export const inkCut: Act = {
	length: 96,
	play: (at, { sword }) => {
		if (at < 24)
			return {
				pose: "wave",
				mirror: true,
				beat: 0,
				look: [-1, 1],
				eyes: at < 12 ? "closed" : "fierce",
				mouth: "flat",
				sink: at > 18 ? 2 : 0,
				drawn: true,
				held: [...raised(sword), ...(at > 12 && at < 18 ? glints([-8, -6], at * 2, 3, "E") : [])],
				busy: true,
			};
		const age = at - 24;
		const arc = Array.from({ length: 30 }, (_, step): Pixel => {
			const angle = -2.4 + (step / 29) * 2.9;
			return [Math.round(6 + 24 * Math.cos(angle)), Math.round(8 + 19 * Math.sin(angle))];
		});
		const cut = age < 4 ? arc.slice(0, (age + 1) * 8) : age < 30 ? arc.filter((_, step) => (step * 7) % 30 > age - 4) : [];
		const fish = [0, 1, 2].flatMap((index): Array<Layer> => {
			const swum = age - 4 - index * 6;
			if (swum < 0 || swum > 44) return [];
			const angle = -2.2 + swum * 0.11;
			const here: Pixel = [6 + (22 + index * 2) * Math.cos(angle), 6 + (17 - index * 2) * Math.sin(angle)];
			return stamp(picture(INK_FISH, at + index, 3), Math.round(here[0]) - 4, Math.round(here[1]) - 2);
		});
		return {
			pose: age < 40 ? "wave" : "sit",
			mirror: false,
			beat: 0,
			sway: age < 6 ? 1 : 0,
			look: age < 10 ? [1, 1] : age < 60 ? [Math.floor(age / 12) % 2 ? 1 : -1, -1] : AHEAD,
			eyes: age < 10 ? "fierce" : age < 50 ? "open" : "happy",
			mouth: age < 6 ? "grit" : age < 50 ? "smirk" : "laugh",
			drawn: age < 40,
			held: age < 40 ? [line("V", [29, 8], [38, 1]), line("C", [29, 9], [38, 2]), ...stamp([".S", "S."], 28, 8)] : [],
			props: [
				dots("K", cut),
				dots(
					"K",
					cut.map(([x, y]) => [x + 1, y]),
				),
				dots(
					"H",
					cut.map(([x, y]) => [x, y + 1]),
				),
				...fish,
			],
			busy: true,
		};
	},
};

/** 勾罪: a red spider lily opens and lets go of its petals. */
const LILY = [
	["...H...", "...H..."],
	["..H.H..", "..HHH..", "...H..."],
	["H..H..H..", ".H.H.H...", "H.HHH.H..", ".HHSHH...", "...H....."],
	["T..T.T..T", ".T.HHH.T.", "T.HHHHH.T", ".HHSSSHH.", "H..HHH..H"],
];
export const spiderLily: Act = {
	length: 88,
	play: (at) => {
		const height = Math.min(10, Math.floor(at / 3));
		const stage = at < 30 ? -1 : Math.min(3, Math.floor((at - 30) / 4));
		const bloom = LILY[stage] ?? [];
		const falling =
			at < 62
				? []
				: [0, 1, 2, 3].map(
						(index): Pixel => [-11 + index * 2 + Math.round(2 * Math.sin((at + index * 5) * 0.4)), 5 + Math.floor(((at - 62) * (3 + index)) / 6)],
					);
		const shut = at >= 48 && at < 60;
		return {
			look: at < 78 ? [-1, 1] : AHEAD,
			eyes: shut ? "closed" : at >= 60 && at < 74 ? "happy" : "open",
			mouth: at >= 60 ? "smile" : "smile",
			sway: shut ? -1 : 0,
			props: [
				...(at < 84 && height > 0 ? [line("G", [-8, 20 - height], [-8, 20])] : []),
				...(at < 80 ? stamp(bloom, -12, 10 - bloom.length) : []),
				dots(
					"H",
					falling.filter(([, y]) => y <= 20),
				),
			],
			busy: true,
		};
	},
};

/** 勾罪, after dark: three small flames with something to say. */
const SOUL = [
	["...H...", "..HH...", ".HHHH..", "HHTTHH.", "HTPTPH.", "HTTTTH.", ".HHHH.."],
	["..H....", "...HH..", "..HHHH.", ".HHTTHH", ".HTPTPH", ".HTTTTH", "..HHHH."],
];
export const souls: Act = {
	length: 104,
	play: (at) => {
		const near = rise(at, 104, 12) / 12;
		const blown = at >= 52 && at < 66;
		const flames = [0, 1, 2]
			.filter((index) => !(index === 1 && blown))
			.map((index) => {
				const angle = at * 0.1 + index * 2.094;
				const reach = 19 + (1 - near) * 26;
				return { front: Math.sin(angle) > 0, layers: standing(picture(SOUL, at + index * 2, 3), 13 + reach * Math.cos(angle), 7 + 5 * Math.sin(angle)) };
			});
		return {
			behind: flames.filter(({ front }) => !front).flatMap(({ layers }) => layers),
			props: [
				...flames.filter(({ front }) => front).flatMap(({ layers }) => layers),
				...(at >= 48 && at < 54 ? [line("V", [18, 10], [24 + (at - 48) * 2, 7]), line("V", [18, 11], [25 + (at - 48) * 2, 11])] : []),
			],
			look: at < 46 ? [Math.floor(at / 8) % 2 ? 1 : -1, 1] : at < 66 ? [1, 1] : AHEAD,
			puffed: at >= 42 && at < 48,
			sway: at < 42 ? (at % 2 ? 1 : 0) : 0,
			sink: at < 42 ? 1 : breathe(at),
			eyes: at < 42 ? "wide" : at < 48 ? "closed" : at < 54 ? "squeezed" : at < 66 ? "happy" : at < 80 ? "wide" : "half",
			mouth: at < 42 ? "wavy" : at < 54 ? "open" : at < 66 ? "smirk" : at < 80 ? "open" : "flat",
			busy: true,
		};
	},
};

/** 飛宗: a crow takes his head for a perch. */
const CROW = ["...KKK....", "..KEKKK...", "SSKKKKKK..", "..KKKKKKKK", "...KKKKKKK", "....KKKK..", "....S.S..."];
const CROW_FLYING = [
	["K.......K.", "KK.....KK.", ".KKKKKKK..", "SSKKKKKKKK", "....KKK..."],
	["..........", "...KKKK...", ".KKKKKKKK.", "SSKKKKKKKK", "KK.......K"],
];
export const crow: Act = {
	length: 96,
	play: (at) => {
		const perched = at >= 22 && at < 70;
		if (perched) {
			const cawing = at >= 40 && at < 46;
			const pecking = at === 56 || at === 60;
			return {
				look: [0, -1],
				eyes: pecking ? "squeezed" : "open",
				mouth: pecking ? "open" : "flat",
				sink: pecking ? 2 : 1,
				worn: [
					...stamp(CROW, 8, pecking ? -3 : -4),
					...(cawing
						? [
								dots("N", [
									[4, -4],
									[5, -6],
									[3, -2],
								]),
							]
						: []),
				],
				busy: true,
			};
		}
		const flying = at < 22 ? between([-18, -14], [8, -4], at / 22) : between([8, -4], [44, -24], (at - 70) / 20);
		const age = at - 70;
		return {
			look: at < 90 ? toward([flying[0], -1]) : AHEAD,
			worn: [],
			mouth: at < 22 ? "open" : "smile",
			props: [
				...(at < 90 ? stamp(flip(CROW_FLYING[at % 2] ?? []), flying[0], flying[1]) : []),
				...(age >= 0 && age < 24 ? stamp(["..KK", ".KUK", "KUK.", "S..."], Math.round(2 - 3 * Math.sin(age * 0.4) - age / 3), -4 + age) : []),
			],
			busy: true,
		};
	},
};

/** 飛宗, after dark: he has put the feathers to use. */
const WING = [
	[
		"KK..............",
		"KKKK............",
		".KKKKKK.........",
		".KKKKKKKKK......",
		"..KKKUKKKKKKK...",
		"..KKKKKKUKKKKKK.",
		"...KK.KKKKKKKKKK",
		"...K..KK.KKKKKKK",
		".......K.KK.KKKK",
		"..........K..KKK",
	],
	[
		"................",
		"................",
		".............KKK",
		".........KKKKKKK",
		".....KKKKKKKKKKK",
		"..KKKKKKUKKKKKKK",
		"KKKKKUKKKKKKKKKK",
		"KKKKKKKK.KKKKKK.",
		"KK.KK.KK..KKK...",
		"K..K..K...K.....",
	],
];
export const wings: Act = {
	length: 100,
	play: (at) => {
		const open = at >= 14 && at < 88;
		const lift = open ? Math.round(Math.max(0, 9 * Math.sin(progress(at, 20, 84) * Math.PI))) + (at > 30 && at < 74 && at % 6 < 3 ? 1 : 0) : 0;
		const wing = WING[at % 6 < 3 ? 0 : 1] ?? [];
		const height = 3 - lift;
		return {
			lift,
			pose: lift > 0 ? "hop" : "sit",
			sink: lift > 0 ? 0 : at < 14 ? 2 : breathe(at),
			behind: open ? [...stamp(wing, -13, height), ...stamp(flip(wing), 23, height)] : [],
			look: lift > 5 ? [Math.floor(at / 12) % 2 ? 1 : -1, 1] : AHEAD,
			eyes: at < 14 ? "squeezed" : lift > 5 ? "open" : at >= 88 ? "happy" : "fierce",
			mouth: at < 14 ? "grit" : lift > 5 ? "laugh" : "flat",
			props: [
				...(at >= 12 && at < 18 ? burst("K", [-3, 10], at - 11, 3, 6) : []),
				...(at >= 12 && at < 18 ? burst("K", [29, 10], at - 11, 6, 6) : []),
				...[0, 1, 2, 3].flatMap((index) => {
					const age = at - 26 - index * 11;
					return age < 0 || age > 26
						? []
						: stamp(["..KK", ".KUK", "KK.."], Math.round([-10, 32, -5, 25][index] ?? 0) + Math.round(3 * Math.sin(age * 0.35)), 1 + Math.round(age * 0.7));
				}),
			],
			busy: true,
		};
	},
};

/** 枯夜: he blows bubbles. */
const BUBBLES = [["A"], [".A.", "A.A", ".A."], [".AAA.", "AE..A", "A...A", "A...A", ".AAA."]];
export const bubbles: Act = {
	length: 80,
	play: (at) => {
		if (at < 4 || at >= 76) return {};
		const blowing = at < 56 && at % 20 >= 6 && at % 20 < 14;
		const afloat = [8, 13, 28, 33, 48, 53].flatMap((born, index): Array<Layer> => {
			const age = at - born;
			if (age < 0 || age > 26) return [];
			const x = Math.round(-9 - age * (index % 2 ? 0.05 : 0.35) + Math.sin(age * 0.4 + index));
			const y = Math.round(3 - age * (index % 2 ? 0.7 : 0.4));
			if (age > 24)
				return [
					dots("A", [
						[x - 1, y],
						[x + 4, y + 1],
						[x + 1, y + 4],
					]),
				];
			return stamp(BUBBLES[Math.min(2, Math.floor(age / 3))] ?? [], x, y);
		});
		return {
			pose: "wave",
			mirror: true,
			beat: 1,
			look: [-1, blowing ? 1 : -1],
			mouth: blowing ? "open" : "laugh",
			puffed: at < 56 && at % 20 < 6,
			held: [line("C", [-1, 8], [-4, 5]), ...stamp([".C.", "C.C", ".C."], -7, 2)],
			props: afloat,
			busy: true,
		};
	},
};

/** 枯夜, after dark: a bed that only opens at night. */
export const lotus: Act = {
	length: 108,
	play: (at) => {
		const open = rise(at - 6, 94, 5, 4);
		const petal = (x: number, tall: number, lean: number, ink: Ink): Layer =>
			dots(
				ink,
				Array.from({ length: tall }, (_, step) => step).flatMap((step): Array<Pixel> => {
					const wide = Math.round(3.4 * Math.sin(((step + 1) / (tall + 1)) * Math.PI) ** 0.7);
					const middle = Math.round(x + (lean * step) / 4);
					return Array.from({ length: wide * 2 + 1 }, (_, column): Pixel => [middle - wide + column, 20 - step]);
				}),
			);
		const full = open >= 5;
		return {
			sink: full ? breathe(at, 28) : at < 30 ? 1 : 0,
			lift: Math.min(2, open),
			look: at < 26 ? [at % 12 < 6 ? -1 : 1, 1] : AHEAD,
			eyes: at < 26 ? "wide" : full && at < 88 ? "closed" : "calm",
			mouth: at < 26 ? "open" : "smile",
			behind:
				open > 0
					? [
							petal(-2, open * 3, -3 * (open / 5), "V"),
							petal(28, open * 3, 3 * (open / 5), "V"),
							petal(5, open * 4, -1, "V"),
							petal(21, open * 4, 1, "V"),
							petal(13, open * 4, 0, "V"),
						]
					: [],
			props:
				open > 0
					? [
							line("G", [-12, 20], [38, 20]),
							petal(-6, Math.round(open * 1.8), -3 * (open / 5), "T"),
							petal(32, Math.round(open * 1.8), 3 * (open / 5), "T"),
							petal(2, Math.round(open * 1.4), -2, "T"),
							petal(24, Math.round(open * 1.4), 2, "T"),
							petal(13, Math.round(open * 1.2), 0, "T"),
							...(full && at < 90
								? [
										dots(
											"Y",
											[0, 1, 2, 3, 4].map((index): Pixel => [-4 + index * 9 + 2 * Math.sin(at * 0.2 + index), 10 - ((at + index * 6) % 24)]),
										),
									]
								: []),
						]
					: [],
			busy: true,
		};
	},
};

/** 刳雲: a small storm of his own. */
const STORM = ["......VVVVVV........", "...VVVVVVVVVVVV.....", ".VVVVVVVVVVVVVVVVV..", "VVVVUUVVVVVVUUVVVVVV", ".UUUUUUUUUUUUUUUUUU."];
export const storm: Act = {
	length: 80,
	play: (at) => {
		if (at >= 76) return {};
		const x = Math.round(-22 + 25 * progress(at, 0, 16));
		const flash = (at >= 30 && at < 33) || at === 35;
		const after = at - 30;
		const rain = at >= 14 && at < 66 ? [2, 6, 10, 15, 19].map((column, index): Pixel => [x + column, -7 + ((at * 4 + index * 7) % 26)]) : [];
		return {
			worn: [],
			look: at < 16 ? [-1, -1] : [0, -1],
			eyes: flash ? "wide" : after >= 6 && after < 18 ? "squeezed" : at > 56 ? "happy" : "open",
			mouth: flash ? "open" : at > 56 ? "laugh" : "flat",
			lift: flash ? 3 : 0,
			sway: after >= 6 && after < 18 ? (at % 2 ? 1 : -1) : 0,
			sink: after >= 6 && after < 18 ? 2 : 0,
			props: [
				...(at < 68 ? stamp(at > 60 ? STORM.map((row) => row.replace(/U/g, "V")) : STORM, x, -12) : []),
				dots("A", rain),
				dots(
					"A",
					rain.map(([column, y]) => [column, y + 1]),
				),
				...(flash
					? stamp(
							["...YY", "..YY.", ".YYYY", "...YY", "..YY.", ".YY..", ".Y...", "Y...."].flatMap((row) => [row, row]),
							-8,
							-6,
						)
					: []),
			],
			busy: true,
		};
	},
};

/** 刳雲, after dark: it was not rain this time. */
export const frozen: Act = {
	length: 100,
	play: (at) => {
		const x = -4;
		const snowing = at < 40;
		const block = at >= 28 && at < 76;
		const flakes = [0, 1, 2, 3, 4, 5].map((index): Pixel => [x + 1 + index * 6 + Math.round(Math.sin((at + index * 3) * 0.4)), -5 + ((at + index * 7) % 24)]);
		const cracks =
			at < 58
				? []
				: (
						[
							[13, 0],
							[12, 1],
							[13, 2],
							[14, 3],
							[13, 4],
							[12, 5],
							[11, 6],
							[15, 4],
							[16, 5],
							[17, 6],
							[10, 7],
							[9, 8],
							[18, 7],
							[18, 8],
							[19, 9],
							[8, 9],
						] as const
					).slice(0, at - 58);
		const ice: Array<Pixel> = [];
		if (block) for (let y = -2; y <= 20; y += 1) for (let column = -3; column <= 28; column += 1) if ((column + y) % 3 === 0) ice.push([column, y]);
		if (at >= 76) {
			const cold = at < 92;
			return {
				worn: undefined,
				sway: cold ? (at % 2 ? 1 : -1) : 0,
				eyes: at < 80 ? "wide" : cold ? "squeezed" : "calm",
				mouth: cold ? "grit" : "smile",
				sink: cold ? 1 : 0,
				look: AHEAD,
				props: [...burst("A", [3, 10], at - 76, 3, 12), ...burst("E", [13, 6], at - 76, 5, 10), ...burst("A", [23, 10], at - 76, 8, 12)],
				busy: true,
			};
		}
		return {
			look: at < 28 ? [0, -1] : AHEAD,
			eyes: at < 12 ? "open" : at < 28 ? (at % 8 < 4 ? "half" : "open") : at < 52 ? "wide" : at % 6 < 3 ? "fierce" : "squeezed",
			mouth: at < 12 ? "open" : at < 28 ? "wavy" : at < 52 ? "flat" : "grit",
			sway: at >= 12 && at < 28 ? (at % 2 ? 1 : 0) : at >= 58 ? (at % 2 ? 1 : 0) : 0,
			sink: 0,
			held: block
				? [
						dots("A", ice),
						line("A", [-4, -3], [29, -3]),
						line("A", [-4, -3], [-4, 20]),
						line("A", [29, -3], [29, 20]),
						line("E", [-2, 0], [-2, 6]),
						line("E", [0, -1], [4, -1]),
						dots("E", [...cracks]),
						...(at < 34 ? glints([13, 6], at, 17, "E") : []),
					]
				: [],
			props: [
				...(at < 50
					? stamp(
							["....VVVVVVV.....VVVVV........", "..VVVVVVVVVVVVVVVVVVVVVVV....", "VVVVVVVVVVVVVVVVVVVVVVVVVVVVV", ".UUUUUUUUUUUUUUUUUUUUUUUUUUU."],
							at < 40 ? x : x + (at - 40) * 4,
							-13,
						)
					: []),
				...(snowing
					? [
							dots("V", flakes),
							dots(
								"A",
								flakes.map(([column, y]) => [column + 3, y + 5]),
							),
						]
					: []),
			],
			busy: true,
		};
	},
};

/** 無銘: he hammers on something that may become a sword. */
export const forge: Act = {
	length: 88,
	play: (at) => {
		if (at < 4) return {};
		const beat = (at - 4) % 12;
		const working = at < 64;
		const struck = working && beat >= 7;
		const glow: Ink = at < 52 ? "Y" : at < 60 ? "S" : "U";
		const hammer: Array<Layer> = !working
			? []
			: struck
				? [line("W", [-1, 9], [-6, 11]), ...stamp(["KKK", "KKK", "KKK", "KKK"], -9, 10)]
				: [line("W", [-1, 9], [-4, 1]), ...stamp(["KKKK", "KKKK", "KKKK"], -7, -2)];
		return {
			...(working ? { pose: "wave", mirror: true, beat: struck ? 1 : 0 } : {}),
			look: at < 80 ? [-1, 1] : AHEAD,
			eyes: struck && beat < 9 ? "squeezed" : at >= 64 && at < 80 ? "happy" : "open",
			mouth: at >= 64 ? "laugh" : struck ? "open" : "flat",
			sink: struck ? 2 : 0,
			held: hammer,
			props:
				at < 84
					? [
							...stamp([".UUUUUUUUU", "UUUUUUUUU.", "...KKKK...", "...KKKK...", "..KKKKKK.."], -13, 15),
							...stamp([glow.repeat(9)], -14, 14),
							...(working ? burst("Y", [-8, 13], beat - 7, at - beat, 6) : []),
						]
					: [],
			busy: true,
		};
	},
};

/** 無銘, after dark: a leaf comes down, and then two halves of it do. */
export const leafCut: Act = {
	length: 92,
	play: (at, { sword }) => {
		const leaf: Pixel = [Math.round(-10 + 4 * Math.sin(at * 0.22)), Math.round(-14 + at * 0.52)];
		const cut = at - 40;
		if (cut < 0)
			return {
				eyes: at < 34 ? "closed" : "fierce",
				mouth: "flat",
				sink: at < 34 ? breathe(at, 28) : 2,
				drawn: true,
				held: [line("K", [-3, 14], [6, 17]), line("K", [-4, 14], [5, 17]), ...stamp(["S", "S", "S"], 6, 15), line("W", [7, 17], [11, 18])],
				props: stamp(at % 12 < 6 ? ["..CC.", "CCCCC", ".CSCC", "..C.."] : [".CC..", "CCCCC", "CCSC.", "..C.."], leaf[0] - 2, leaf[1]),
				busy: true,
			};
		const half = Math.min(13, Math.floor(cut * 0.5));
		return {
			...(cut < 26 ? { pose: "wave", mirror: true, beat: 0 } : {}),
			sway: cut < 6 ? -1 : 0,
			look: cut < 26 ? [-1, 1] : AHEAD,
			eyes: cut < 6 ? "fierce" : cut < 26 ? "closed" : cut < 40 ? "calm" : "wink",
			mouth: cut < 6 ? "grit" : cut < 40 ? "flat" : "smirk",
			drawn: cut < 26,
			held: cut < 26 ? raised(sword) : [],
			props: [
				...(cut < 3 ? [line("E", [-24, 14], [6, 0]), line("Y", [-24, 15], [6, 1])] : cut < 6 ? [line("V", [-20, 12], [-2, 4])] : []),
				...(half < 13
					? [...stamp(["..C", "CCC", ".CS"], -14 - Math.floor(cut / 3), 7 + half), ...stamp(["C..", "CC.", "CC.", "C.."], -9 + Math.floor(cut / 3), 6 + half)]
					: []),
				...(cut < 2 ? rays([-10, 8], 3, 7, "Y", 8) : []),
			],
			busy: true,
		};
	},
};

/** 夜無銘: the blade gets its powder, and then he gets a look at himself. */
export const polishing: Act = {
	length: 100,
	play: (at) => {
		if (at < 4 || at >= 96) return {};
		const patting = at < 56;
		const x = 2 + (Math.floor(at / 8) % 5) * 5;
		const down = at % 8 >= 4;
		const shine = Math.round(-6 + progress(at, 58, 70) * 38);
		return {
			pose: "hold",
			look: patting ? [x < 10 ? -1 : x > 15 ? 1 : 0, 1] : AHEAD,
			sway: patting ? (x < 10 ? -1 : x > 15 ? 1 : 0) : 0,
			eyes: patting ? "open" : at < 72 ? "wide" : at < 84 ? "wink" : "happy",
			mouth: patting ? "flat" : at < 72 ? "open" : at < 84 ? "smirk" : "grit",
			held: [
				line("V", [-7, 15], [22, 15]),
				line(patting ? "U" : "V", [-6, 16], [22, 16]),
				...stamp(["S", "S", "S", "S"], 23, 14),
				line("K", [24, 15], [32, 15]),
				line("K", [24, 16], [32, 16]),
				...(patting
					? [
							...stamp([".CC.", "CCCC", ".CC.", ".WW."].reverse(), x, down ? 11 : 8),
							...(down
								? [
										dots("V", [
											[x - 1, 13],
											[x + 4, 13],
											[x - 2, 12 - (at % 4)],
											[x + 5, 12 - (at % 4)],
										]),
									]
								: []),
						]
					: []),
				...(at >= 58 && at < 72 ? stamp(["E.E", ".E.", "E.E"], shine, 14) : []),
				...(at >= 72 ? glints([8, 15], at, 14, "E") : []),
			],
			busy: true,
		};
	},
};

/** 夜無銘: a hot bath after work, with a duck. */
const TUB = [
	"DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD",
	".WWWWWDWWWWWWDWWWWWWDWWWWWWDWWW.",
	".WWWWWDWWWWWWDWWWWWWDWWWWWWDWWW.",
	".KKKKKKKKKKKKKKKKKKKKKKKKKKKKKK.",
	".WWWWWDWWWWWWDWWWWWWDWWWWWWDWWW.",
	".WWWWWDWWWWWWDWWWWWWDWWWWWWDWWW.",
];
export const bath: Act = {
	length: 96,
	play: (at) => {
		if (at < 6) return hopAt(at);
		if (at >= 90) return hopAt(at - 90);
		const bob = Math.floor(at / 6) % 2;
		const wisps = [0, 1, 2, 3].map((index): Pixel => {
			const age = (at + index * 6) % 24;
			return [-1 + index * 8 + Math.round(1.5 * Math.sin(age * 0.5)), 8 - Math.floor(age * 0.8)];
		});
		return {
			eyes: at < 14 ? "squeezed" : at % 48 > 40 ? "open" : "closed",
			mouth: at < 14 ? "open" : "smile",
			sink: breathe(at, 24),
			look: [-1, 1],
			held: [
				...stamp(["AAEAAAAAAAAEEAAAAAAAAAAAEAAAAA"], -2, 14),
				...stamp(["..YYY..", ".YPYYY.", "SSYYY.Y", "..YYYYY", "...YYY."], -2 + (Math.floor(at / 12) % 2), 10 + bob),
				...stamp(TUB, -3, 15),
			],
			props: [
				dots("N", wisps),
				dots(
					"N",
					wisps.map(([x, y], index) => [x + (index % 2 ? 1 : -1), y - 2]),
				),
				...burst("A", [2, 13], at - 6, 2, 6),
				...burst("A", [23, 13], at - 6, 8, 6),
			],
			busy: true,
		};
	},
};
