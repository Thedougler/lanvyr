<script lang="ts">
	import type { Snippet } from 'svelte';
	import { signOut } from '@lanvyr/api-client';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import House from '@lucide/svelte/icons/house';
	import Laptop from '@lucide/svelte/icons/laptop-minimal';
	import LogOut from '@lucide/svelte/icons/log-out';
	import Network from '@lucide/svelte/icons/network';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { waiting } from '#lib/change.svelte.ts';
	import { signedOut } from '#lib/queries.ts';
	import { session } from '#lib/session.svelte.ts';
	import { text } from '#lib/text.ts';
	import ChangeDialog from './ChangeDialog.svelte';
	import Logo from './Logo.svelte';

	let { children }: { children: Snippet } = $props();

	const pages = [
		{ href: resolve('/'), Icon: House, label: text.nav.dashboard },
		{ href: resolve('/devices'), Icon: Laptop, label: text.nav.devices },
		{ href: resolve('/networks'), Icon: Network, label: text.nav.networks }
	];
	let current = $derived(
		page.route.id?.startsWith('/devices') ? 1 : page.route.id?.startsWith('/networks') ? 2 : 0
	);

	function leave() {
		// The session also ends by itself, so a router that doesn't answer keeps nobody signed in.
		if (session.id) void signOut(session.id).catch(() => undefined);
		signedOut(false);
	}

	// Finds a device from any page.
	async function onkeydown(event: KeyboardEvent) {
		if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey)) return;
		event.preventDefault();
		const field = () => document.getElementById('find-device');
		if (!field()?.checkVisibility()) await goto(resolve('/devices'), { reset: false });
		field()?.focus();
	}
</script>

<svelte:window {onkeydown} />

{#snippet others()}
	<a href="/cgi-bin/luci/" rel="external" class="nav">
		<ExternalLink size={20} class="hidden lg:block" aria-hidden="true" />{text.nav.luci}
	</a>
	<button class="nav" onclick={leave}>
		<LogOut size={20} class="hidden lg:block" aria-hidden="true" />{text.nav.signOut}
	</button>
{/snippet}

<div class="min-h-dvh lg:grid lg:grid-cols-[216px_minmax(0,1fr)]">
	<header
		class="flex items-center gap-1 border-b border-line bg-surface px-4 py-2.5 lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:items-stretch lg:border-r lg:border-b-0 lg:px-3.5 lg:pt-6.5 lg:pb-5"
	>
		<p
			class="mr-auto flex min-w-0 items-center gap-2.5 px-2 font-semibold lg:mr-0 lg:min-h-6 lg:px-3 lg:pb-5"
		>
			<Logo />
			<span class="max-sm:sr-only">{text.product}</span>
		</p>
		<nav aria-label={text.nav.label} class="relative flex gap-1 lg:flex-col">
			<!-- Moves to the current page. The links are all 44 px high, 4 px apart. -->
			<span
				aria-hidden="true"
				style:translate="0 {current * 48}px"
				class="absolute inset-x-0 h-11 rounded-lg bg-raised transition-[translate] duration-250 ease-out-expo motion-reduce:transition-none max-lg:hidden"
			></span>
			{#each pages as { href, Icon, label }, index (label)}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above -->
				<a
					{href}
					class="nav relative max-sm:px-2 lg:aria-[current]:bg-transparent"
					aria-current={index === current ? 'page' : undefined}
				>
					<Icon size={20} class="hidden lg:block" aria-hidden="true" />{label}
				</a>
			{/each}
		</nav>
		<div class="mt-auto hidden flex-col gap-1 lg:flex">{@render others()}</div>
	</header>
	{@render children()}
	<footer class="flex gap-1 border-t border-line px-4 py-3 lg:hidden">{@render others()}</footer>
</div>
{#if waiting.change}<ChangeDialog change={waiting.change} />{/if}
