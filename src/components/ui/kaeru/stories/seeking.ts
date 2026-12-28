import { AHEAD, aboveGround, beam, between, burst, glints, hopAt, progress, rise, type Scene, type Stage } from "../acting.ts";
import { dots, line, stamp, type Ink, type KaeruLook, type Layer, type Pixel } from "../sprites.ts";

/** His card index stands on his right: four drawers of it. */
const LEFT = 31;
const WIDTH = 16;
const DRAWER = 5;
const BOARD = "D".repeat(WIDTH);
const FRONT = [`D${"W".repeat(14)}D`, `D${"W".repeat(5)}VVVV${"W".repeat(5)}D`, `D${"W".repeat(6)}SS${"W".repeat(6)}D`, `D${"W".repeat(14)}D`];
const CARDS = ["VV.CC.VV.TT.VV", "VV.CC.VV.TT.VV"];

/** The cabinet, with one drawer pulled `out` by up to three pixels. Then its cards stick up. */
function cabinet(drawer = -1, out = 0): Array<Layer> {
	const top = (index: number): number => 1 + index * DRAWER;
	return [
		...stamp([BOARD], LEFT, 0),
		...[0, 1, 2, 3].flatMap((index) => stamp([...FRONT, BOARD], LEFT, top(index))),
		...(drawer < 0 || out <= 0
			? []
			: [
					...stamp(
						Array.from({ length: out }, () => "K".repeat(14)),
						LEFT + 1,
						top(drawer),
					),
					...stamp(CARDS, LEFT + 1, top(drawer) + out - 2),
					...stamp(
						FRONT.map((row) => `${row.slice(0, 8)}${row.slice(7, 9)}${row.slice(8)}`),
						LEFT - 1,
						top(drawer) + out,
					),
				]),
	];
}

/** The glass in front of his eye, on the right of the picture, and the eye in it: as big as the glass. Row 0 is the top of his eyes. */
function glass([x]: KaeruLook, shut: boolean): Array<Layer> {
	const pupil = shut ? [] : stamp(["PPP", "PEP", "PPP", "PPP"], 19 + x, 1);
	return [
		line("W", [25, 6], [29, 10]),
		line("D", [25, 7], [28, 10]),
		...stamp(
			["...KKKKK...", ".KKEEEEEKK.", ".KEEEEEEEK.", "KEEEEEEEEEK", "KEEEEEEEEEK", "KEEEEEEEEEK", ".KEEEEEEEK.", ".KKEEEEEKK.", "...KKKKK..."].map(
				(row, index) => (shut ? row.replace(/E/g, index === 4 ? "P" : "H") : row),
			),
			15,
			-2,
		),
		...pupil,
	];
}

/** A sheet on its way from the drawer over his head to the floor on his left. */
function sheet(age: number, index: number): Array<Layer> {
	if (age < 0) return [];
	const t = progress(age, 0, 14);
	const [x, y] = between([36, 2], [-5 - (index % 3) * 4, 19 - (index % 2)], t);
	const at: Pixel = [x, y - Math.round(15 * Math.sin(t * Math.PI))];
	const flat = t === 1 || age % 4 < 2;
	return stamp(flat ? ["VVVVV", "VNNNV"] : ["VV", "VN", "VV", "NV"], at[0], Math.min(at[1], flat ? 19 : 17));
}

