import { AHEAD, between, breathe, burst, glints, progress, rays, rise, toward, type Act } from "../acting.ts";
import { dots, line, stamp, type Layer, type Pixel } from "../sprites.ts";

/** 朱: a koi leaps right over him. */
const KOI_UP = ["..HH..", ".HHEH.", ".EHHH.", "HHEH..", ".HH...", "HH.H.."];
const KOI_DOWN = [...KOI_UP].reverse();
const KOI_FLAT = ["H..HHHH..", "HHHEEHHP.", "HH.HHHEH.", "H...HH..."];
export const koiLeap: Act = {
	length: 56,
	play: (at) => {
		const t = progress(at, 10, 34);
		const [x] = between([-13, 0], [33, 0], t);
		const y = Math.round(19 - 32 * Math.sin(t * Math.PI));
		const shape = t < 0.3 ? KOI_UP : t < 0.7 ? KOI_FLAT : KOI_DOWN;
		const airborne = at >= 10 && at < 34;
		return {
			look: airborne ? toward([x, y]) : at < 10 ? [-1, 1] : AHEAD,
			eyes: at > 38 ? "happy" : "open",
			mouth: airborne ? "open" : at > 38 ? "laugh" : "smile",
			props: [
				...(at < 12
					? [
							dots(
								"A",
								[-14, -12, -11, -9, -8, -6].map((column) => [column + (at % 4 < 2 ? 0 : 1), 20] as const),
							),
						]
					: []),
				...(airborne ? stamp(shape, x - 3, y - 3) : []),
				...burst("A", [-11, 19], at - 10, 3),
				...burst("A", [34, 19], at - 34, 5),
			],
			busy: airborne,
		};
	},
};

/** 朱, after dark: three fireworks, and he only turns around for the applause. */
export const fireworks: Act = {
	length: 92,
	play: (at) => {
		const shells = (
			[
				[0, [-10, -8], "H"],
				[20, [13, -13], "S"],
				[40, [-4, -14], "C"],
			] as const
		).flatMap(([start, [x, y], ink]): Array<Layer> => {
			const age = at - start;
			if (age < 0 || age > 30) return [];
			if (age < 10) return [line("S", [x, Math.round(20 + ((y - 20) * age) / 10)], [x, Math.min(20, Math.round(23 + ((y - 20) * age) / 10))])];
			const reach = Math.min(9, 1 + (age - 10) * 1.4);
			const sparks = (count: number, far: number, drop: number): Array<Pixel> =>
				Array.from({ length: count }, (_, index) => [x + far * Math.cos((index / count) * 6.283), y + far * 0.9 * Math.sin((index / count) * 6.283) + drop]);
			const drop = Math.max(0, age - 18) * 0.5;
			return [dots(ink, sparks(14, reach, drop)), dots("Y", sparks(9, reach * 0.6, drop)), ...(age < 13 ? rays([x, y], 1, 4, "E", 8) : [])];
		});
		const watching = at < 72;
		return {
			pose: watching ? "back" : "cheer",
			beat: at % 6 < 3 ? 0 : 1,
			sway: watching ? (at < 20 ? -1 : at < 46 ? 0 : -1) : 0,
			sink: watching && at % 20 === 10 ? 1 : 0,
			look: AHEAD,
			eyes: "happy",
			mouth: "laugh",
			behind: shells,
			busy: true,
		};
	},
};

/** 藍: a swallow comes by, and he waves at it. */
const SWALLOW = [
	["....KK......", "....KKK.....", ".....KKK....", "K...KKKKKK..", ".KKKKKKKKEKS", "K..VVVVVKTT.", "....VVV....."],
	["............", "............", "K...KKKKKK..", ".KKKKKKKKEKS", "K..VKKVVKTT.", "....KKK.....", "...KK......."],
];
export const swallow: Act = {
	length: 60,
	play: (at) => {
		const x = Math.round(-20 + at * 1.5);
		const y = Math.round(-7 + 5 * Math.sin(at * 0.16));
		const here = at < 46;
		return {
			...(at > 14 && at < 52 ? { pose: "wave", beat: at % 6 < 3 ? 0 : 1, mouth: "laugh" } : {}),
			look: here ? toward([x + 6, y - 1]) : AHEAD,
			props: here ? stamp(SWALLOW[Math.floor(at / 3) % 2] ?? [], x, y) : [],
			busy: here,
		};
	},
};

