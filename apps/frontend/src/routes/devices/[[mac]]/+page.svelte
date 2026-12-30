<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import { tick } from 'svelte';
	import { flip } from 'svelte/animate';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import DeviceDetail from '#lib/components/DeviceDetail.svelte';
	import DeviceIcon from '#lib/components/DeviceIcon.svelte';
	import DeviceState from '#lib/components/DeviceState.svelte';
	import ListDetail from '#lib/components/ListDetail.svelte';
	import ListRow from '#lib/components/ListRow.svelte';
	import WakeButton from '#lib/components/WakeButton.svelte';
	import { lasting } from '#lib/motion.ts';
	import { devicesOf, isWeak, sortClients, type Device } from '#lib/network.ts';
	import { useClients, useFeatures } from '#lib/queries.ts';
	import { text } from '#lib/text.ts';
	import { isLate, wakerOf } from '#lib/wake.svelte.ts';
	import { wide } from '#lib/wide.ts';

	const clients = useClients();
	const features = useFeatures();
	let canWake = $derived(
		features.data?.features.some(({ feature, on }) => feature === 'wake_on_lan' && on) ?? false
	);

	// The network in the address, such as `#/devices?network=guest`. With the hash router, the query is part of the hash.
	// Context7: /sveltejs/kit, "Storing state in the URL"
	const linked = new URLSearchParams(page.url.hash.split('?')[1]).get('network');

	let search = $state('');
	let chosen = $derived(page.params.mac);
	let checked = $derived(clients.data?.checked != null);
	let all = $derived(sortClients(clients.data ? devicesOf(clients.data) : []));
	let filters = $derived.by(() => {
		// The linked network stays, also when its last device leaves.
		const names = [linked, ...all.map(({ network }) => network)]
			.filter((name, index, names) => name !== null && names.indexOf(name) === index)
			.map(String);
		return [
			{ key: 'all', label: text.clients.filters.all, test: () => true },
			{ key: 'weak', label: text.clients.filters.weak, test: isWeak },
			...(['wifi', 'wired'] as const).map((type) => ({
				key: type,
				label: text.clients.filters[type],
				test: (client: Device) => client.connection.type === type
			})),
			{ key: 'left', label: text.clients.filters.left, test: ({ left }: Device) => left ?? false },
			// With one network, it would be the same as all.
			...(names.length > 1
				? names.toSorted((a, b) => +(b === 'lan') - +(a === 'lan') || a.localeCompare(b))
				: []
			).map((name) => ({
				key: `network ${name}`,
				label: text.networks.name(name),
				test: (client: Device) => client.network === name
			}))
		];
	});
	let filtered = $state(linked ? `network ${linked}` : 'all');
	let filter = $derived(filters.find(({ key }) => key === filtered) ?? filters[0]!);
	let shown = $derived.by(() => {
		const wanted = search.trim().toLowerCase();
		return all
			.filter(filter.test)
			.filter((client) =>
				[client.name ?? text.clients.unnamed, client.address, client.mac].some((value) =>
					value?.toLowerCase().includes(wanted)
				)
			);
	});

	// The device that is open when nobody has chosen one. It stays while the list has it, also when the order changes, so
	// that nothing moves away from somebody who reads it. Without a match, it stays too, so that the page isn't blank.
	let kept: string | undefined;
	let first = $derived.by(() => {
		if (chosen || !checked || !wide.current) return;
		const isKept = ({ mac }: Device) => mac === kept;
		return (shown.find(isKept) ?? shown[0] ?? all.find(isKept))?.mac;
	});
	$effect(() => {
		kept = first;
	});
	const nameOf = (mac: string) => {
		const client = all.find((client) => client.mac === mac);
		return client ? (client.name ?? text.clients.unnamed) : text.client.gone;
	};
	let open = $derived.by(() => {
		const id = checked ? (chosen ?? first) : undefined;
		return id === undefined ? undefined : { id, title: nameOf(id) };
	});

	const apple = /Mac|iPhone|iPad/.test(navigator.userAgent);

	// The arrow keys move through the list, from the search field on.
	let list = $state<HTMLElement>();
	function onkeydown(event: KeyboardEvent) {
		const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
		if (!step || !list) return;
		const links = [...list.querySelectorAll<HTMLElement>('a')];
		const next = links.indexOf(document.activeElement as HTMLElement) + step;
		event.preventDefault();
		(next < 0 ? document.getElementById('find-device') : links[next])?.focus();
	}

	// A row that moves to another place loses the keyboard focus, and so does one whose button goes away.
	$effect.pre(() => {
		void shown;
		const row = list?.contains(document.activeElement) && document.activeElement?.closest('li');
		if (!row) return;
		const ids = [document.activeElement?.id, row.querySelector('a')?.id];
		void tick().then(() => {
			if (document.activeElement !== document.body) return;
			const next = ids.map((id) => document.getElementById(id ?? '')).find((found) => found);
			next?.focus({ preventScroll: true });
		});
	});

	let news = $derived(
		all.flatMap((client) => {
			// Its detail says the same.
			if (client.mac === open?.id) return [];
			const name = client.name ?? text.clients.unnamed;
			if (wakerOf(client.mac).failure) return [text.wake.news.notSent(name)];
			const wake = clients.data?.wakes.find(({ mac }) => mac === client.mac);
			if (!wake) return [];
			if (wake.took === null) return isLate(wake) ? [text.wake.news.late(name)] : [];
			return wake.connected ? [] : [text.wake.news.back(name)];
		})
	);
	$effect(() => {
		for (const { mac, left } of all) wakerOf(mac).follow(!!left);
	});
