import { AHEAD, breathe, butterfly, flip, glints, progress, rise, stars, toward, wisps, type Act } from "../acting.ts";
import { scatter } from "@/components/ui/dither/dither.ts";
import { dots, line, stamp, type Ink, type Layer, type Pixel } from "../sprites.ts";

/** 葬送: a butterfly rests on his nose, and he does not dare to move. */
export const noseButterfly: Act = {
	length: 88,
	play: (at) => {
		const spot: Pixel = [13, 6];
		const here: Pixel =
			at < 28
				? [Math.round(-14 + 27 * (at / 28)), Math.round(-6 + 12 * (at / 28) + 4 * Math.sin(at * 0.6))]
				: at < 60
					? spot
					: [Math.round(13 - (at - 60) * 1.4), Math.round(6 - (at - 60) * 0.8 + 2 * Math.sin(at * 0.6))];
		const resting = at >= 28 && at < 60;
		return {
			look: resting ? AHEAD : toward(here),
			eyes: resting ? (at < 40 ? "wide" : "closed") : at > 76 ? "happy" : "open",
			mouth: resting ? "smile" : "smile",
			sink: resting ? 0 : breathe(at),
			props: at < 82 ? butterfly(here, at, resting) : [],
			busy: true,
		};
	},
};

/** 葬送, after dark: a spell with no use at all. It makes a field of flowers. */
const BLOSSOMS = [
	[".A.", "AYA", ".A.", ".G."],
	[".T.", "TYT", ".T.", ".G."],
	[".E.", "EYE", ".E.", ".G."],
];
export const flowerField: Act = {
	length: 104,
	play: (at) => {
		const cast = at >= 16;
		const flowers = Array.from({ length: 13 }, (_, index) => {
			const age = at - 20 - Math.abs(index - 6) * 3;
			const up = at > 92 ? Math.max(0, 4 - Math.floor((at - 92) / 2)) : Math.min(4, Math.floor(age / 2));
			return age < 0
				? []
				: stamp(
						(BLOSSOMS[index % 3] ?? []).slice(0, up),
						-20 + index * 4 + (index % 2),
						21 - up + (index % 3 === 1 ? 0 : -1) + (up < 4 ? 0 : (Math.floor(at / 8) + index) % 4 === 0 ? 1 : 0),
					);
		}).flat();
		return {
			pose: at < 34 ? "wave" : at < 60 ? "cheer" : "sit",
			mirror: true,
			beat: at < 16 ? 0 : at % 8 < 4 ? 0 : 1,
			look: at < 16 ? [-1, -1] : at < 60 ? [Math.floor(at / 10) % 2 ? 1 : -1, 1] : AHEAD,
			eyes: at < 16 ? "closed" : at < 40 ? "wide" : at < 80 ? "happy" : "calm",
			mouth: at < 16 ? "flat" : at < 40 ? "open" : "laugh",
			props: [
				...(at < 22 ? [...glints([-3, 6], at, 4 + at * 0.15), ...(at >= 14 ? [...stamp([".YYY.", "YEEEY", "YEEEY", ".YYY."], -6, 4)] : [])] : []),
				...flowers.map((layer) => layer),
				...(cast && at < 92
					? [
							dots(
								"A",
								[0, 1, 2, 3, 4, 5].map((index): Pixel => [-18 + index * 9 + 2 * Math.sin(at * 0.2 + index), 18 - ((at + index * 7) % 30) * 0.9]),
							),
						]
					: []),
			],
			busy: true,
		};
	},
};