/** 藍, after dark: a white cloth goes into the vat and comes out blue. */
const PATTERN = ["CCCCCCCC", "CCVCCVCC", "CVCVVCVC", "CCVCCVCC", "CCCCCCCC", "CCVCCVCC", "CVCVVCVC", "CCVCCVCC", "CCCCCCCC"];
export const dyeing: Act = {
	length: 92,
	play: (at) => {
		if (at >= 88) return {};
		const deep = at < 14 ? 0 : at < 24 ? at - 14 : at < 44 ? 10 : Math.max(0, 54 - at);
		const cloth = (at < 24 ? PATTERN.map((row) => row.replace(/C/g, "V")) : PATTERN).slice(0, Math.max(0, 9 - Math.max(0, deep - 1)));
		const shown = at >= 54;
		return {
			pose: "wave",
			mirror: true,
			beat: deep > 4 ? 1 : 0,
			look: [-1, 1],
			eyes: shown ? (at < 66 ? "wide" : "happy") : "open",
			mouth: shown ? "laugh" : deep > 0 ? "flat" : "smile",
			sway: deep > 4 ? -1 : 0,
			props: [
				line("W", [-16, -1 + deep], [-4, -1 + deep]),
				...stamp(cloth, -14, deep),
				...(shown
					? [
							dots(
								"C",
								[0, 1, 2].map((index): Pixel => [-13 + index * 3, 9 + ((at + index * 3) % 6)]),
							),
							...glints([-10, 4], at, 8, "E"),
						]
					: []),
				...stamp(
					["DDDDDDDDDDDDDD", "XCXCCXCCXCXCCX".replace(/X/g, at % 8 < 4 ? "X" : "C"), ".DDDDDDDDDDDD.", ".DWDDWDDWDDWD.", ".DWDDWDDWDDWD.", "..DDDDDDDDDD.."],
					-17,
					15,
				),
				...(deep > 8
					? [
							dots("C", [
								[-15 + (at % 5), 13 - (at % 3)],
								[-7, 13 - ((at + 1) % 4)],
							]),
						]
					: []),
			],
			busy: true,
		};
	},
};

/** 抹茶: a bowl of tea, in both hands. */
export const tea: Act = {
	length: 80,
	play: (at) => {
		if (at < 4 || at >= 76) return {};
		const sipping = (at >= 22 && at < 34) || (at >= 50 && at < 60);
		const lift = sipping ? 5 : 0;
		const steam: Array<Pixel> = [0, 1, 2].flatMap((wisp): Array<Pixel> => {
			const rise = (at + wisp * 5) % 14;
			return [[10 + wisp * 3 + Math.round(Math.sin(rise * 0.6)), 14 - Math.floor(rise / 2)]];
		});
		return {
			pose: "hold",
			eyes: sipping ? "closed" : at >= 34 && at < 46 ? "happy" : at >= 60 ? "happy" : "open",
			look: [0, 1],
			mouth: at >= 34 && at < 46 ? "laugh" : "smile",
			sink: at === 34 || at === 35 ? 2 : breathe(at, 16),
			held: [...stamp(["GGGGGGGG", "DWWWWWWD", "DWVWWVWD", ".DWWWWD.", "..DDDD.."], 9, 15 - lift), ...(sipping ? [] : [dots("N", steam)])],
			busy: true,
		};
	},
};

