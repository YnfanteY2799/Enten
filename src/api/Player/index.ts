import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { AddedSubtitles, NewSubtitle, UnitKind } from "@/api/Library/index.ts";

/** `enten`: the one in Enten itself (M18). */
export type PlayerKind = "enten" | "mpv" | "vlc" | "mpc-hc" | "potplayer" | "iina" | "custom";

/** A player this computer has. */
export type PlayerFound = {
	kind: PlayerKind;
	name: string;
	path: string;
	/** Enten can read where it is. The others only tell when they close. */
	follows: boolean;
};

/** `enten:player` (`docs/reference/ipc.md`), about every five seconds while something plays. */
export type PlayerEvent = {
	fileId: number;
	/** `null`: the file is no episode, an opening for example. */
	unitId: number | null;
	/** Every episode in the file, `unitId` first. */
	unitIds: Array<number>;
	seriesId: number | null;
	title: string | null;
	unit: { kind: UnitKind; number: number } | null;
	player: PlayerKind;
	state: "opening" | "playing" | "paused" | "ended";
	/** With `ask`: where it must be by the time it was open. */
	positionS: number | null;
	durationS: number | null;
	/** Nobody knows how far it got, so the user is asked. */
	ask: boolean;
	/** It was watched to the end in this sitting. */
	watched: boolean;
};

export const playerDetectOptions = queryOptions({
	queryKey: ["player", "found"] as const,
	queryFn: () => invoke<Array<PlayerFound>>("player_detect"),
	staleTime: 60_000,
});

/**
 * Without `startS` it goes on where the episode was left. `launched: false`: that file is open already. `player`: in this one, only now.
 *
 * Trap: with `enten` nothing plays yet. The Watch page starts it.
 */
export function playerOpen(fileId: number, startS?: number, player?: PlayerKind): Promise<{ launched: boolean; player: PlayerKind }> {
	return invoke("player_open", { fileId, startS, player });
}

export type Anime4kPreset = "off" | "fast" | "balanced" | "quality";
export type MarkType = "op" | "ed" | "recap";

/** Where the opening, the ending or the recap is, in seconds. */
export type SkipMark = {
	type: MarkType;
	startS: number;
	endS: number;
	/** `detected`: another episode has the same sound. */
	origin: "chapters" | "user" | "aniskip" | "detected";
	/** `false`: it was found by its sound, and nobody has said yet that it is one. */
	confirmed: boolean;
};

/** `title` is empty when it has none. */
export type Chapter = { title: string; startS: number };

/** How much voices stand out from music and effects. */
export type Dialogue = "off" | "more" | "most";

export type WatchTrack = { id: number; kind: "audio" | "subs"; lang: string | null; title: string | null; selected: boolean };

/** How the picture is shown. The series keeps it. */
export type Picture = {
	/** No black bars: what does not fit is cut off. */
	fill: boolean;
	/** Percent, 100–200. */
	zoom: number;
	/** Its width by its height. */
	shape: "file" | "4:3" | "16:9" | "2.35:1";
	/** Whether the stripes of old recordings are taken out. `auto`: where the file says that it has them. */
	lines: "auto" | "on" | "off";
};

/** What Enten's own player shows and plays (`docs/reference/player.md` §4). */
export type WatchState = {
	/** `null`: a video outside the Library. */
	fileId: number | null;
	name: string;
	unitId: number | null;
	seriesId: number | null;
	paused: boolean;
	/** Its last picture stands still. */
	ended: boolean;
	positionS: number;
	durationS: number | null;
	/** Over 100: louder than the file. */
	volume: number;
	/** How far it goes. */
	loudest: number;
	muted: boolean;
	speed: number;
	/** In milliseconds. More: later than the picture. `onlyHere`: that of the subtitles is for this episode, the series has another. */
	delays: {
		audio: number;
		subs: number;
		onlyHere: boolean;
		/** The subtitles that are shown were fitted to the sound. Then `subs` is only theirs. */
		fitted: boolean;
		/** A line of the subtitles is on the screen at its own time by this, plus `subs`. */
		stretch: number;
	};
	/** The part that plays again and again. With only A, B is still to come. */
	loop: { fromS: number | null; toS: number | null };
	tracks: Array<WatchTrack>;
	marks: Array<SkipMark>;
	chapters: Array<Chapter>;
	anime4k: Anime4kPreset;
	/** `cleaned`: the stripes of a recording are being taken out. */
	picture: Picture & { cleaned: boolean };
	video: { width: number; height: number; codec: string; hardware: boolean; hdr: boolean } | null;
	/** `device` is empty for the usual one. `untouched`: the receiver decodes it. */
	sound: { device: string; untouched: boolean; dialogue: Dialogue };
	/** It is still being downloaded (F120). `null`, also for the same video, once it is in the Library. */
	arriving: Arriving | null;
};

