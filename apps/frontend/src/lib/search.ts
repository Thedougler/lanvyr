// What the search finds. Each page declares its entries in a `search.ts` beside it, with what the router answered.
import type { Clients, Feature, Health, Network } from '@lanvyr/api-client';

/** In the order of results that match equally well. */
const kinds = ['page', 'network', 'wifi', 'device', 'setting', 'action'] as const;
export type Kind = (typeof kinds)[number];

export type Entry = {
	kind: Kind;
	/** Its name in Lanvyr. A setting has the network or the Wi-Fi that it belongs to behind it. */
	name: string;
	/** Other names for it, such as the exact network term and the one in UniFi. */
	words: string[];
	/** What it is now. Never a secret. */
	value?: string | undefined;
	/** The value is an address. */
	code?: boolean;
	/** The value says that it doesn't work. */
	failed?: boolean;
} & (
	| {
			href: string;
			/** It's outside of Lanvyr. */
			external?: boolean;
	  }
	| { run: () => void }
);

/** What the router answered. An answer that failed or is on its way is undefined. */
export interface Answers {
	health: Health | undefined;
	clients: Clients | undefined;
	networks: Network[] | undefined;
	features: Feature[] | undefined;
}
export type Entries = (answers: Answers) => Entry[];

/** Without case, accents, and signs. With a space for each hyphen, and without it: `wi fi` and `wifi`. */
function forms(text: string): [string, string] {
	const exact = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
	// The name of a Wi-Fi can be nothing but signs.
	const plain = exact.replace(/[(),“”"]/g, '').trim() || exact;
	return [plain.replaceAll('-', ' ').trim() || plain, plain.replaceAll('-', '') || plain];
}

/** The entries, ready for a search with every key. */
export const indexOf = (entries: Entry[]) =>
	entries.map((entry) => ({ entry, names: [entry.name, ...entry.words].map(forms) }));
type Indexed = ReturnType<typeof indexOf>[number];

/** 0 is the same, 1 starts with it, 2 has a word that does, and 3 has it somewhere. */
function place(name: string, wanted: string): number {
	const at = name.indexOf(wanted);
	if (at < 0) return Infinity;
	if (at === 0) return name.length === wanted.length ? 0 : 1;
	return name.includes(` ${wanted}`) ? 2 : 3;
}

/** How well an entry matches, from 0. Its own name comes before another one that matches in the same way. */
function rank({ names }: Indexed, wanted: [string, string], words: string[]): number {
	let best = Infinity;
	for (const [index, [spaced, joined]] of names.entries())
		best = Math.min(
			best,
			2 * Math.min(place(spaced, wanted[0]), place(joined, wanted[1])) + Number(index > 0)
		);
	if (best < Infinity) return best;
	return words.every((word) => names.some((name) => name.some((form) => form.includes(word))))
		? 8
		: Infinity;
}

/** The entries that match, best first. Without a word, those that are there on every router. */
export function find(index: Indexed[], text: string): Entry[] {
	const wanted = forms(text);
	if (!wanted[0])
		return index
			.map(({ entry }) => entry)
			.filter(({ kind, value }) => kind === 'page' || (kind === 'action' && !value));
	const words = wanted[0].split(/\s+/);
	return index
		.map((indexed) => ({ entry: indexed.entry, rank: rank(indexed, wanted, words) }))
		.filter(({ rank }) => rank < Infinity)
		.toSorted(
			(a, b) => a.rank - b.rank || kinds.indexOf(a.entry.kind) - kinds.indexOf(b.entry.kind)
		)
		.map(({ entry }) => entry);
}
