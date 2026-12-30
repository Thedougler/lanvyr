import { resolve } from '$app/paths';
import type { Entries } from '#lib/search.ts';
import { text } from '#lib/text.ts';
import { verdictOf } from '#lib/verdict.ts';

export const entries: Entries = ({ health }) => [
	{
		kind: 'page',
		name: text.nav.dashboard,
		words: text.search.words.dashboard,
		value: health && verdictOf(health),
		href: resolve('/')
	}
];