/** What plays while it still arrives. */
export type Arriving = {
	torrentId: number;
	/** Its place in the torrent. */
	index: number;
	/** `checking`: all of it is here, and the Safety Check looks at it. */
	stage: "arriving" | "paused" | "checking";
	/** The video stands still until more is here. */
	waiting: boolean;
	/** The rest is here before it is needed. `null`: nobody knows yet. */
	keepsUp: boolean | null;
	/** 0 to 1. */
	fraction: number;
	/** What is here, from where to where, both 0 to 1 of the file. */
	parts: Array<[number, number]>;
	/** Bytes a second. */
	bps: number;
	peers: number;
};

/** Nothing plays yet: the start of the download is not here, or the antivirus looks at it. */
export type Waits = { waits: "start" | "check"; fraction: number; bps: number; peers: number };

/**
 * `enten:watch`. All of it when something changed, only `positionS` four times a second, and `reason` when Enten did something by itself.
 * Of a download: `waits` twice a second until it begins, `arriving` every second, and `failed` right before it closes for that reason.
 * `null`: nothing plays any more.
 */
export type WatchEvent =
	| WatchState
	| Waits
	| { arriving: Arriving }
	| { failed: "file_threat" | "download_gone" }
	| { positionS: number }
	| { anime4k: Anime4kPreset; reason: "battery" | "drops" }
	| { reason: "device" | "untouched" }
	| null;

export type PlayerAction =
	/** `finish`: the next one is about to start, so this one counts as watched. */
	| { do: "play" | "pause" | "finish" }
	| { do: "seek"; toS: number }
	| { do: "volume"; percent: number }
	| { do: "mute"; on: boolean }
	| { do: "dialogue"; level: Dialogue }
	/** `once`: only for now, as while a key is held. Otherwise the series keeps it. */
	| { do: "speed"; rate: number; once?: boolean }
	| { do: "delay"; of: "audio" | "subs"; ms: number }
	/** The delay of the subtitles is only for this episode, and the series gets back what it had. */
	| { do: "onlyhere"; on: boolean }
	/** The subtitles that are shown go back to where they were before `playerFitSubtitles`. */
	| { do: "unfit" }
	| { do: "frame"; forward: boolean }
	/** Without both ends it goes on as usual. */
	| { do: "loop"; fromS: number | null; toS: number | null }
	| { do: "audio" | "subs"; track: number | null }
	| { do: "style"; style: SubtitleStyle }
	/** All of it, also what stays the same. */
	| { do: "picture"; picture: Picture }
	| { do: "device"; id: string };

/** How subtitles look (F44), as `player.subtitles` keeps it. */
export type SubtitleStyle = {
	/** Percent, 50–250. */
	size: number;
	/** Percent of the height of the picture. 100: at the bottom. */
	position: number;
	/** Empty: the usual one. */
	font: string;
	outline: boolean;
	/** A dark box behind the lines. */
	background: boolean;
	/** Also for subtitles that bring their own look. */
	forceStyle: boolean;
};

export type AudioDevice = { id: string; name: string };

/**
 * Plays a file of the Library, any video by its path, or a download that still arrives (F120). It closes what was playing.
 *
 * A download may take a while: it settles once the start of it is here and checked. `player_stop`, or starting another one, ends the wait with
 * `cancelled`. Without `index` it is the first episode.
 */
export function playerStart(
	target: { fileId: number; startS?: number } | { path: string; startS?: number } | { torrentId: number; index?: number },
): Promise<WatchState> {
	return invoke<WatchState>("player_start", target);
}

export function playerState(): Promise<WatchState | null> {
	return invoke<WatchState | null>("player_state");
}

export function playerDo(action: PlayerAction): Promise<null> {
	return invoke<null>("player_do", { action });
}

/**
 * Subtitles for what plays, from anywhere on this computer (F44). The first one that goes in is shown. An episode of the Library gets copies, as with
 * `subtitleAdd`, and `fileIds` has them. For another video `fileIds` is empty: they stay where they are. `paths` is for `playerDropSubtitles`.
 */
export function playerAddSubtitles(files: ReadonlyArray<NewSubtitle>): Promise<AddedSubtitles & { paths: ReadonlyArray<string> }> {
	return invoke("player_add_subtitles", { files });
}