export const seeking: Scene = {
	rest: () => ({ props: cabinet(), look: [1, 1] }),
	acts: [
		{
			// Drawer by drawer, with the glass to his eye.
			length: 112,
			play: (at, { worn }: Stage) => {
				const drawer = [0, 2, 1, 3][Math.floor(at / 28) % 4] ?? 0;
				const beat = at % 28;
				const look: KaeruLook = beat < 20 ? [1, drawer < 2 ? 0 : 1] : [beat < 24 ? -1 : 0, 1];
				return {
					pose: "wave",
					look,
					mouth: beat > 19 ? "wavy" : "flat",
					sway: beat > 6 && beat < 20 ? 1 : 0,
					sink: drawer > 1 && beat < 20 ? 2 : 0,
					worn: [...worn, ...glass(look, beat === 22 || beat === 25)],
					props: cabinet(drawer, rise(beat, 24, 3)),
					busy: true,
				};
			},
		},
		{
			// He asks around, on a tin can with a string. Somebody answers.
			length: 92,
			play: (at) => {
				const talking = at < 40;
				const heard = at >= 66;
				const can: Pixel = [-7, 4];
				const wave = talking || (at > 48 && !heard) ? Math.round(Math.sin(at * 1.4)) : 0;
				return {
					pose: heard ? "cheer" : "wave",
					mirror: !heard,
					look: heard ? AHEAD : [-1, talking ? 1 : 0],
					eyes: heard ? "happy" : talking ? "open" : at % 14 < 7 ? "closed" : "open",
					mouth: heard ? "laugh" : talking ? (at % 6 < 3 ? "open" : "flat") : "smile",
					sway: heard ? 0 : -1,
					beat: heard && at % 4 < 2 ? 1 : 0,
					behind: heard ? [] : [line("N", [can[0], can[1] + 3], [-20, 7 + wave]), line("N", [-20, 7 + wave], [-34, 3 - wave])],
					props: [
						...cabinet(),
						...(heard ? stamp(["UUUUUU", "UVVVVU", "UUUUUU"], -9, 18) : stamp(["UUUUUU", "UCCCCU", "UCVVCU", "UCCCCU", "UUUUUU"], can[0], can[1])),
						...(heard && at < 82 ? glints([13, -4], at, 15) : []),
					],
					busy: true,
				};
			},
		},
		{
			// It is in here somewhere. The rest of it goes over his shoulder.
			length: 96,
			play: (at, { worn }: Stage) => {
				const digging = at < 62;
				return {
					pose: digging ? "back" : "sit",
					sway: digging ? (at % 8 < 4 ? 1 : 0) : 0,
					sink: digging && at % 8 < 4 ? 2 : 0,
					look: at < 78 ? [-1, 1] : AHEAD,
					eyes: at < 78 ? "wide" : "half",
					mouth: at < 78 ? "open" : "flat",
					worn: digging ? worn : stamp(["VVVVVVVVV", "VNNNNNVVV", "VVVVVVVVV", ".VNNNNNNV", ".VVVVVVVV"], 8, -2),
					props: [...cabinet(0, digging ? 3 : 0), ...[0, 1, 2, 3, 4, 5].flatMap((index) => sheet(at - 6 - index * 9, index))],
					busy: true,
				};
			},
		},
		{
			// This is it! It is not.
			length: 84,
			play: (at) => {
				const wrong = at >= 40;
				const gone = at - 58;
				const card = ["SSSSSSSSSS", "SVVVVVVVVS", "SVCCVNNNVS", "SVCCVNNVVS", "SVVVVVVVVS", "SSSSSSSSSS"];
				const flown: Pixel = [8 - gone * 3, 5 - Math.round(gone * 2.2 - (gone * gone) / 5)];
				return {
					pose: gone >= 0 ? "sit" : wrong ? "hold" : "cheer",
					beat: at % 4 < 2 ? 0 : 1,
					look: gone >= 0 ? [-1, gone < 10 ? 0 : 1] : [0, wrong ? 1 : -1],
					eyes: gone >= 0 ? "half" : wrong ? "open" : "happy",
					mouth: gone >= 0 ? "smirk" : wrong ? (at < 50 ? "flat" : "sad") : "laugh",
					lift: at < 12 ? (hopAt(at % 6).lift ?? 0) : 0,
					held: gone >= 0 ? [] : stamp(card, 8, wrong ? 13 : -10),
					props: [
						...cabinet(1, wrong ? 0 : 2),
						...(wrong ? [] : glints([13, -7], at, 11)),
						...(gone >= 0 && aboveGround([0, flown[1] + 5]) ? stamp(card, ...flown) : []),
					],
					busy: true,
				};
			},
		},
		{
			// A house of cards, while he is at it.
			length: 104,
			when: "day",
			play: (at) => {
				const built = Math.min(6, Math.floor(at / 10));
				const fell = at - 74;
				const roofs: ReadonlyArray<Pixel> = [
					[-18, 16],
					[-12, 16],
					[-6, 16],
					[-15, 11],
					[-9, 11],
					[-12, 6],
				];
				const inks: ReadonlyArray<Ink> = ["C", "T", "V"];
				return {
					pose: fell >= 0 && fell < 6 ? "hop" : at < 60 ? "wave" : "sit",
					mirror: at < 60,
					look: at < 60 || fell < 12 ? [-1, 1] : AHEAD,
					eyes: at < 60 ? "open" : fell < 0 ? "happy" : fell < 14 ? "wide" : "squeezed",
					mouth: at < 60 ? "flat" : fell < 0 ? "smile" : fell < 14 ? "open" : "grit",
					sink: at < 60 && at % 10 < 3 ? 1 : 0,
					lift: fell >= 0 && fell < 6 ? 2 : 0,
					props: [
						...cabinet(3, at < 60 ? 2 : 0),
						...(fell < 0
							? roofs.slice(0, built).flatMap(([x, y], index) => {
									const ink = inks[index % 3] ?? "V";
									return [...stamp([`..${ink}V..`, `..${ink}V..`, `.${ink}..V.`, `.${ink}..V.`], x, y), line("U", [x, y + 4], [x + 5, y + 4])];
								})
							: [...burst("V", [-10, 16], fell, 4, 10), ...burst("C", [-13, 14], fell - 1, 9, 6), ...stamp(["..VVV....CC.....", "VVVV.TTTT.VVVV.C"], -20, 19)]),
					],
					busy: true,
				};
			},
		},
		{
			// By lamplight. Something in there looks back.
			length: 100,
			when: "night",
			play: (at, { frame }: Stage) => {
				const seen = at >= 56;
				const shock = at - 60;
				const drawer = seen ? 2 : Math.floor(at / 14) % 4;
				const open = seen ? rise(at - 56, 44, 3) : 0;
				const lamp: ReadonlyArray<string> = [".KK.", "K..K", "KKKK", "KYYK", "KYYK", "KKKK"];
				return {
					...(shock >= 0 && shock <= 6 ? hopAt(shock) : {}),
					...(shock < 0 ? { pose: "wave" as const } : {}),
					look: shock > 20 ? AHEAD : [1, drawer < 2 ? 0 : 1],
					eyes: shock < 0 ? "open" : shock < 24 ? "wide" : "happy",
					mouth: shock < 0 ? "flat" : shock < 24 ? "open" : "laugh",
					behind: shock < 0 && frame % 9 !== 0 ? [beam(LEFT + 6, [2 + drawer * DRAWER - 1, 7], [5 + drawer * DRAWER, 9])] : [],
					props: [
						...cabinet(drawer, open),
						...stamp(lamp, shock < 0 ? 26 : 25, shock < 0 ? 8 : 15),
						// Two small eyes over the edge of the drawer. They blink too.
						...(open > 1
							? [dots("K", []), ...stamp(at % 16 < 2 ? ["GGGGGGGG", "GGGGGGGG"] : [".GG..GG.", "GYPGGYPG", "GGGGGGGG"], LEFT + 4, 8 + 3 - open)]
							: []),
					],
					busy: true,
				};
			},
		},
	],
};