/** Frames that a season lasts. There are four, and then it is spring again. */
const SEASON = 34;
const YEAR = SEASON * 4;
/** Spring, summer, autumn, winter: the leaves of the tree, and what comes down. Winter has no leaves. */
const LEAVES: ReadonlyArray<readonly [Ink, Ink]> = [
	["T", "V"],
	["G", "G"],
	["S", "W"],
];
const FALLING: ReadonlyArray<Ink> = ["T", "Y", "S", "A"];
const CROWN = ["....ooooo....", "..ooooooooo..", ".ooooooooooo.", "ooooooooooooo", "ooooooooooooo", ".ooooooooooo.", "...ooo.ooo..."];
const TRUNK = [
	"......W......",
	"..W...W...W..",
	"...W..W..W...",
	"....W.WWW....",
	".....WWD.....",
	"......WD.....",
	"......WD.....",
	"......WD.....",
	"......WD.....",
	"......WD.....",
	".....WWDD....",
];

/** The crown `at` this frame. A season does not change at once: leaf by leaf, over its last third. */
const crownAt = (at: number): Array<string> =>
	CROWN.map((row, y) =>
		[...row]
			.map((cell, x) => {
				if (cell === ".") return cell;
				const turning = progress(at % SEASON, SEASON * 0.66, SEASON);
				const season = (Math.floor(at / SEASON) + (scatter(y * 13 + x) < turning ? 1 : 0)) % 4;
				return LEAVES[season]?.[scatter(y * 7 + x * 3) < 0.25 ? 1 : 0] ?? ".";
			})
			.join(""),
	);

/** 葬送: a whole year goes by and he sits through it. Things grow on him. What he kept in his book is from the spring before. */
export const seasons: Act = {
	length: YEAR + 44,
	play: (at, { worn }) => {
		const season = Math.floor(at / SEASON) % 4;
		const after = at - YEAR;
		const snow = after >= 0 ? Math.max(0, 3 - Math.floor(after / 3)) : Math.min(3, Math.floor((at - SEASON * 3) / 7));
		const grass = at < SEASON * 3 ? Math.min(4, 1 + Math.floor(at / 14)) : after >= 0 ? 2 : 1;
		const moss = Math.floor(progress(at, SEASON, SEASON * 2.6) * 9);
		const reading = after >= 12;
		// Out of the ground, and back into it: what is under it is cut off.
		const buried = 16 - rise(at, YEAR + 44, 16, 0.5);
		const ink = FALLING[season] ?? "T";
		return {
			pose: reading ? "hold" : "sit",
			look: reading ? AHEAD : [0, 1],
			eyes: reading ? (after < 22 ? "open" : "happy") : after >= 6 ? "half" : "closed",
			mouth: after >= 22 ? "smile" : "flat",
			sink: breathe(at, 34),
			worn: [
				...worn,
				dots(
					"G",
					(
						[
							[2, 6],
							[3, 6],
							[2, 7],
							[22, 8],
							[23, 8],
							[23, 9],
							[22, 9],
							[1, 8],
							[3, 5],
						] as ReadonlyArray<Pixel>
					).slice(0, moss),
				),
				...(moss > 7 ? stamp([".T.", "TYT", ".T."], 21, 5) : []),
				...(snow > 0 ? stamp(["EEEE..........EEEEE", ".AA............AAA."], 3, 0) : []),
				...(snow > 1 ? stamp([".EEEEE", "EEEEEE"], 8, -5) : []),
			],
			held: reading
				? stamp(["CC...........CC", "CVVVVVV.VVVVVVC", "CVNNNVVVVVTVVVC", "CVVVVVVVVTYTVVC", "CVNNNVVVVVGVVVC", "CVVVVVVVVVGVVVC", "CCCCCCCCCCCCCCC"], 6, 12)
				: [],
			props: [
				...stamp(TRUNK, -25, 10 + buried),
				...stamp(crownAt(at), -25, 5 + buried),
				...(snow > 0 ? stamp([".EEE....EEE.", "AAAA....AAAA"], -24, 9) : []),
				// Grass, and then the snow over it.
				...Array.from({ length: 12 }, (_, index) => {
					const x = -26 + index * 5 + (index % 2);
					const tall = Math.max(1, grass - (index % 3));
					return line(season === 2 ? "S" : "G", [x, 20], [x, 21 - tall]);
				}),
				...(snow > 0 ? [line("E", [-28, 20], [-2, 20]), line("E", [26, 20], [36, 20]), ...(snow > 2 ? [line("A", [-24, 19], [-8, 19])] : [])] : []),
				dots(
					ink,
					Array.from({ length: season === 1 ? 5 : 12 }, (_, index): Pixel => {
						const age = (at + index * 7) % 32;
						// Fireflies go up. All the rest comes down.
						const y = season === 1 ? 17 - age * 0.7 : -11 + age;
						return [-27 + scatter(index * 5 + Math.floor((at + index * 7) / 32)) * 60 + 2 * Math.sin(age * 0.3 + index), y];
					}).filter(([, y]) => y <= 20),
				),
			],
			busy: true,
		};
	},
};