/** Takes them out of what plays again. No file is deleted. */
export function playerDropSubtitles(paths: ReadonlyArray<string>): Promise<null> {
	return invoke<null>("player_drop_subtitles", { paths });
}

/** One line of the subtitles, at its own time. */
export type SubtitleLine = { startS: number; endS: number; text: string };

/** `whole: false`: only those that are known so far, as of a download that still arrives. */
export type SubtitleLines = { lines: ReadonlyArray<SubtitleLine>; whole: boolean };

/** What is known so far grows while it plays. */
const LINES_GROW_MS = 5_000;

/**
 * Every line of the subtitles that are shown (F44). `video`: which one it is, for the cache. The first time, the file is read from its beginning to
 * its end: some seconds. It fails with `no_subtitles`, or with `subtitle_pictures` when they have no words.
 */
export function linesOptions(video: string, track: number | null) {
	return queryOptions({
		queryKey: ["player", "lines", video, track] as const,
		queryFn: () => invoke<SubtitleLines>("player_lines"),
		refetchInterval: ({ state }) => (state.data?.whole === false ? LINES_GROW_MS : false),
		staleTime: ({ state }) => (state.data?.whole ? Number.POSITIVE_INFINITY : 0),
		gcTime: 0,
		retry: false,
	});
}

/**
 * *Fit to the sound* (F44): the subtitles that are shown go to the voices they belong to, and Enten keeps that for them. Some seconds. It fails with
 * `fit_unsure`, `fit_other_cut` (they were made for a version that is cut in another way), `fit_arriving`, `no_subtitles` or `subtitle_pictures`.
 */
export function playerFitSubtitles(): Promise<{ ms: number; stretch: number }> {
	return invoke("player_fit_subtitles");
}

/** Settles once the position is written. */
export function playerStop(): Promise<null> {
	return invoke<null>("player_stop");
}

/** Picture in picture: Enten's window becomes small and stays over the others. `playerStop` puts it back too. */
export function playerPip(on: boolean): Promise<null> {
	return invoke<null>("player_pip", { on });
}

/** A part of the window, in its own pixels: CSS pixels times `devicePixelRatio`. */
export type PlayerPlace = { x: number; y: number; width: number; height: number };

/** The mini-player (F165). `null`: the video has the whole window. It stays like that for the next video, until `playerStop`. */
export function playerPlace(part: PlayerPlace | null): Promise<null> {
	return invoke<null>("player_place", { part });
}

export const audioDevicesOptions = queryOptions({
	queryKey: ["player", "devices"] as const,
	queryFn: () => invoke<Array<AudioDevice>>("player_audio_devices"),
	staleTime: 0,
});

export function playerAnime4k(preset: Anime4kPreset): Promise<{ applied: Anime4kPreset; reason?: "battery" | "drops" | "unsupported" }> {
	return invoke("player_anime4k", { preset });
}

/** The video Windows opened with Enten. Answers once. */
export function playerOpenedWith(): Promise<string | null> {
	return invoke<string | null>("player_opened_with");
}

/** Forgets where videos outside the Library were left. */
export function playerForgetOpened(): Promise<null> {
	return invoke<null>("player_forget_opened");
}

export function skipMarkSet(unitId: number, type: "op" | "ed", startS: number, endS: number): Promise<Array<SkipMark>> {
	return invoke<Array<SkipMark>>("skip_mark_set", { unitId, type, startS, endS });
}

export function skipMarkClear(unitId: number, type: "op" | "ed"): Promise<Array<SkipMark>> {
	return invoke<Array<SkipMark>>("skip_mark_clear", { unitId, type });
}

/** Whether the part that was found is the opening, or the ending. It holds for the series. `null` takes the answer back. */
export function skipMarkAnswer(unitId: number, type: MarkType, yes: boolean | null): Promise<Array<SkipMark>> {
	return invoke<Array<SkipMark>>("skip_mark_answer", { unitId, type, yes });
}

/**
 * Looks for the opening and the ending of what plays, when its file does not say it (F42). What it finds comes with `enten:watch`.
 * `private`: nobody else is asked.
 */
export function skipMarksFind(isPrivate: boolean): Promise<null> {
	return invoke<null>("skip_marks_find", { private: isPrivate });
}

/** *Open with* for one series. `null` goes back to the usual player. */
export function seriesSetPlayer(id: number, kind: PlayerKind | null): Promise<null> {
	return invoke<null>("series_set_player", { id, kind });
}
