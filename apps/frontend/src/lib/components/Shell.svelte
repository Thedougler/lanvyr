<script lang="ts">
	import type { Snippet } from 'svelte';
	import { signOut } from '@lanvyr/api-client';
	import House from '@lucide/svelte/icons/house';
	import Laptop from '@lucide/svelte/icons/laptop-minimal';
	import Menu from '@lucide/svelte/icons/menu';
	import Network from '@lucide/svelte/icons/network';
	import SearchIcon from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import { beforeNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { waiting } from '#lib/change.svelte.ts';
	import { readAhead, signedOut } from '#lib/queries.ts';
	import type { Entry } from '#lib/search.ts';
	import { session } from '#lib/session.svelte.ts';
	import { text } from '#lib/text.ts';
	import { wide } from '#lib/wide.ts';
	import ChangeDialog from './ChangeDialog.svelte';
	import Logo from './Logo.svelte';
	import Search from './Search.svelte';

	let { children }: { children: Snippet } = $props();

	// In the order of docs/feature-map.md. A page gets its entry with its first feature.
	const pages = [
		{ route: '/', href: resolve('/'), Icon: House, label: text.nav.dashboard },
		{
			route: '/devices',
			href: resolve('/devices/[[mac]]', {}),
			Icon: Laptop,
			label: text.nav.devices
		},
		{
			route: '/networks',
			href: resolve('/networks/[[row]]', {}),
			Icon: Network,
			label: text.nav.networks
		}
	];
	// The page of an address that doesn't exist has no route, and is none of them.
	let current = $derived(
		pages.findIndex(({ route }) => `/${page.route.id?.split('/')[1]}` === route)
	);

	// On a phone, a button opens the navigation, in front of the page.
	let opened = $state(false);
	let button = $state<HTMLElement>();
	// Before the page changes, so that the next one can take the focus.
	beforeNavigate(() => {
		opened = false;
	});
	// The side bar takes its place, for example when somebody turns a tablet.
	$effect(() => {
		if (wide.current) opened = false;
	});

	function leave() {
		// The session also ends by itself, so a router that doesn't answer keeps nobody signed in.
		if (session.id) void signOut(session.id).catch(() => undefined);
		signedOut(false);
	}

	const luci = '/cgi-bin/luci/';
	const actions: Entry[] = [
		{
			kind: 'action',
			name: text.nav.luci,
			words: text.search.words.luci,
			href: luci,
			external: true
		},
		{ kind: 'action', name: text.nav.signOut, words: text.search.words.signOut, run: leave }
	];

	// So that the first search doesn't wait for the router.
	readAhead();
	let searching = $state(false);
	let panel = $state<{ show: () => void }>();
	function search() {
		opened = false;
		searching = true;
		panel?.show();
	}
	function onkeydown(event: KeyboardEvent) {
		if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey)) return;
		event.preventDefault();
		// The dialog of a change stays in front until the router keeps the change or undoes it.
		if (!waiting.change) search();
	}
	const apple = /Mac|iPhone|iPad/.test(navigator.userAgent);

	// Before the page takes Escape for itself.
	function close(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !opened) return;
		event.stopImmediatePropagation();
		opened = false;
		button?.focus();
	}
</script>

<svelte:window {onkeydown} onkeydowncapture={close} />

<div class="min-h-dvh lg:grid lg:grid-cols-[216px_minmax(0,1fr)]">
	<header
		class="sticky top-0 flex h-16 items-center gap-2 border-b border-line bg-surface px-4 max-lg:z-20 lg:h-dvh lg:flex-col lg:items-stretch lg:gap-0 lg:border-r lg:border-b-0 lg:px-3.5 lg:pt-9.5 lg:pb-5"
	>
		<div class="flex items-center justify-between max-lg:grow lg:pb-5">
			<p class="flex items-center gap-2.5 px-2 font-semibold lg:min-h-6 lg:gap-2 lg:px-3">
				<Logo />{text.product}
			</p>
			<button
				class="grid size-11 place-items-center rounded-lg text-ink-muted hover:bg-raised/60 hover:text-ink lg:-my-2.5"
				aria-label={text.search.title}
				aria-keyshortcuts="Control+K Meta+K"
				title={text.search.shortcut(apple)}
				onclick={search}
			>
				<SearchIcon size={20} aria-hidden="true" />
			</button>
		</div>
		<nav aria-label={text.nav.label} class="lg:flex lg:grow lg:flex-col">
			<button
				bind:this={button}
				class="button-quiet lg:hidden"
				aria-expanded={opened}
				aria-controls="pages"
				onclick={() => (opened = !opened)}
			>
				{const Icon = $derived(opened ? X : Menu)}
				{pages[current]?.label ?? text.nav.menu}<Icon size={20} aria-hidden="true" />
			</button>
			<div
				id="pages"
				class={[
					'flex flex-col bg-surface max-lg:absolute max-lg:inset-x-0 max-lg:top-[calc(100%+1px)] max-lg:h-[calc(100dvh-4rem)] max-lg:overflow-y-auto max-lg:p-3 lg:grow',
					!opened && 'max-lg:hidden'
				]}
			>
				<div class="relative flex flex-col gap-1">
					<!-- Moves to the current page. The links are all 44 px high, 4 px apart. -->
					{#if current >= 0}
						<span
							aria-hidden="true"
							style:translate="0 {current * 48}px"
							class="absolute inset-x-0 h-11 rounded-lg bg-raised transition-[translate] duration-250 ease-out-expo motion-reduce:transition-none"
						></span>
					{/if}
					{#each pages as { href, Icon, label }, index (label)}
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above -->
						<a {href} class="nav relative" aria-current={index === current ? 'page' : undefined}>
							<Icon size={20} aria-hidden="true" />{label}
						</a>
					{/each}
				</div>
				<div class="mt-1 flex text-[15px] whitespace-nowrap lg:mt-auto lg:justify-between">
					<a href={luci} rel="external" class="nav">{text.nav.luci}</a>
					<button class="nav" onclick={leave}>{text.nav.signOut}</button>
				</div>
			</div>
		</nav>
	</header>
	<!-- Behind the open navigation, the keyboard finds nothing. -->
	<div class="min-w-0 lg:grid" inert={opened}>{@render children()}</div>
</div>
{#if searching}<Search
		bind:this={panel}
		{actions}
		{luci}
		onclose={() => (searching = false)}
	/>{/if}
{#if waiting.change}<ChangeDialog change={waiting.change} />{/if}