/** 夜葬送: a grimoire. Page three makes the letters come off. */
export const grimoire: Act = {
	length: 100,
	play: (at) => {
		if (at < 4 || at >= 96) return {};
		const loose = at >= 28 && at < 78;
		const shut = at >= 80;
		const letters = Array.from({ length: 9 }, (_, index): Layer => {
			const age = (at - 28 + index * 4) % 36;
			const angle = age * 0.22 + index * 0.7;
			return dots(
				index % 3 ? "C" : "Y",
				loose && at - 28 + index * 4 >= 0
					? [
							[13 + (4 + age * 0.45) * Math.cos(angle), 13 - age * 0.75],
							[14 + (4 + age * 0.45) * Math.cos(angle), 13 - age * 0.75],
							[13 + (4 + age * 0.45) * Math.cos(angle), 12 - age * 0.75],
						]
					: [],
			);
		});
		const flipping = at >= 14 && at < 26 && at % 4 < 2;
		return {
			pose: "hold",
			look: at < 28 ? [Math.floor(at / 5) % 2 ? 1 : -1, 1] : loose ? [0, -1] : AHEAD,
			eyes: at < 28 ? "open" : at < 60 ? "wide" : shut ? (at < 86 ? "squeezed" : "calm") : "happy",
			mouth: at < 28 ? "flat" : loose ? "open" : shut ? "smirk" : "laugh",
			sink: at === 80 ? 2 : 0,
			held: [
				...(shut
					? stamp(["CCCCCCCCC", "CCCSSSCCC", "CCSCCCSCC", "CCCSSSCCC", "CCCCCCCCC"], 9, 14)
					: stamp(
							[
								"CC...........CC",
								"CVVVVV...VVVVVC",
								`CVNNNVVVVV${loose ? "VVV" : "NNN"}VC`,
								`CV${loose ? "VVV" : "NNN"}VVVVVNNNVC`,
								"CVVVVVVVVVVVVVC",
								"CCCCCCCCCCCCCCC",
							],
							6,
							13,
						)),
				...(flipping ? [line("V", [13, 13], [16, 9]), line("V", [14, 13], [17, 9])] : []),
			],
			props: [...letters, ...(at === 80 || at === 81 ? [line("N", [6, 11], [4, 9]), line("N", [20, 11], [22, 9])] : [])],
			busy: true,
		};
	},
};

/** 夜葬送: a staff with a light at its head, and lights come up around it. */
const SPARKLE = [
	["..Y..", ".YEY.", "..Y.."],
	["..Y..", "..Y..", "YYEYY", "..Y..", "..Y.."],
];
export const staff: Act = {
	length: 80,
	play: (at) => {
		if (at < 4 || at >= 76) return {};
		const bright = at >= 26 && at < 62;
		const star = SPARKLE[bright && at % 6 < 3 ? 1 : 0] ?? [];
		const rays = bright
			? Array.from({ length: 6 }, (_, index): Pixel => {
					const age = (at + index * 4) % 16;
					const angle = index * 1.05 + 0.4;
					return [-3 + Math.cos(angle) * (3 + age * 0.7), -5 + Math.sin(angle) * (3 + age * 0.5) - age * 0.3];
				})
			: [];
		return {
			pose: "wave",
			mirror: true,
			beat: 0,
			look: [-1, -1],
			eyes: bright && at > 40 ? "happy" : "open",
			mouth: bright ? "laugh" : "flat",
			slung: [],
			behind: [line("W", [-3, -2], [-3, 20])],
			held: [...stamp(["S.S", "SSS"], -4, -3), ...stamp(star, star.length > 3 ? -5 : -4, star.length > 3 ? -8 : -7), dots("C", rays)],
			busy: true,
		};
	},
};

