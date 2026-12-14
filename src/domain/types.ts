export type Person = "S" | "L";
export type Status = "planned" | "watching" | "watched" | "dropped";
export type MediaType = "movie" | "tv";
export type ReactionKind = "like" | "fire" | "heart" | "grin" | "eyes" | "laugh" | "sad" | "dislike";

export interface ReactionKindInfo {
  key: ReactionKind;
  label: string;
}

export interface CategoryType {
  key: string;
  label: string;
  color: string;
}

export type Ratings = Record<Person, number | null>;
export type Comments = Record<Person, string>;

export interface Reply {
  id: string;
  to: string;
  by: Person;
  text: string;
  at: string;
  editedAt?: string;
  episode?: { season: number; number: number };
  spoiler?: boolean;
}

export type Reactions = Record<string, Partial<Record<Person, ReactionKind[]>>>;

export interface TmdbSeason {
  number: number;
  episodes: number;
  year: number | null;
}

export interface TmdbMetadata {
  id: number;
  mediaType: MediaType;
  originalTitle: string;
  year: number | null;
  overview: string;
  posterPath: string | null;
  runtime: number | null;
  imdbId?: string;
  backdropPath?: string;
  director?: string;
  cast?: string[];
  seasons?: TmdbSeason[];
}

export interface Item {
  id: string;
  title: string;
  type: string;
  status: Status;
  ratings: Ratings;
  comments: Comments;
  replies: Reply[];
  reactions: Reactions;
  genres: string[];
  note: string;
  addedAt: string;
  watchedAt: string | null;
  droppedAt: string | null;
  /** Full ISO timestamp of the last status change; breaks ties between items that share a date. */
  statusAt?: string;
  updatedBy: string;
  tmdb?: TmdbMetadata;
  /** Watched seasons of a series: sorted unique numbers from tmdb.seasons, shared by S and L. */
  watchedSeasons?: number[];
  /** Partial seasons only. Completed ones use watchedSeasons for backwards compatibility. */
  watchedEpisodes?: Record<number, number[]>;
  manualSeasons?: TmdbSeason[];
}

export interface WatchlistData {
  version: number;
  types: CategoryType[];
  items: Item[];
  manualOrder?: Partial<Record<Status, string[]>>;
}

export interface TmdbSelection {
  title: string;
  tmdb: TmdbMetadata;
  genres: string[];
}

export interface TmdbCandidate {
  id: number;
  mediaType: MediaType;
  title: string;
  year: number | null;
  posterPath: string | null;
}

export interface TmdbItemMetadata {
  tmdb?: TmdbMetadata;
  genres?: string[];
}

export interface TmdbHooks {
  getItems: () => Item[];
  getTypes: () => CategoryType[];
  canEdit: () => boolean;
  add: (title: string, type: string, metadata: TmdbItemMetadata) => Promise<boolean>;
}

export type ParsedQuery =
  | { query: string }
  | { mediaType: MediaType; id: number }
  | { imdbId: string };

export interface WatchlistTMDBApi {
  init: (options: TmdbHooks) => void;
  parseQuery: (value: string) => ParsedQuery;
  asMetadata: (raw: unknown, mediaType: MediaType) => TmdbSelection;
  lookup: (link: string, signal?: AbortSignal, withCredits?: boolean) => Promise<TmdbSelection>;
  search: (query: string, signal?: AbortSignal) => Promise<TmdbCandidate[]>;
  safePoster: (path: unknown) => string | null;
  acknowledgeSave: () => void;
}