</script>

<svelte:head>
	<title>{chosen && open ? open.title : text.nav.devices} · {text.product}</title>
</svelte:head>

{#snippet devices()}
	<p role="status" class="sr-only">{news.join('. ')}</p>
	{#if all.length}
		<div class="mt-4 flex flex-col gap-2">
			<label class="relative">
				<span class="sr-only">{text.clients.search}</span>
				<Search
					size={18}
					class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-muted"
					aria-hidden="true"
				/>
				<input
					id="find-device"
					type="search"
					aria-keyshortcuts="Control+K Meta+K"
					{onkeydown}
					bind:value={search}
					placeholder={text.clients.search}
					autocomplete="off"
					class="peer h-11 w-full rounded-lg border border-edge bg-transparent pr-3 pl-9.5 placeholder:text-ink-muted"
				/>
				<kbd
					aria-hidden="true"
					class="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded-sm border border-line px-1.5 font-sans text-xs leading-5 text-ink-muted peer-focus:hidden peer-[:not(:placeholder-shown)]:hidden lg:block"
				>
					{text.clients.shortcut(apple)}
				</kbd>
			</label>
			<div role="group" aria-label={text.clients.filter} class="-mx-2.5 flex flex-wrap">
				{#each filters as { key, label, test } (key)}
					{const count = $derived(all.filter(test).length)}
					{#if key === 'all' || count > 0 || filter.key === key}
						<button
							class="min-h-11 rounded-lg px-2.5 text-[15px] font-medium text-ink-muted hover:text-ink aria-pressed:bg-raised aria-pressed:text-ink"
							aria-pressed={filter.key === key}
							onclick={() => (filtered = key)}
						>
							{label}
							{count}
						</button>
					{/if}
				{/each}
			</div>
		</div>
		{#if shown.length}
			<ul bind:this={list} aria-label={text.nav.devices} class="mt-3">
				{#each shown as client (client.mac)}
					{const wake = $derived(clients.data?.wakes.find(({ mac }) => mac === client.mac))}
					<li animate:flip={lasting(200)}>
						<ListRow
							id={client.mac}
							href={resolve('/devices/[[mac]]', { mac: client.mac })}
							name={client.name ?? text.clients.unnamed}
							open={client.mac === open?.id}
							muted={client.left}
							action={client.left && canWake ? action : undefined}
							{onkeydown}
						>
							{#snippet icon()}<DeviceIcon {client} />{/snippet}
							{#snippet state()}<DeviceState {client} {wake} />{/snippet}
						</ListRow>
						{#snippet action()}<WakeButton {client} {wake} />{/snippet}
					</li>
				{/each}
			</ul>
		{:else}
			<div class="mt-8">
				<p>{text.clients.noMatch}</p>
				<button
					class="button-quiet mt-3"
					onclick={() => {
						search = '';
						filtered = 'all';
					}}
				>
					{text.clients.reset}
				</button>
			</div>
		{/if}
	{/if}
{/snippet}

<ListDetail
	source={clients}
	answer={!checked
		? text.clients.loading
		: all.length
			? text.clients.title(all.length)
			: text.clients.none}
	list={checked && (all.length || chosen) ? devices : undefined}
	{open}
	{chosen}
	back={{ href: resolve('/devices/[[mac]]', {}), label: text.client.back }}
>
	{#snippet detail()}{#if open}<DeviceDetail mac={open.id} />{/if}{/snippet}
</ListDetail>
