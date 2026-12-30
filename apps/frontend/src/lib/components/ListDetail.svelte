<script lang="ts">
	// The layout of every page except the dashboard: its answer, its list, and one row open beside it. On a phone, a row
	// opens as a page of its own. The link of each row has the id `row-` and then the row's own.
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import type { Snippet } from 'svelte';
	import { fly } from 'svelte/transition';
	import { afterNavigate, goto } from '$app/navigation';
	import { lasting } from '#lib/motion.ts';
	import type { Source } from '#lib/queries.ts';
	import { focusSetting, linkedSetting } from '#lib/setting.ts';
	import { wide } from '#lib/wide.ts';
	import Notice from './Notice.svelte';

	interface Props {
		/** What the page reads from the router. When that fails, the page says so in place of everything else. */
		source: Source;
		/** The title of the page, which says how this part of the network is now. */
		answer: string;
		/** Without a list, the detail has the full width. */
		list: Snippet | undefined;
		/** The row that is open, with the title of its detail. */
		open: { id: string; title: string } | undefined;
		/** The row that somebody opened. Without it, `open` is the one that is open by default. */
		chosen: string | undefined;
		/** The page with nothing chosen, and the name of the link to it. */
		back: { href: string; label: string };
		detail: Snippet;
	}
	let { source, answer, list, open, chosen, back, detail }: Props = $props();

	let heading = $state<HTMLElement>();
	let panel = $state<HTMLElement>();
	let column = $state<HTMLElement>();

	const rowOf = (id: string) => document.getElementById(`row-${id}`);

	// Says which row somebody opened, also to a screen reader. The one that is open by default is silent. A setting in the
	// address comes first.
	let arrived = $state(false);
	let last: string | undefined;
	afterNavigate(() => {
		arrived = chosen !== undefined;
		// Back in the list, the keyboard continues at the row that was open.
		if (!chosen && last) rowOf(last)?.focus();
		last = chosen;
	});
	$effect(() => {
		if (!arrived || !heading) return;
		const linked = linkedSetting();
		if (!linked || !focusSetting(linked)) heading.focus();
		arrived = false;
	});

	// Leaves the detail for the list. In a form or a dialog, Escape is about that one.
	function onkeydown({ key, target }: KeyboardEvent) {
		if (key !== 'Escape' || !open || (target as Element).closest('form, dialog')) return;
		if (wide.current) {
			if (!panel?.contains(target as Element)) return;
			// The search can hide the row, or its device left. The search field or the first row is there.
			(rowOf(open.id) ?? column?.querySelector<HTMLElement>('input, a'))?.focus();
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- the page resolved it
		} else if (chosen) void goto(back.href, { reset: false });
	}
</script>

<svelte:window {onkeydown} />

<main
	class={[
		'min-w-0',
		list && !source.error
			? 'lg:grid lg:grid-cols-[270px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)]'
			: [
					'px-6 pt-5 pb-14 lg:pt-9 lg:pr-10 lg:pl-5 xl:pl-7',
					open && !source.error && 'lg:bg-surface'
				]
	]}
>
	{#if source.error}
		<Notice error={source.error} last={source.dataUpdatedAt} />
	{:else}
		<div
			bind:this={column}
			class={[
				list && 'min-w-0 px-6 pt-5 pb-14 lg:border-r lg:border-line lg:px-5 lg:pt-9 xl:px-7',
				list && chosen && open && 'max-lg:hidden'
			]}
		>
			<div role="status"><h1 class="answer">{answer}</h1></div>
			{@render list?.()}
		</div>
		{#if list}
			<div class="min-w-0 lg:bg-surface">
				{#if open}
					<section
						bind:this={panel}
						aria-labelledby="detail"
						class="overflow-x-clip px-6 pt-4 pb-14 lg:sticky lg:top-0 lg:h-dvh lg:overflow-x-hidden lg:overflow-y-auto lg:px-10 lg:pt-9"
					>
						{#key open.id}
							<!-- What somebody opens comes in from the side. What is open by default is there at once. -->
							<div in:fly|global={{ x: 24, opacity: 1, ...lasting(chosen ? 250 : 0) }}>
								<!-- eslint-disable svelte/no-navigation-without-resolve -- the page resolved it -->
								<a
									href={back.href}
									data-sveltekit-reset="false"
									class="link mb-3 inline-flex min-h-11 items-center gap-2 lg:hidden"
								>
									<ArrowLeft size={18} aria-hidden="true" />{back.label}
								</a>
								<!-- eslint-enable svelte/no-navigation-without-resolve -->
								<!-- On a phone, it's the title of the page. The element stays when a tablet turns, and keeps the focus. -->
								<div
									role="heading"
									aria-level={wide.current ? 2 : 1}
									bind:this={heading}
									id="detail"
									tabindex="-1"
									class="max-w-160 py-1 text-xl leading-7 font-semibold tracking-tight text-balance wrap-anywhere focus-visible:outline-none"
								>
									{open.title}
								</div>
								{@render detail()}
							</div>
						{/key}
					</section>
				{/if}
			</div>
		{:else if open}
			{@render detail()}
		{/if}
	{/if}
</main>