/** 抹茶, after dark: dumplings for the moon. The moon does not eat, so. */
const MOON = [
	"...YYYYY...",
	".YYYYYYYYY.",
	".YYYYSYSYY.",
	"YYYYYSYSYYY",
	"YYYYYSSSYYY",
	"YYYYSSSSYYY",
	"YYYSSSSYYYY",
	".YYYSSSYYY.",
	".YYYYYYYYY.",
	"...YYYYY...",
];
export const moonViewing: Act = {
	length: 100,
	play: (at) => {
		const eaten = at < 30 ? 0 : Math.min(3, 1 + Math.floor((at - 30) / 18));
		const since = at < 30 ? 99 : (at - 30) % 18;
		const chewing = eaten > 0 && at < 86 && since > 3;
		const balls: ReadonlyArray<Pixel> = [
			[-9, 9],
			[-11, 12],
			[-7, 12],
			[-13, 15],
			[-9, 15],
			[-5, 15],
		];
		return {
			behind: stamp(MOON, -17, 3 - rise(at, 100, 16)),
			look: at < 16 ? [-1, -1] : at < 30 ? [-1, 1] : AHEAD,
			eyes: at < 30 ? "open" : chewing ? "closed" : at > 84 ? "happy" : "open",
			mouth: at < 16 ? "open" : at < 30 ? "smirk" : chewing ? (at % 4 < 2 ? "flat" : "smile") : at > 84 ? "smile" : "yawn",
			puffed: false,
			props: [
				...balls.slice(eaten).flatMap(([x, y]) => stamp([".VV.", "VVVV", "VVVU", ".UU."], x - 2, y - 1)),
				...(since < 3 && at < 86 ? stamp([".VV.", "VVVV", "VVVU", ".UU."], Math.round(-6 + since * 6), 9 - since) : []),
				...stamp(["WWWWWWWWWWWWWWWW", "...DDDDDDDDDD...", "...DDDDDDDDDD..."], -17, 18),
			],
			busy: true,
		};
	},
};

/** 桜: a petal lands on his nose, and he sneezes. */
export const sneeze: Act = {
	length: 72,
	play: (at) => {
		const landed = at >= 26;
		const spot: Pixel = [12, 7];
		const [x, y] = landed ? spot : between([-6, -14], spot, at / 26);
		const petal = (px: number, py: number): Array<Layer> => stamp(["TT.", ".TT"], px, py);
		if (at < 34)
			return {
				look: landed ? [0, 1] : toward([x, y]),
				eyes: landed ? "wide" : "open",
				mouth: "flat",
				props: petal(x + (landed ? 0 : Math.round(3 * Math.sin(at * 0.4))), y),
				busy: true,
			};
		// Ah… ah…
		if (at < 46) return { eyes: at % 6 < 3 ? "half" : "closed", mouth: "yawn", sink: at % 6 < 3 ? 1 : 0, props: petal(12, at % 6 < 3 ? 8 : 7), busy: true };
		// …choo!
		if (at < 49)
			return {
				eyes: "squeezed",
				mouth: "open",
				sink: 2,
				sway: at % 2 ? 1 : -1,
				props: [...burst("T", [13, 12], at - 45, 9, 10), ...burst("V", [13, 14], at - 45, 4, 5)],
				busy: true,
			};
		return { eyes: at < 56 ? "wide" : "happy", mouth: at < 56 ? "flat" : "smile", props: burst("T", [13, 12], at - 45, 9, 10), busy: true };
	},
};

/** 桜, after dark: the wind has plans for all those petals. */
export const petalStorm: Act = {
	length: 96,
	play: (at) => {
		const ring = Array.from({ length: Math.min(16, Math.floor(at / 2)) }, (_, index) => {
			const angle = at * 0.32 + index * 0.9;
			const reach = 12 + (index % 5) * 2.4;
			return {
				front: Math.sin(angle) > 0,
				layers: stamp(index % 3 ? ["TT", ".T"] : ["TT"], Math.round(13 + reach * Math.cos(angle)), Math.round(19 - index * 1.5 + 2.5 * Math.sin(angle))),
			};
		});
		if (at < 50)
			return {
				behind: ring.filter(({ front }) => !front).flatMap(({ layers }) => layers),
				props: ring.filter(({ front }) => front).flatMap(({ layers }) => layers),
				look: [Math.floor(at / 4) % 2 ? 1 : -1, 1],
				eyes: at < 24 ? "open" : "crossed",
				mouth: at < 24 ? "open" : "wavy",
				sway: at > 16 ? (at % 4 < 2 ? 1 : -1) : 0,
				busy: true,
			};
		if (at < 78)
			return {
				eyes: at % 12 < 2 ? "closed" : "open",
				look: at < 62 ? AHEAD : at % 8 < 4 ? [-1, 1] : [1, 1],
				worn: [],
				sink: 1,
				held: stamp(
					[
						"...........TT.TTT...........",
						".......TTTTTVTTTTTTT........",
						"....TTTTVTTTTTTTVTTTTTT.....",
						"..TTTTTTTTTXTTTTTTTTTTTTT...",
						".TTTVTTTXTTTTTTVTTTXTTTTTTT.",
						"TTTTTTTTTTTVTTTTTTTTTTVTTTTT",
						"TTXTTTVTTTTTTTXTTTTTTTTTTXTT",
						"TTTTTTTTXTTTTTTTTTVTTTTTTTTT",
						"TTTVTTTTTTTXTTTTTTTTTXTTVTTT",
					],
					-1,
					12,
				),
				busy: true,
			};
		return {
			pose: "cheer",
			beat: at % 4 < 2 ? 0 : 1,
			lift: [0, 4, 6, 4][at - 78] ?? 0,
			eyes: "happy",
			mouth: "laugh",
			props: [...burst("T", [4, 14], at - 78, 3, 12), ...burst("V", [13, 12], at - 78, 5, 8), ...burst("T", [22, 14], at - 78, 8, 12)],
			busy: true,
		};
	},
};

