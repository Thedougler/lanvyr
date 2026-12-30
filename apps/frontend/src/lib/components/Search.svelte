<script lang="ts">
	// Finds anything in Lanvyr from any page, and opens it with the keyboard focus on it.
	// Context7: /mdn/content, "combobox aria-activedescendant listbox"
	import { untrack, type Component } from 'svelte';
	import AppWindow from '@lucide/svelte/icons/app-window';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import Laptop from '@lucide/svelte/icons/laptop-minimal';
	import Network from '@lucide/svelte/icons/network';
	import SearchIcon from '@lucide/svelte/icons/search';
	import Sliders from '@lucide/svelte/icons/sliders-horizontal';
	import Wifi from '@lucide/svelte/icons/wifi';
	import X from '@lucide/svelte/icons/x';
	import Zap from '@lucide/svelte/icons/zap';
	import { noticeOf } from '#lib/notice.ts';
	import { useClients, useFeatures, useHealth, useNetworks } from '#lib/queries.ts';
	import { find, indexOf, type Entry, type Kind } from '#lib/search.ts';
	import { text } from '#lib/text.ts';
	import { entries as dashboard } from '../../routes/search.ts';
	import { entries as devices } from '../../routes/devices/[[mac]]/search.ts';
	import { entries as networksPage } from '../../routes/networks/[[row]]/search.ts';

	interface Props {
		/** What isn't on a page. */
		actions: Entry[];
		luci: string;
		onclose: () => void;
	}
	let { actions, luci, onclose }: Props = $props();
	const words = text.search;

	// In the order of the navigation.
	const pages = [dashboard, devices, networksPage];
	const icons: Record<Kind, Component<{ size: number; class: string; 'aria-hidden': 'true' }>> = {
		page: AppWindow,
		network: Network,
		wifi: Wifi,
		device: Laptop,
		setting: Sliders,
		action: Zap
	};
	/** More than anybody reads. The next letter leaves fewer. */
	const most = 20;

	const health = useHealth();
	const clients = useClients();
	const networks = useNetworks();
	const features = useFeatures();
	const sources = [health, clients, networks, features];
	/** Without an answer, a page has only an error, so a result would lead nowhere. */
	const answerOf = <T,>({ error, data }: { error: unknown; data: T | undefined }) =>
		error ? undefined : data;

	let index = $derived.by(() => {
		const answers = {
			health: answerOf(health),
			clients: answerOf(clients),
			networks: answerOf(networks)?.networks,
			features: answerOf(features)?.features
		};
		return indexOf([...pages.flatMap((entries) => entries(answers)), ...actions]);
	});

	let query = $state('');
	let found = $derived(find(index, query));
	let shown = $derived(found.slice(0, most));
	const idOf = (entry: Entry) => `${entry.kind} ${entry.name} ${'href' in entry ? entry.href : ''}`;
	/** The result that the arrow keys chose. It stays when an answer of the router moves it, and another letter ends it. */
	let chosen = $derived.by((): string | undefined => {
		void query;
		return undefined;
	});
	/** The result that Enter opens. */
	let active = $derived(
		Math.max(
			0,
			shown.findIndex((entry) => idOf(entry) === chosen)
		)
	);

	let failure = $derived(sources.find(({ error }) => error)?.error);
	let loading = $derived(sources.some(({ isPending }) => isPending));
	/** Why results are missing, or that there are none. */
	let notice = $derived(
		failure
			? words.missing(noticeOf(failure))
			: loading
				? words.loading
				: found.length > most
					? words.more(most, found.length)
					: found.length
						? undefined
						: words.none(query.trim())
	);

	let dialog = $state<HTMLDialogElement>();
	/** Also right after it closed. The browser reports that a moment later, and only then does this component go away. */
	export function show() {
		if (!dialog || dialog.open) return;
		query = '';
		dialog.showModal();
	}
	const optionAt = (index: number) => document.getElementById(`result-${index}`);

	function onkeydown(event: KeyboardEvent) {
		const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
		// While somebody composes a letter, the keys belong to that.
		if (event.isComposing || !(step || event.key === 'Enter')) return;
		event.preventDefault();
		if (!step) return optionAt(active)?.click();
		const next = shown[(active + step + shown.length) % shown.length];
		chosen = next && idOf(next);
	}
	$effect(() => optionAt(active)?.scrollIntoView({ block: 'nearest' }));
