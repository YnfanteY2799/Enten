import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { Ink } from "./sprites.ts";

/** A small drawing in ink letters, one string per row. */
export type Rows = ReadonlyArray<string>;

/** How the thing he hunts comes in. */
export type PreyWay = "flutter" | "dart" | "fall" | "rise";
/** What it does to him once it is down. */
export type Taste = "sing" | "hot" | "zap" | "burp" | "sneeze" | "gleam" | "spit" | "float" | "fast" | "savour" | "puff" | "glow";
/** How it ends when he pulls something out of the water. */
export type HaulEnd = "squirt" | "free" | "shine" | "play" | "eat" | "wear" | "bite" | "sad" | "zap" | "tug" | "steal";
/** What his flower does when it is done. */
export type BloomEnd = "petals" | "sing" | "light" | "bite" | "float" | "drop" | "wilt" | "pop" | "rain" | "shoot";
/** How the thing in the box comes out. */
export type GiftWay = "peek" | "fly" | "jump" | "play" | "glow" | "burst" | "march";
/** How the thing in the sky goes by. */
export type FlyWay = "glide" | "flap" | "float" | "zoom" | "letter" | "rise";
/** What happens in his dream. */
export type DreamWay = "ride" | "chase" | "rain" | "eat";
export type HatName = "kabuto" | "kasa" | "wizard" | "biker" | "hardhat" | "bouncer";

/**
 * Who and what a palette puts into Kaeru's stories. The scenes are the same places everywhere; what turns up in them, and how it goes, is
 * the palette's.
 */
export type Cast = {
	/** What he hunts: two pictures of it, facing right. */
	prey: { art: readonly [Rows, Rows]; way: PreyWay; taste: Taste };
	/** What is on the hook, hanging from its first row. */
	haul: { art: Rows; end: HaulEnd };
	/** The flower in his pot. */
	bloom: { art: Rows; end: BloomEnd };
	/** What is in the box. */
	gift: { art: Rows; way: GiftWay };
	/** What passes through the sky, facing right: one picture, or two that take turns. */
	flyer: { art: ReadonlyArray<Rows>; way: FlyWay };
	/** What he stands guard with: the end of a pole, and a hat. `lit`: the end is a lamp. */
	guard: { tip: Rows; shaft: Ink; hat: HatName; lit?: boolean };
	dream: DreamWay;
};

const NOTE_WINGS = [
	["VV.CCC", ".VVC.C", "..CCCC", "..CC.C"],
	["...CCC", ".VVC.C", "VVCCCC", "..CC.C"],
] as const;