/** 金墨: an ensō in one stroke, and gold leaf settles on it. */
export const enso: Act = {
	length: 80,
	play: (at) => {
		const drawn = Math.floor(progress(at, 6, 34) * 40);
		const point = (step: number): Pixel => {
			const angle = 1.9 + (step / 42) * Math.PI * 2;
			return [Math.round(-10 + 6 * Math.cos(angle)), Math.round(8 + 6 * Math.sin(angle))];
		};
		const stroke = Array.from({ length: drawn }, (_, step) => step);
		const ring: Array<Layer> = [
			dots("K", stroke.map(point)),
			dots(
				"K",
				stroke.filter((step) => step < 26).map((step): Pixel => [point(step)[0] + 1, point(step)[1]]),
			),
		];
		const gold = stroke.filter((step) => at > 38 && (step * 7) % 10 < Math.min(4, (at - 38) / 4)).map(point);
		const [tipX, tipY] = point(drawn);
		const drawing = at >= 4 && at < 36;
		return {
			...(drawing ? { pose: "wave", mirror: true, beat: at % 8 < 4 ? 0 : 1, look: [-1, 1], mouth: "flat" } : at < 74 ? { eyes: "happy", mouth: "smile" } : {}),
			behind: at < 74 ? [...ring, dots("S", gold)] : [],
			props: drawing ? [line("W", [tipX + 1, tipY - 1], [tipX + 5, tipY - 5]), dots("K", [[tipX, tipY]])] : [],
			busy: drawing,
		};
	},
};

/** 金墨, after dark: a broken bowl, mended with gold. */
export const mending: Act = {
	length: 96,
	play: (at) => {
		const apart = at < 22 ? 3 : Math.max(0, 3 - Math.floor((at - 22) / 3));
		const seam: ReadonlyArray<Pixel> = [
			[-10, 11],
			[-9, 12],
			[-10, 13],
			[-11, 14],
			[-10, 15],
			[-9, 16],
			[-10, 17],
			[-8, 12],
			[-7, 13],
			[-12, 14],
			[-13, 13],
		];
		const mended = Math.max(0, Math.floor((at - 34) / 3));
		const drawing = at >= 34 && at < 68;
		const [tipX, tipY] = seam[Math.min(seam.length - 1, mended)] ?? [-10, 12];
		return {
			...(drawing ? { pose: "wave", mirror: true, beat: at % 6 < 3 ? 0 : 1 } : {}),
			look: at < 84 ? [-1, 1] : AHEAD,
			eyes: at < 22 ? "half" : drawing ? "open" : at >= 68 ? "happy" : "open",
			mouth: at < 22 ? "sad" : at >= 68 ? "laugh" : "flat",
			props: [
				...stamp(["AAAAA..", "AAEAAA.", "AAAAA..", ".AAAA..", ".AAAAA.", "..AAAA.", "...AA.."], -16 - apart, 11),
				...stamp([".AAAAAA", "AAAAAAA", ".AAAAEA", ".AAAAA.", "AAAAAA.", ".AAAA..", ".AA...."], -10 + apart, 11 + (apart > 1 ? 1 : 0)),
				...stamp(["AAAAAA"], -13, 18),
				...stamp(["WWWWWWWWWWWWWW", ".DD........DD."], -17, 19),
				...(apart === 0 ? [dots("S", seam.slice(0, mended))] : []),
				...(drawing ? [line("W", [tipX + 1, tipY - 1], [tipX + 5, tipY - 5]), dots("Y", [[tipX, tipY]])] : []),
				...(at >= 70 ? glints([-10, 13], at, 9, "Y") : []),
			],
			busy: true,
		};
	},
};