</script>

{#snippet result({ kind, name, value, code, failed }: Entry)}
	{const Icon = $derived(icons[kind])}
	<Icon size={20} class="shrink-0 text-ink-muted" aria-hidden="true" />
	<span class="min-w-0 grow">
		<span class="block font-medium wrap-anywhere">{name}</span>
		{#if value && failed}
			<span class="flex items-center gap-1.5 text-[15px] leading-5.5 text-bad">
				<CircleX size={16} class="shrink-0" aria-hidden="true" />{value}
			</span>
		{:else if value}
			<span
				class={[
					'block truncate leading-5.5 text-ink-muted',
					code ? 'font-mono text-sm' : 'text-[15px]'
				]}
			>
				{value}
			</span>
		{/if}
	</span>
	<span class="shrink-0 text-[15px] text-ink-muted">{words.kinds[kind]}</span>
{/snippet}

<!-- Escape is about the search alone, and not about a form or a detail behind it. -->
<dialog
	bind:this={dialog}
	{@attach () => untrack(show)}
	closedby="any"
	onclose={() => dialog?.open || onclose()}
	onkeydown={(event) => event.key === 'Escape' && event.stopPropagation()}
	aria-label={words.title}
	class="m-0 h-dvh max-h-none w-screen max-w-none flex-col overflow-hidden bg-surface text-ink backdrop:bg-canvas/80 open:flex lg:mx-auto lg:mt-[12vh] lg:h-fit lg:max-h-[70dvh] lg:w-160 lg:rounded-xl lg:border lg:border-line"
>
	<div class="flex items-center gap-1 border-b border-line py-1.5 pr-1.5 pl-4">
		<SearchIcon size={20} class="shrink-0 text-ink-muted" aria-hidden="true" />
		<input
			type="text"
			role="combobox"
			aria-label={words.title}
			aria-autocomplete="list"
			aria-expanded={shown.length > 0}
			aria-controls="results"
			aria-activedescendant={shown.length ? `result-${active}` : undefined}
			placeholder={words.placeholder}
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			enterkeyhint="go"
			bind:value={query}
			{onkeydown}
			class="h-11 min-w-0 grow rounded-lg bg-transparent px-2 placeholder:text-ink-muted focus-visible:-outline-offset-2"
		/>
		<button
			class="grid size-11 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-raised/60 hover:text-ink focus-visible:-outline-offset-2"
			aria-label={words.close}
			onclick={() => dialog?.close()}
		>
			<X size={20} aria-hidden="true" />
		</button>
	</div>
	<div class="min-h-0 overflow-y-auto overscroll-contain">
		<div id="results" role="listbox" aria-label={words.title} class={{ 'p-2': shown.length }}>
			{#each shown as entry, index (index)}
				{const option = $derived({
					id: `result-${index}`,
					role: 'option' as const,
					'aria-selected': index === active,
					tabindex: -1,
					class:
						'flex min-h-14.5 w-full scroll-my-2 items-center gap-3 rounded-lg px-3 py-1.5 text-left hover:bg-raised/60 aria-selected:bg-raised'
				})}
				{#if 'href' in entry}
					<!-- eslint-disable svelte/no-navigation-without-resolve -- its page resolved it -->
					<a
						{...option}
						href={entry.href}
						rel={entry.external ? 'external' : undefined}
						onclick={() => dialog?.close()}
					>
						{@render result(entry)}
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{:else}
					<button {...option} onclick={entry.run}>{@render result(entry)}</button>
				{/if}
			{/each}
		</div>
		<div class={notice ? 'px-5 pt-3 pb-5' : 'sr-only'}>
			<p role="status" class="wrap-anywhere">{notice ?? words.found(found.length)}</p>
			{#if !failure && !loading && !found.length}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- it's outside of Lanvyr -->
				<a href={luci} rel="external" class="button-quiet mt-3">{text.nav.luci}</a>
			{/if}
		</div>
	</div>
</dialog>