export const CASTS: Record<EntenPalette, Cast> = {
	shu: {
		prey: {
			art: [
				["..VV.V.", "HHHHHHK", "..VV.V."],
				[".V.V...", "HHHHHHK", ".V.V..."],
			],
			way: "dart",
			taste: "fast",
		},
		haul: { art: ["..HH..", ".HPEH.", ".HEEH.", "HHHHHH", ".EEHH.", ".HHEH.", "..HH..", ".HHHH.", ".H..H."], end: "squirt" },
		bloom: { art: ["....H....", ".H.HHH.H.", ".HHHSHHH.", "HHHSSSHHH", ".HHHSHHH.", "..HHHHH..", ".HH.W.HH."], end: "petals" },
		gift: { art: ["H.......H", "HH.....HH", "HHHHHHHHH", "HPPHHHPPH", "HHHHHHHHH", "EEEHPHEEE", ".EEEEEEE.", "..EEEEE.."], way: "peek" },
		flyer: {
			art: [
				[".HHHHHHHHHH.", "EHPHHVHHVHHH", "EHHHVHHVHH..", ".HHHHHHHHHHH"],
				[".HHHHHHHHH..", "EHPHHVHHVHH.", "EHHHVHHVHHHH", ".HHHHHHHHH.."],
			],
			way: "float",
		},
		guard: { tip: ["..VV..", "..VV..", ".VVUU.", ".VVUU.", ".VVUU.", "..HH..", ".HHHH."], shaft: "W", hat: "kabuto" },
		dream: "ride",
	},
	ai: {
		prey: {
			art: [
				["CC.CC", "CXKXC", ".CKC.", "CC.CC"],
				[".C.C.", ".XKX.", ".CKC.", ".C.C."],
			],
			way: "flutter",
			taste: "spit",
		},
		haul: { art: ["...NN...", "..CNNC..", ".CCNCCC.", "CENCCNCC", "CECNNCCC", "CCCNNCCX", ".CNCCNX.", "..XXXX.."], end: "shine" },
		bloom: { art: ["..CCCCC..", ".CCCECCC.", "CCCEEECCC", "CCEEYEECC", "CCCEEECCC", ".CCCECCC.", "..XCCCX.."], end: "petals" },
		gift: { art: ["VV.......VV", ".VVV...VVV.", "..VVVVVVV..", "SV.VVVVV...", ".VVVVUVVVVV", "....VU....."], way: "fly" },
		flyer: {
			art: [
				["....HH.......", "....HHH......", ".....HHHH....", "HH..HHHHHHH..", ".HHHHHHHHHHHV", "....BBBB...S."],
				[".............", ".............", "HH..HHHHHHH..", ".HHHHHHHHHHHV", "....HHHHB..S.", "...HHHB......"],
			],
			way: "flap",
		},
		guard: { tip: ["U....U", "U....U", "UU..UU", ".UUUU.", "..UU..", "..CC.."], shaft: "W", hat: "kasa" },
		dream: "chase",
	},
	matcha: {
		prey: {
			art: [
				[".HHHH..", "HKHKHKK", "HHKHHKK", ".K.K.K."],
				["VV..VV.", ".HHHHKK", "HKHHKKK", ".K.K.K."],
			],
			way: "flutter",
			taste: "savour",
		},
		haul: { art: ["...HH...", "..HPPH..", "HH.HH.HH", ".HGGGGH.", ".GDGGDG.", ".GGDDGG.", ".GDGGDG.", ".HGGGGH.", "HH....HH"], end: "free" },
		bloom: { art: ["...GG....", ".GGGGG...", "GGVVGGGG.", "GGVSVGGGG", ".GGVGGVVG", "..GGGGVSV", "...GG.GV."], end: "drop" },
		gift: { art: ["DD.....DD", "DWDDDDDWD", ".WWWWWWW.", ".KKWWWKK.", ".KPWWWPK.", ".WWWKWWW.", "..WVVVW..", ".WVVVVVW."], way: "peek" },
		flyer: {
			art: [
				["........GG.", "...GGGGGGGG", ".GGGHHHHGG.", "GGHHGGGGG..", "WGGGGG....."],
				["GG.........", "GGGGGGG....", ".GGHHHHGG..", "..GGGGHHGGW", "....GGGGG.."],
			],
			way: "glide",
		},
		guard: { tip: ["..DD..", "..DD..", ".WWWW.", ".WSWW.", "WWSWSW", "WSWWSW", "WSW.SW"], shaft: "W", hat: "kasa" },
		dream: "eat",
	},
	sakura: {
		prey: {
			art: [
				["..VV..", ".VVVV.", "SKSKSS", "SKSKSP", ".SKSS."],
				["......", ".V..V.", "SKSKSS", "SKSKSP", ".SKSS."],
			],
			way: "flutter",
			taste: "puff",
		},
		haul: { art: ["..TT..", ".TPTT.", ".TTTTT", "TTVTTT", "TVTTTT", ".TTVTT", "..TTT.", ".TTTT.", ".T..T."], end: "free" },
		bloom: { art: ["..TT.TT..", ".TTTTTTT.", "TTVTTTVTT", "TTTTVTTTT", ".TVTTTTT.", "TTT.W.TTT", "....WW..."], end: "petals" },
		gift: { art: ["...TT...", ".TT..TT.", ".TTSSTT.", "TT.SS.TT", "T.TTTT.T", "..T..T.."], way: "burst" },
		flyer: { art: [["TT..........", "TXTTT.......", ".TXTTTTT....", ".TTXXTTTTTT.", "..TTTXXXXXXX", "...XXTT.....", "....XX......"]], way: "letter" },
		guard: { tip: ["......TT......", "...TTTTTTTT...", ".TTTVTTTTVTTT.", "TTTVTTTTTTVTTT", "TT..TT..TT..TT"], shaft: "D", hat: "kasa" },
		dream: "rain",
	},
	kinzumi: {
		prey: {
			art: [
				["SS.SS", "SYKYS", ".SKS.", "SS.SS"],
				[".S.S.", ".YKY.", ".SKS.", ".S.S."],
			],
			way: "flutter",
			taste: "gleam",
		},
		haul: { art: ["..SSSS..", ".SYSSSS.", "SYSSSSSS", "SSSKKSSS", "SSSKKSSS", "SSSSSSSS", ".SSSSSS.", "..SSSS.."], end: "shine" },
		bloom: { art: ["...KKK...", ".KKSKKKK.", "KKKKKSKKK", "KSKKKKKK.", ".KKK.KKK.", "..DD.KSKK", "...DDKKK."], end: "light" },
		gift: { art: ["V.....V..", "VTV.VTV..", "VVVVVVV.V", "VPVVVPV.V", "VVVTVVV.V", "HHHSHHHVV", "VVSSSVV..", "VVSSSVV.."], way: "peek" },
		flyer: {
			art: [
				["....SS.......", "....SYS......", ".....SYSS....", "SS..SSSSSSS..", ".SSSSSSSSSSSS", "....SSSS...K."],
				[".............", ".............", "SS..SSSSSSS..", ".SSSSSSSSSSSS", "....SYSS...K.", "...SYS......."],
			],
			way: "flap",
		},
		guard: { tip: ["..SSSSSS..", ".SKSKKSKS.", "SKSKSSKSKS", ".SSKSSKSS.", "...SSSS...", "....KK...."], shaft: "K", hat: "kabuto" },
		dream: "rain",
	},
	jazz: {
		prey: { art: NOTE_WINGS, way: "flutter", taste: "sing" },
		haul: { art: ["...SS...", "...SS...", ".KKSSKK.", ".SSSSSS.", ".KKSSKK.", "...SS...", "..SSSS..", ".SYSSSS.", "SSSSSSSS"], end: "play" },
		bloom: { art: ["SS.....SS", "SYSSSSSSS", ".SYYYSSS.", ".SSYSSSS.", "..SSSSS..", "...SSS...", "....S...."], end: "sing" },
		gift: { art: ["D.....D..", "DD...DD..", "DDDDDDD.D", "KKKKKKK.D", "DKKDKKD.D", "DDDTDDDDD", ".DDDDDD.."], way: "play" },
		flyer: { art: [["VV..........", "VNVVV.......", ".VKVVKVV....", ".VKKNKKVVVV.", "..VVVNNNNNNN", "...UUVV.....", "....UU......"]], way: "glide" },
		guard: { tip: [".UUUU.", "UKUKUU", "UUKUKU", "UKUKUU", ".UUUU.", ".CCCC.", "..KK.."], shaft: "K", hat: "bouncer" },
		dream: "chase",
	},
	"jazz-night": {
		prey: {
			art: [
				["NN.NN", "NKNKN", ".NKN.", "..N.."],
				[".N.N.", ".KNK.", ".NKN.", "..N.."],
			],
			way: "flutter",
			taste: "sneeze",
		},
		haul: { art: ["..KKKK..", ".KUKKKK.", "KUKCCKKK", "KKCEECKK", "KKCEECKK", "KKKCCKUK", ".KKKKUK.", "..KKKK.."], end: "play" },
		bloom: { art: ["..HHHH...", ".HBBBHH..", "HBHHHBHH.", "HBHBHBHH.", "HHBBBHHH.", ".HHHHHH..", "..GHHG..."], end: "sing" },
		gift: { art: ["K.....K..", "KK...KK..", "KKKKKKK.K", "KYPKYPK.K", "KKKTKKK.K", ".KKKKKKKK", ".KKKKKKK."], way: "peek" },
		flyer: { art: [["....KK.KK...", "...KKKKKKK..", "...KKKKKKK..", "...CCCCCCC..", ".KKKKKKKKKKK"]], way: "float" },
		guard: { tip: ["..CC..", ".CYYC.", ".CYYC.", ".CYYC.", "KKKKKK", "..KK.."], shaft: "K", hat: "bouncer" },
		dream: "rain",
	},
	tokyo: {
		prey: {
			art: [
				["...EH", "..WWN", ".WDWW", "WWWGW", ".WWWW"],
				[".HE..", "..NWW", ".WWWD", ".WGWW", ".WWWW"],
			],
			way: "fall",
			taste: "hot",
		},
		haul: { art: [".W..W.", ".WWWW.", "..WW..", ".WWWW.", "WDWWDW", "WWDDWW", "WDWWDW", ".WPWW.", "..WW.."], end: "eat" },
		bloom: { art: ["....V....", "...VVV...", "..VVVVV..", ".VVKKKVV.", "VVVKKKVVV", "GG.KKK.GG", ".GGGGGGG."], end: "drop" },
		gift: { art: ["..HHHHH..", ".HHHHHHH.", "HHVVHVVHH", "HVPVHVPVH", "HHVVHVVHH", "HVVKKKVVH", ".HSSSSSH.", "..HHHHH.."], way: "jump" },
		flyer: { art: [["....VVVVVVVVVVV....", "..VVKVVKVVKVVKKVV..", ".CCCCCCCCCCCCCCCCC.", "VVVVVVVVVVVVVVVVVVV", "..UU.UU....UU.UU..."]], way: "zoom" },
		guard: { tip: [".HHHH.", ".HYYH.", ".HYYH.", ".EEEE.", ".HHHH.", ".HHHH.", "..KK.."], shaft: "K", hat: "hardhat" },
		dream: "eat",
	},
	"tokyo-jazz": {
		prey: {
			art: [
				["VV...VV", ".CCCCC.", "CECCCEC", "CCKKKCC"],
				[".......", "VCCCCCV", "CECCCEC", "CCKKKCC"],
			],
			way: "flutter",
			taste: "sing",
		},
		haul: { art: ["..KKKKKK..", "..K....K..", "CCCCCCCCCC", "CKKCSSCKKC", "KUUKCCKUUK", "KUUKCCKUUK", "CKKCCCCKKC", "CCCCCCCCCC"], end: "play" },
		bloom: { art: ["..S.S.S..", ".SSSSSSS.", "SSKKKKKSS", ".SKWDWKS.", "CSKDWDKSC", "CCKKKKKCC", "..S.S.S.."], end: "sing" },
		gift: { art: ["KKKKKKKKK", "KKKUUUKKK", "KKUKKKUKK", "KKUKCKUKK", "KKUKKKUKK", "KKKUUUKKK", "KKKKKKKKK"], way: "play" },
		flyer: {
			art: [
				["..KKKKKKKK..", "KKUUKCCKUUKK", "..KKKKKKKK.."],
				["..KKKKKKKK..", "KUUKKCEKKUUK", "..KKKKKKKK.."],
			],
			way: "zoom",
		},
		guard: { tip: ["KKKKKK", "KUUUUK", "KUCCUK", "KUUUUK", "KKKKKK", "..KK.."], shaft: "K", hat: "bouncer" },
		dream: "chase",
	},
	"tokyo-night": {
		prey: {
			art: [
				["CC.CC", "CECEC", ".CKC.", "HH.HH"],
				[".C.C.", ".ECE.", ".CKC.", ".H.H."],
			],
			way: "flutter",
			taste: "glow",
		},
		haul: { art: ["...HH...", "..HHHH..", ".HHHHHH.", ".HEHHEH.", ".HPHHPH.", "HHHHHHHH", "H.HHHH.H", "H.H..H.H", ".H.HH.H."], end: "squirt" },
		bloom: { art: ["...HHH...", ".CH...HC.", "C.H.E.H.C", "C..HHH..C", "C.H.E.H.C", ".CH...HC.", "...HHH..."], end: "light" },
		gift: { art: ["KKKKKKKKKKK", "KCEEEEEEECK", "KCEHEEHEECK", "KCEEEEEEECK", "KKKKKKKKKKK"], way: "glow" },
		flyer: {
			art: [
				["KKKKKKKKKKKK.", "......K......", "K...HHHHHH...", "KHHHHHHCCCH..", "....HHHHCCH..", "....K..K.....", "...KKKKKKK..."],
				["...KKKKKK....", "......K......", ".K..HHHHHH...", "KHHHHHHCCCH..", "....HHHHCCH..", "....K..K.....", "...KKKKKKK..."],
			],
			way: "float",
		},
		guard: { tip: ["HHHHHHH", "HKKKKKH", "HKCCCKH", "HKCKCKH", "HKKKKKH", "HHHHHHH", "...K..."], shaft: "K", hat: "hardhat" },
		dream: "rain",
	},
	"tokyo-jazz-night": {
		prey: {
			art: [
				["..S..", ".SES.", "SSSSS", ".SSS.", ".S.S."],
				["..S..", ".SSS.", "SSESS", ".SSS.", "S...S"],
			],
			way: "fall",
			taste: "float",
		},
		haul: { art: [".KKKKKKK.", ".KKKKKKK.", ".KKKKKKK.", ".KKKKKKK.", ".CCCCCCC.", "KKKKKKKKK"], end: "wear" },
		bloom: { art: ["....S....", "....S....", ".SSSYSSS.", "..SYEYS..", "..SSYSS..", ".SS...SS.", ".S.....S."], end: "pop" },
		gift: { art: ["....N....", "..UVUVU..", ".VUVEVUV.", "UVEVUVUVU", "VUVUVEVUV", ".VUVUVUV.", "..UVUVU.."], way: "glow" },
		flyer: { art: [["....HHHHHHHH....", "HH.HHCCCCCCHH...", ".HHHCCEEEECCHHH.", "HH.HHCCCCCCHH...", "....HHHHHHHH....", ".......KKKK....."]], way: "float" },
		guard: { tip: ["SSSSSSS", "S.SSS.S", "S.SSS.S", ".SSSSS.", "..SSS..", "...S...", "..SSS.."], shaft: "S", hat: "bouncer" },
		dream: "ride",
	},
	frieren: {
		prey: {
			art: [
				["AA.AA", "AEKEA", ".AKA.", "AA.AA"],
				[".A.A.", ".EKE.", ".AKA.", ".A.A."],
			],
			way: "rise",
			taste: "float",
		},
		haul: { art: [".WWWWWWWW.", "WWWWWWWWWW", "SSSSSSSSSS", ".E.E.E.E..", "..TTTTTT..", ".E.TT.E.E.", "WWWWSSWWWW", "WWWWWWWWWW"], end: "bite" },
		bloom: { art: ["..A.A.A..", ".AAAEAAA.", "AAEAAAEAA", ".AAAYAAA.", "AAEAAAEAA", ".AAAEAAA.", "..A.A.A.."], end: "petals" },
		gift: { art: ["E.E.E.E.E", "TTTTTTTTT", "TTPTTTPTT", "TTTTTTTTT", "E.ETTTE.E", "..TTT....", "..TTT...."], way: "jump" },
		flyer: {
			art: [
				["....BB........", "....BHB.......", ".....BHB..II..", "H....HHHHHHPH.", ".HHHHHHHHHHHHH", "....HH.HH....."],
				["..............", "..........II..", "H....HHHHHHPH.", ".HHHHHHBHHHHHH", "....HHBHB.....", ".....BB......."],
			],
			way: "flap",
		},
		guard: {
			tip: ["...KKK...", "..K...K..", ".KKKKKKK.", "..YYEYY..", "..YEEEY..", "..YYEYY..", ".KKKKKKK.", "...WWW..."],
			shaft: "W",
			hat: "wizard",
			lit: true,
		},
		dream: "chase",
	},
	"frieren-night": {
		prey: {
			art: [
				["N.....Y..", ".NN..YYY.", "..NNYYEYY", ".....YYY.", "......Y.."],
				[".........", "NNN..YYY.", "..NNYYEYY", ".NN..YYY.", "........."],
			],
			way: "fall",
			taste: "glow",
		},
		haul: { art: ["...SSS..", ".SSYS...", "SSYS....", "SYS.....", "SYS.....", "SSYS...S", ".SSYSSS.", "...SSS.."], end: "wear" },
		bloom: { art: ["....V....", "..C.V.C..", "...VYV...", "VVVYEYVVV", "...VYV...", "..C.V.C..", "....V...."], end: "light" },
		gift: { art: ["CCCC...CCCC", "CVVVC.CVVVC", "CVNVVCVVNVC", "CVVNVCVNVVC", "CVNVVCVVNVC", "CCCCCCCCCCC"], way: "fly" },
		flyer: { art: [["........CC...", ".......CCCC..", ".....CCCCCCCC", ".......IIP...", "S.....HHHH...", "SSWWWWWWWWWWW", "S............"]], way: "glide" },
		guard: {
			tip: ["....S....", "...CCC...", "..CCCCC..", ".CYYEYYC.", ".CYEEEYC.", ".CYYEYYC.", "..CCCCC..", "...WWW..."],
			shaft: "W",
			hat: "wizard",
			lit: true,
		},
		dream: "ride",
	},
	journey: {
		prey: {
			art: [
				["....G.G", ".GGGGGP", "GGGGGGG", "G.G.G.."],
				["...GG.G", "GGGGGGP", ".GGGGGG", "G...G.."],
			],
			way: "dart",
			taste: "fast",
		},
		haul: { art: ["DDDDD...", "WWWWW...", "WSWWW...", "WWWWW...", "WWWWWWW.", "WWWWWWWW", "DDDDDDDD"], end: "sad" },
		bloom: { art: ["..V.V.V..", ".V.VVV.V.", "V.VVVVV.V", ".VVVNVVV.", "V.VVVVV.V", ".V.VVV.V.", "..V.V.V.."], end: "float" },
		gift: { art: ["....WW....", "...WSSW...", "..WWWWWW..", "WWWWWWWWWW", "VV......VV", ".VVV..VVV."], way: "fly" },
		flyer: {
			art: [["...HHHHHH...", ".HHCCHHCCHH.", "HHHCCHHCCHHH", "HHHCCHHCCHHH", ".HHCCHHCCHH.", "..HHCHHCHH..", "...N.NN.N...", "....WWWW....", "....DDDD...."]],
			way: "rise",
		},
		guard: { tip: ["..WWWWWWW.", ".WWWWWWWWW", "WWDDDDDWWW", ".WWWWWWWWW", "..WWWWWWW."], shaft: "D", hat: "kasa" },
		dream: "ride",
	},
	"journey-night": {
		prey: {
			art: [
				[".N.N.", "..K..", ".YYY.", "YYEYY", ".YYY."],
				["N...N", "..K..", "..K..", ".YSY.", "..Y.."],
			],
			way: "rise",
			taste: "glow",
		},
		haul: { art: ["...KK...", "..KKKK..", ".YYYYYY.", "YYSYYSYY", "YSYEEYSY", "YYSYYSYY", ".YYYYYY.", "..KKKK.."], end: "shine" },
		bloom: { art: ["..GGGGG..", "...HHH...", "..HHYHH..", ".HHYYYHH.", ".HHYEYHH.", "..HHYHH..", "....H...."], end: "light" },
		gift: { art: ["....Y....", "Y..YEY..Y", ".Y..Y..Y.", "...Y.Y...", ".Y..Y..Y."], way: "burst" },
		flyer: { art: [["..VVVVVV..", ".VVYYYYVV.", ".VYYYYYYV.", ".VYYSSYYV.", ".VVYSSYVV.", "..DDDDDD.."]], way: "rise" },
		guard: { tip: ["..KKK..", ".YYYYY.", ".YSYSY.", ".YYYYY.", ".YSYSY.", "..KKK.."], shaft: "W", hat: "kasa" },
		dream: "rain",
	},
	akira: {
		prey: {
			art: [
				[".HHHVV.", "HIHHVVV", "HHHHVVV", ".HHHVV."],
				["..HHV..", ".HIHVV.", ".HHHVV.", "..HHV.."],
			],
			way: "dart",
			taste: "fast",
		},
		haul: { art: ["..KKKKK..", ".KKUUUKK.", "KKU.K.UKK", "KU..H..UK", "KUKHHHKUK", "KU..H..UK", "KKU.K.UKK", ".KKUUUKK.", "..KKKKK.."], end: "sad" },
		bloom: { art: [".HHH.HHH.", "HHEHHHEHH", "HEHEHEHEH", "TTTTTTTTT", "HEHEHEHEH", "HHHHHHHHH", ".HHHHHHH."], end: "bite" },
		gift: { art: ["...EEE...", ".EEEEEEE.", "EEEEEEEEE", "EEEEEEEEE", "EEEEEEEEE", ".EEEEEEE.", "...EEE..."], way: "burst" },
		flyer: {
			art: [["VV............", "VVV...........", "VVVV..HHHHH...", ".VVVVVVVVVVVV.", "SVVHHHVVVVVKKV", "..VVVVVVVVVV..", "....VVV......."]],
			way: "zoom",
		},
		guard: { tip: [".HHHHH.", "HHEEEHH", "HEEEEEH", "HEEEEEH", "HHEEEHH", ".HHHHH."], shaft: "U", hat: "biker" },
		dream: "ride",
	},
	"akira-night": {
		prey: {
			art: [
				["CC...CC", "..KKK..", ".KKHKK.", "..KKK.."],
				[".C...C.", "..KKK..", ".KKEKK.", "..KKK.."],
			],
			way: "dart",
			taste: "zap",
		},
		haul: { art: ["...CC...", "..CKKC..", "..CKKC..", "...CKKC.", "...CKKC.", "..CKKC..", ".CKKC...", ".CKKC...", "..CKC..."], end: "zap" },
		bloom: { art: ["CC.....CC", ".CCCCCCC.", ".CHCCCHC.", "..CCECC..", "...CCC...", "..H.C.H..", ".H..C..H."], end: "pop" },
		gift: { art: ["....H....", "....K....", ".UUUUUUU.", ".UCUUUCU.", ".UUUUUUU.", ".UKKKKKU.", "UUUUUUUUU", "U.UHUHU.U"], way: "jump" },
		flyer: {
			art: [
				[".....CCCC.....", "...CCEECCCC...", ".UUUUUUUUUUUU.", "UUYUUHUUYUUHUU", "..UUUUUUUUUU.."],
				[".....CCCC.....", "...CCEECCCC...", ".UUUUUUUUUUUU.", "UUHUUYUUHUUYUU", "..UUUUUUUUUU.."],
			],
			way: "float",
		},
		guard: { tip: [".CC.CC.", "C..C..C", "C.CCC.C", "C..C..C", ".CC.CC.", "...K..."], shaft: "C", hat: "biker" },
		dream: "chase",
	},
	enten: {
		prey: {
			art: [
				["H..HHH.", "HHHHHPH", "HHHEHHH", "H..HHH."],
				["...HHH.", "HHHHHPH", "HHHEHHH", "...HHH."],
			],
			way: "dart",
			taste: "burp",
		},
		haul: { art: ["..KK..", ".KEKK.", ".KKKK.", "KKKKKK", ".KKKK.", ".KKKK.", "KKKKKK", "KK..KK", "K....K"], end: "free" },
		bloom: { art: ["....T....", ".T.TTT.T.", ".TTTVTTT.", "TTTVVVTTT", "TTVVSVVTT", ".TTTSTTT.", "GGGGGGGGG"], end: "pop" },
		gift: { art: ["HH...HHHH..", "HHH.HHHHHH.", ".HHHEEHHHPH", ".HHHHEEHHHH", "HHH.HHHHHH.", "HH...HSHH.."], way: "fly" },
		flyer: {
			art: [
				["HH.....HHHH..", "HHHH.HHHHHHH.", ".EHHHHEEHHPHH", "..EHHHHEEHHHH", ".EHH.HHHHHHH.", "EE....HSSH..."],
				[".......HHHH..", "HHHH.HHHHHHH.", "EEHHHHEEHHPHH", "EEHHHHHEEHHHH", ".EHH.HHHHHHH.", "......HSSH..."],
			],
			way: "glide",
		},
		guard: { tip: ["....V.", "...VV.", "..VVU.", "..VU..", "..VU..", ".SSSS.", "..KK.."], shaft: "K", hat: "kabuto" },
		dream: "ride",
	},
	magatsumi: {
		prey: {
			art: [
				["HH.HH", "HKHKH", ".HKH.", "HH.HH"],
				[".H.H.", ".KHK.", ".HKH.", ".H.H."],
			],
			way: "fall",
			taste: "spit",
		},
		haul: { art: ["Y......Y", "YY....YY", ".HHHHHH.", "HHYHHYHH", "HHPHHPHH", "HHHHHHHH", "HEHEEHEH", ".HHHHHH."], end: "wear" },
		bloom: { art: ["T..T.T..T", ".T.HHH.T.", "T.HHHHH.T", ".HHSSSHH.", "H..HHH..H", "...H.H..."], end: "wilt" },
		gift: { art: ["Y.....Y", "YHHHHHY", "HHHHHHH", "HYPHYPH", "HHHHHHH", "HEHHHEH", ".HHHHH.", "CCYCCYC"], way: "jump" },
		flyer: {
			art: [
				["KK.......KK", "KKKK.K.KKKK", ".KKKKKKKKK.", "...KHKHK...", "....KKK...."],
				["...........", "....K.K....", ".KKKKKKKKK.", "KKKKHKHKKKK", "KK..KKK..KK"],
			],
			way: "flap",
		},
		guard: { tip: ["VV....", "VVV...", ".VVU..", ".VVU..", "..VVU.", "..VU..", ".CCCC."], shaft: "K", hat: "kabuto" },
		dream: "rain",
	},
	tobimune: {
		prey: {
			art: [
				["....KK", "..KKUK", ".KUKK.", "SKK..."],
				["KK....", "KUKK..", ".KKUK.", "...KKS"],
			],
			way: "fall",
			taste: "sneeze",
		},
		haul: { art: ["..NN..", ".SSSS.", "SYSSSS", "SSSSSS", "SSSSSX", ".SSSS.", "..SS.."], end: "steal" },
		bloom: { art: ["...GGG...", "..HGGGH..", ".HHHGHHH.", ".HIHHHHH.", ".HHHHHHH.", "..HHHHH..", "...HHH..."], end: "drop" },
		gift: { art: ["....KKKK..", "...KKKEKSS", "KK.KKKKKK.", "KKKKKKKK..", ".KKKKKKK..", "...S..S..."], way: "fly" },
		flyer: {
			art: [
				["...KK........", "...KKKK......", "....KKKKK....", "KK.KKKKKKKEK.", "KKKKKKKKKKKKS", "......V...V.."],
				[".............", ".............", "KK.KKKKKKKEK.", "KKKKKKKKKKKKS", "...KKKKK..V..", "..KKK.V......"],
			],
			way: "letter",
		},
		guard: { tip: ["K..K..K", "KK.K.KK", ".KKKKK.", "..KKK..", "..SSS..", "...S..."], shaft: "W", hat: "kabuto" },
		dream: "chase",
	},
	koyoi: {
		prey: {
			art: [
				[".AAA.", "AE..A", "A...A", "A...A", ".AAA."],
				[".AAA.", "A..EA", "A...A", "A...A", ".AAA."],
			],
			way: "rise",
			taste: "burp",
		},
		haul: { art: ["...K...", "...K...", "..KK...", ".KKKKK.", "KKEKKEK", "KKKKKKK", ".KKKKK."], end: "free" },
		bloom: { art: ["..C...C..", ".CCC.CCC.", "CCCCCCCCC", ".CCSSSCC.", "CCCSDSCCC", ".CCSSSCC.", "..CC.CC.."], end: "wilt" },
		gift: { art: [".GG...GG.", "GGPG.GPGG", "GGGGGGGGG", "GGGGGGGGG", "GPPPPPPPG", ".GVVVVVG.", ".GVVVVVG."], way: "peek" },
		flyer: {
			art: [
				["....V.VV....", ".....VVV....", "GGGGGGGGGGPG", "GGGGGGGGGGGG", ".....VVV....", "....V.VV...."],
				["............", "...VVVVV....", "GGGGGGGGGGPG", "GGGGGGGGGGGG", "...VVVVV....", "............"],
			],
			way: "glide",
		},
		guard: { tip: ["...C...", ".CCCCC.", ".CCSCC.", "CCSSSCC", ".CCSCC.", ".CCCCC.", "...G..."], shaft: "G", hat: "kabuto" },
		dream: "eat",
	},
	kuregumo: {
		prey: {
			art: [
				["..VVV..", ".VVVVV.", "VVVVVVV", ".UUUUU.", "..Y...."],
				["..VVV..", ".VVVVV.", "VVVVVVV", ".UUUUU.", "....Y.."],
			],
			way: "flutter",
			taste: "zap",
		},
		haul: { art: [".VVVVVV.", "VEAAAAAV", "VAAHHAAV", "VAHPHHAV", "VAHHHAAV", "VAAHHAAV", "VAHAAHAV", ".VVVVVV."], end: "shine" },
		bloom: { art: ["...VVV...", ".VVVVVVV.", "VVVVVVVVV", "VVEVVVVVV", ".UUUUUUU."], end: "rain" },
		gift: { art: ["....YYY", "...YYY.", "..YYY..", ".YYYYYY", "...YYY.", "..YY...", ".YY....", ".Y....."], way: "burst" },
		flyer: {
			art: [
				["..VV....VV....K.K.", ".VHHV..VHHV..HHHH.", "VHHHHVVHHHHVHHHPHH", "VV..HHHH..HHHHHHHH", "............HH.HH."],
				["....VV....VV..K.K.", "...VHHV..VHHVHHHH.", "VHVHHHHVVHHHHHHPHH", ".HHH..HHHH..HHHHHH", "............HH.HH."],
			],
			way: "glide",
		},
		guard: { tip: ["....YY", "...YY.", "..YYYY", ".YYY..", "...YY.", "..YY..", "..YK.."], shaft: "K", hat: "kabuto" },
		dream: "rain",
	},
	mumei: {
		prey: {
			art: [
				["..Y..", ".YSY.", "YSHSY", ".YSY.", "..Y.."],
				["Y...Y", "..S..", ".SHS.", "..S..", "Y...Y"],
			],
			way: "rise",
			taste: "hot",
		},
		haul: { art: ["..KK..", "..CK..", "..KK..", ".SSSS.", "..VU..", "..VU..", "..VU..", "..VU..", "..VU..", "...U.."], end: "shine" },
		bloom: { art: ["...UUU...", ".VU.V.UV.", "UU.VKV.UU", "UVVKSKVVU", "UU.VKV.UU", ".VU.V.UV.", "...UUU..."], end: "pop" },
		gift: { art: [".KKKKKKK.", ".KUUUUUK.", ".KKKKKKK.", "...WW....", "...WW....", "...WW....", "...WW...."], way: "glow" },
		flyer: {
			art: [["....CCCC....", ".CCCCVCCCCC.", "CCVCCVCCVCCC", ".CCCCVCCCCC.", "....CCCC....", "......N.....", ".....C.N....", "......C....."]],
			way: "float",
		},
		guard: { tip: ["KKKKKKKK", "KUKKKKKK", "KKKKKKKK", "KKKKKKKK", "...WW..."], shaft: "W", hat: "kabuto" },
		dream: "eat",
	},
	"mumei-night": {
		prey: {
			art: [
				["VV....", ".VVK..", "..KKKN", ".K.K.."],
				["......", "VVVK..", "..KKKN", "K..K.."],
			],
			way: "dart",
			taste: "puff",
		},
		haul: { art: ["...YYY..", "..YYPYY.", "..YYYSSS", "Y..YYY..", "YYYYYYY.", "YYVYYYY.", ".YYYYY.."], end: "wear" },
		bloom: { art: ["..G...G..", "GG.G.G.GG", ".GGGGGGG.", "...GGG...", ".GG.G.GG.", "G...G...G"], end: "shoot" },
		gift: { art: ["..YYY.", "..YPYS", "Y.YYY.", "YYYYYY", ".YYYY."], way: "march" },
		flyer: {
			art: [
				["..WW.....WW..", "..WWWW.WWWW..", "...WWWWWWW...", "...WYPWYPW...", "...WWWSWWW...", "....WVVVW...."],
				[".............", "...WWWWWWW...", "...WYPWYPW...", ".WWWWWSWWWWW.", "WWW.WVVVW.WWW", "....WVVVW...."],
			],
			way: "flap",
		},
		guard: { tip: ["VVVVVV", "VCCCCV", "VVVVVV", "VCVVCV", "VVVVVV", "V....V"], shaft: "W", hat: "kasa" },
		dream: "ride",
	},
};