/** 旅路: he blows on a dandelion. */
export const dandelion: Act = {
	length: 72,
	play: (at) => {
		const blowing = at >= 24 && at < 34;
		const left = at < 26 ? 9 : Math.max(0, 9 - (at - 26));
		const head: ReadonlyArray<Pixel> = [
			[-6, 7],
			[-8, 8],
			[-4, 8],
			[-9, 10],
			[-3, 10],
			[-8, 12],
			[-4, 12],
			[-6, 13],
			[-6, 10],
		];
		const flying = head.slice(left).flatMap(([x, y], index): Array<Layer> => {
			const age = at - 26 - (9 - left - index);
			return age > 26 ? [] : stamp(["V.V", ".V.", ".N."], Math.round(x - age * 0.7), Math.round(y - age * 0.45 + Math.sin(age * 0.5 + index)));
		});
		return {
			look: at < 62 ? [-1, at > 34 ? -1 : 1] : AHEAD,
			eyes: blowing ? "closed" : "open",
			puffed: at >= 18 && at < 24,
			mouth: blowing ? "open" : at > 34 ? "laugh" : "smile",
			sway: blowing ? -1 : 0,
			props: [
				line("G", [-6, 11], [-6, 20]),
				dots("G", [
					[-7, 18],
					[-8, 17],
					[-5, 19],
				]),
				dots("S", [[-6, 11]]),
				...head.slice(0, left).flatMap(([x, y]) => stamp([".V.", "VVV", ".V."], x - 1, y - 1)),
				...flying,
			],
			busy: true,
		};
	},
};

/** 旅路, after dark: supper by the fire. He looks away for one moment. */
export const campfire: Act = {
	length: 112,
	play: (at) => {
		const flame =
			at % 4 < 2
				? ["....Y.....", "...YS..Y..", "..YSSYYS..", ".YSSHSSSY.", ".SSHHHHSS.", "DDWWDDWWDD"]
				: [".....Y....", "..Y..SY...", "..SYYSSY..", ".YSSSHSSY.", ".SSHHHHSS.", "WWDDWWDDWW"];
		const roast: Ink = at < 34 ? "V" : at < 54 ? "S" : "K";
		const burning = at >= 54 && at < 70;
		const away = at >= 38 && at < 56;
		const eating = at >= 78 && at < 98;
		return {
			...(at < 78 ? { pose: "wave", mirror: true, beat: 1 } : {}),
			behind: [...stars(at, Math.min(5, Math.floor(at / 6)))],
			look: away ? [1, -1] : at < 78 ? [-1, 1] : AHEAD,
			eyes: burning ? (at < 58 ? "open" : "wide") : eating ? "closed" : at >= 98 ? "happy" : "open",
			puffed: at >= 62 && at < 66,
			mouth: burning ? (at < 58 ? "smile" : at >= 66 ? "open" : "flat") : eating ? (at % 4 < 2 ? "flat" : "wavy") : at >= 98 ? "blep" : "smile",
			sway: at >= 66 && at < 70 ? -1 : 0,
			props: [
				...stamp(flame, -17, 15),
				dots(
					"Y",
					[0, 1, 2].map((index): Pixel => [-14 + index * 3 + Math.sin(at * 0.4 + index), 14 - ((at + index * 6) % 16) * 0.8]),
				),
				...(at < 74
					? [
							line("D", [-2, 10], [-9, 10]),
							...stamp([roast.repeat(3), roast.repeat(3), roast.repeat(3)], -12, 9),
							...(burning && at < 68 ? stamp(at % 2 ? [".Y.", "YSY", "SHS"] : ["Y..", "SYS", "SHS"], -12, 6) : []),
							...(at >= 68 ? wisps([-11, 7], at, 3) : []),
						]
					: []),
			],
			busy: true,
		};
	},
};

