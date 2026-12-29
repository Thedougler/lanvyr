<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import { tick } from 'svelte';
	import { flip } from 'svelte/animate';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import EthernetPort from '@lucide/svelte/icons/ethernet-port';
	import DeviceIcon from '#lib/components/DeviceIcon.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import SignalBars from '#lib/components/SignalBars.svelte';
	import WakeInList from '#lib/components/WakeInList.svelte';
	import { lasting } from '#lib/motion.ts';
	import { devicesOf, isWeak, signalOf, sortClients, type Device } from '#lib/network.ts';
	import { useClients, useFeatures } from '#lib/queries.ts';
	import { speed, text } from '#lib/text.ts';
	import type { LayoutProps } from './$types';
	import { isLate, wakerOf } from '#lib/wake.svelte.ts';

	let { children }: LayoutProps = $props();
	const clients = useClients();
	const features = useFeatures();
	let canWake = $derived(
		features.data?.features.some(({ feature, on }) => feature === 'wake_on_lan' && on) ?? false
	);

	// The network in the address, such as `#/devices?network=guest`. With the hash router, the query is part of the hash.
	// Context7: /sveltejs/kit, "Storing state in the URL"
	const linked = new URLSearchParams(page.url.hash.split('?')[1]).get('network');

	let search = $state('');
	let selected = $derived(page.params.mac);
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
	let chosen = $state(linked ? `network ${linked}` : 'all');
	let filter = $derived(filters.find(({ key }) => key === chosen) ?? filters[0]!);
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

	const by = ({ connection }: Device) =>
		connection.type === 'wifi' ? text.clients.wifi(connection.band) : text.clients.wired;
	const apple = /Mac|iPhone|iPad/.test(navigator.userAgent);

	// The arrow keys move through the list, from the search field on.
	let table = $state<HTMLElement>();
	function onkeydown(event: KeyboardEvent) {
		const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
		if (!step || !table) return;
		const links = [...table.querySelectorAll<HTMLElement>('a')];
		const next = links.indexOf(document.activeElement as HTMLElement) + step;
		event.preventDefault();
		(next < 0 ? document.getElementById('find-device') : links[next])?.focus();
	}

	// A row that moves to another place loses the keyboard focus, and so does one whose button goes away.
	$effect.pre(() => {
		void shown;
		const row = table?.contains(document.activeElement) && document.activeElement?.closest('tr');
		if (!row) return;
		const ids = [document.activeElement?.id, row.querySelector('a')?.id];
		void tick().then(() => {
			if (document.activeElement !== document.body) return;
			const next = ids.map((id) => document.getElementById(id ?? '')).find((found) => found);
			next?.focus({ preventScroll: true });
		});
	});

	// With a device open, its page says the same.
	let news = $derived(
		(selected ? [] : all).flatMap((client) => {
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

	// Back in the list, the keyboard continues at the device that was open.
	afterNavigate(({ from, to }) => {
		const mac = from?.params?.mac;
		if (mac && !to?.params?.mac) document.getElementById(`device-${mac}`)?.focus();
	});
</script>

<svelte:head><title>{text.nav.devices} · {text.product}</title></svelte:head>

<div
	class={[
		'min-w-0 overflow-x-clip',
		selected && !clients.error && 'lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(340px,432px)]'
	]}
>
	<main
		class={[
			'mx-auto w-full max-w-332 px-6 pt-5 pb-14 lg:px-12 lg:pt-10',
			// The notice about an error replaces both the list and the open device.
			selected && !clients.error && 'max-lg:hidden'
		]}
	>
		{#if clients.error}
			<Notice error={clients.error} last={clients.dataUpdatedAt} />
		{:else}
			<div role="status">
				<h1 class={all.length ? 'sr-only' : 'title'}>
					{clients.data?.checked == null
						? text.clients.loading
						: all.length
							? text.clients.title(all.length)
							: text.clients.none}
				</h1>
			</div>
			<p role="status" class="sr-only">{news.join('. ')}</p>
			{#if all.length}
				<div class="flex flex-wrap items-center gap-x-4 gap-y-3">
					<label class="relative max-sm:w-full">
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
							class="peer h-11 w-full rounded-lg border border-edge bg-transparent pr-3 pl-9.5 placeholder:text-ink-muted sm:w-64"
						/>
						<kbd
							aria-hidden="true"
							class="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded-sm border border-line px-1.5 font-sans text-xs leading-5 text-ink-muted peer-focus:hidden peer-[:not(:placeholder-shown)]:hidden lg:block"
						>
							{text.clients.shortcut(apple)}
						</kbd>
					</label>
					<div role="group" aria-label={text.clients.filter} class="flex flex-wrap gap-1">
						{#each filters as { key, label, test } (key)}
							{const count = $derived(all.filter(test).length)}
							{#if key === 'all' || count > 0 || filter.key === key}
								<button
									class="min-h-11 rounded-lg px-3 font-medium text-ink-muted hover:text-ink aria-pressed:bg-raised aria-pressed:text-ink"
									aria-pressed={filter.key === key}
									onclick={() => (chosen = key)}
								>
									{label}
									{count}
								</button>
							{/if}
						{/each}
					</div>
				</div>
				{#if shown.length}
					<table
						bind:this={table}
						class="-mx-2 mt-3 w-[calc(100%+1rem)] table-fixed border-separate border-spacing-0 text-left lg:mt-4"
					>
						<colgroup>
							<!-- Beside an open device, the connection gives its room to the state. -->
							<col class={['w-[62%] sm:w-[32%]', selected && 'lg:max-xl:w-[38%]']} />
							<col class={['sm:w-[19%]', selected && 'lg:max-xl:hidden']} />
							<col class={['max-sm:hidden sm:w-[26%]', selected && 'lg:max-xl:w-auto']} />
						</colgroup>
						<thead class="sr-only">
							<tr>
								<th>{text.clients.name}</th>
								<th class={['max-sm:hidden', selected && 'max-xl:hidden']}>{text.clients.by}</th>
								<th>{text.clients.connection}</th>
								<th class={['max-md:hidden', selected && 'max-[1400px]:hidden']}>
									{text.clients.address}
								</th>
							</tr>
						</thead>
						<tbody>
							{#each shown as client (client.mac)}
								<tr
									animate:flip={lasting(200)}
									class={[
										'relative [clip-path:inset(0_round_8px)] [&>td]:h-11.5 [&>td]:px-2',
										client.mac === selected ? 'bg-raised' : 'hover:bg-raised/60'
									]}
								>
									<td>
										<a
											id="device-{client.mac}"
											href={resolve('/devices/[mac]', { mac: client.mac })}
											data-sveltekit-reset="false"
											{onkeydown}
											aria-current={client.mac === selected ? 'true' : undefined}
											class={[
												client.left && 'text-ink-muted',
												'flex items-center gap-3 font-semibold after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent'
											]}
										>
											<DeviceIcon {client} />
											<span class="truncate" title={client.name}>
												{client.name ?? text.clients.unnamed}
											</span>
										</a>
									</td>
									<td class={['text-ink-muted max-sm:hidden', selected && 'max-xl:hidden']}>
										{by(client)}
									</td>
									<td
										class={[isWeak(client) ? 'text-warn' : 'text-ink-muted', 'max-sm:text-right']}
									>
										<span class="flex items-center gap-2.5 whitespace-nowrap max-sm:justify-end">
											{#if client.left}
												<WakeInList
													{client}
													{canWake}
													wake={clients.data?.wakes.find(({ mac }) => mac === client.mac)}
													narrow={selected !== undefined}
												/>
											{:else if client.connection.type === 'wired'}
												<EthernetPort size={16} aria-hidden="true" />
												{client.connection.speed
													? speed(client.connection.speed)
													: text.clients.cable}
											{:else}
												{const signal = $derived(signalOf(client))}
												<SignalBars signal={client.connection.signal} />
												<!-- The bars alone say that it's good. -->
												<span class={signal === 'good' ? 'sr-only' : undefined}>
													{text.clients.strength[signal]}
												</span>
											{/if}
										</span>
									</td>
									<td
										class={[
											'font-mono text-sm text-ink-muted max-md:hidden',
											selected && 'max-[1400px]:hidden'
										]}
									>
										{client.address ?? text.client.unknown}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{:else}
					<div class="mt-8">
						<p>{text.clients.noMatch}</p>
						<button
							class="button-quiet mt-3"
							onclick={() => {
								search = '';
								chosen = 'all';
							}}
						>
							{text.clients.reset}
						</button>
					</div>
				{/if}
			{/if}
		{/if}
	</main>
	{#if !clients.error}{@render children()}{/if}
</div>
