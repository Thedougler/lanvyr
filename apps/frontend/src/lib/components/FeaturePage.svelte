<script lang="ts" module>
	import type Network from '@lucide/svelte/icons/network';
	import type { Snippet } from 'svelte';

	/** A row of the page's list, and what opens beside it. */
	export interface Row {
		/** Its place in the address, such as `routes` in `#/networks/routes`. */
		id: string;
		Icon: typeof Network;
		name: string;
		/** How it is now, in a few words. */
		state: string;
		/** It is switched off, so it's muted and stands below the others. */
		off?: boolean;
		detail: Snippet;
	}
</script>

<script lang="ts">
	// A page whose list has its features, with the first one open by default. A page with a single feature has no list.
	import { page } from '$app/state';
	import type { Source } from '#lib/queries.ts';
	import { text } from '#lib/text.ts';
	import { wide } from '#lib/wide.ts';
	import ListDetail from './ListDetail.svelte';
	import ListRow from './ListRow.svelte';
	import Problem from './Problem.svelte';

	interface Props {
		/** The page's name in the navigation. */
		name: string;
		source: Source;
		answer: string;
		/** Empty until the page knows what is in them. */
		rows: Row[];
		/** The address of a row, or of the page itself. */
		href: (row?: string) => string;
	}
	let { name, source, answer, rows: given, href }: Props = $props();

	let rows = $derived(given.toSorted((a, b) => Number(a.off ?? false) - Number(b.off ?? false)));
	let named = $derived(rows.find(({ id }) => id === page.params.row));

	let listed = $derived(rows.length > 1);
	let chosen = $derived(listed ? named : undefined);
	let open = $derived(chosen ?? (!listed || wide.current ? rows[0] : undefined));
</script>

<svelte:head><title>{chosen?.name ?? name} · {text.product}</title></svelte:head>

{#snippet list()}
	<ul aria-label={name} class="mt-4">
		{#each rows as row (row.id)}
			<li>
				<ListRow
					id={row.id}
					href={href(row.id)}
					name={row.name}
					open={row === open}
					muted={row.off}
				>
					{#snippet icon()}<row.Icon size={20} strokeWidth={1.8} aria-hidden="true" />{/snippet}
					{#snippet state()}{row.state}{/snippet}
				</ListRow>
			</li>
		{/each}
	</ul>
{/snippet}

{#if page.params.row && rows.length && !named}
	<Problem {...text.notFound} />
{:else}
	<ListDetail
		{source}
		{answer}
		list={listed ? list : undefined}
		open={open && { id: open.id, title: open.name }}
		chosen={chosen?.id}
		back={{ href: href(), label: name }}
	>
		{#snippet detail()}{@render open?.detail()}{/snippet}
	</ListDetail>
{/if}