/** 夜旅路: the map. It was the right way up before. */
export const map: Act = {
	length: 104,
	play: (at) => {
		if (at < 4) return {};
		const gone = at - 66;
		const sheet = [
			"VVVVVVVVVVVVVVVVVV",
			"VGGVVVVAAVVVVVHVVV",
			"VGGGVVAAVVVVVHVHVV",
			"VVGVVAAVVSVVVVHVVV",
			"VVVVAAVVVVSVVVSVVV",
			"VVVAAVVGGVVSVSVVVV",
			"VVAAVVGGGGVVSVVVVV",
			"VVAVVVVGGVVVVVVVVV",
			"VVVVVVVVVVVVVVVVVV",
		];
		const turned = at >= 26 && at < 48;
		if (gone < 0)
			return {
				pose: "hold",
				sway: turned ? (at < 40 ? 1 : 0) : 0,
				look: [at % 16 < 8 ? -1 : 1, 1],
				eyes: at < 26 ? "open" : turned ? "half" : "wide",
				mouth: at < 26 ? "flat" : turned ? "wavy" : "open",
				held: stamp(turned ? flip([...sheet].reverse()) : sheet, 4, 11 + (at === 25 || at === 48 ? 1 : 0)),
				props: at > 56 ? [2, 8, 14].map((y, index) => line("N", [34 - ((at * 4 + index * 9) % 50), y], [40 - ((at * 4 + index * 9) % 50), y])) : [],
				busy: true,
			};
		return {
			look: gone < 22 ? [-1, -1] : AHEAD,
			...(gone < 14 ? { pose: "cheer", beat: gone % 4 < 2 ? 0 : 1 } : {}),
			eyes: gone < 14 ? "wide" : gone < 26 ? "half" : "happy",
			mouth: gone < 14 ? "open" : gone < 26 ? "flat" : "laugh",
			props: gone < 20 ? stamp(gone % 6 < 3 ? sheet.slice(1, 7) : sheet.slice(2, 5), 2 - gone * 2, Math.round(8 - gone * 1.1 + 2 * Math.sin(gone))) : [],
			busy: true,
		};
	},
};

/** 夜旅路: a paper lantern on a stick, lit for whoever is still walking. */
export const lantern: Act = {
	length: 80,
	play: (at) => {
		if (at < 4 || at >= 76) return {};
		const lit = at > 18 && at !== 21 && at !== 22;
		const swing = Math.round(Math.sin(at * 0.25));
		const paper: Ink = lit ? "Y" : "V";
		return {
			pose: "wave",
			mirror: true,
			beat: 0,
			look: at < 30 ? [-1, 1] : AHEAD,
			eyes: at > 22 && at < 40 ? "happy" : "open",
			mouth: lit ? "laugh" : "flat",
			held: [
				line("W", [-1, 10], [-8, 2]),
				line("K", [-8, 3], [-8, 4]),
				...stamp(
					["..KKK..", ".PPPPP.", "PPSPSPP", "PPPPPPP", "PPSPSPP", ".PPPPP.", "..KKK.."].map((row) => row.replace(/P/g, paper)),
					-11 + swing,
					5,
				),
			],
			props:
				lit && at % 6 < 4
					? [
							dots("Y", [
								[-14 + swing, 8],
								[-2 + swing, 6],
								[-8 + swing, 15],
								[-13 + swing, 12],
							]),
						]
					: [],
			busy: true,
		};
	},
};
