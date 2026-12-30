<script lang="ts">
	// Changes which cable ports a network has. Each port has the network of a device that knows nothing about VLANs, and can
	// have this one beside it, tagged.
	import { setPorts, type Network, type PortChange, type PortState } from '@lanvyr/api-client';
	import { untrack } from 'svelte';
	import type { Change } from '#lib/change.svelte.ts';
	import ChangeForm from '#lib/components/ChangeForm.svelte';
	import { useClients } from '#lib/queries.ts';
	import { session } from '#lib/session.svelte.ts';
	import { text } from '#lib/text.ts';

	interface Props {
		network: Network;
		all: Network[];
		membership: NonNullable<Network['membership']>;
		onclose: () => void;
	}
	let { network, all, membership, onclose }: Props = $props();
	const words = text.changePorts;
	const id = $props.id();

	/** The networks on one VLAN of a bridge, which have the same ports. Mostly it's one network. */
	interface Vlan {
		/** The one that a change is sent for. */
		first: Network;
		names: string[];
		label: string;
	}
	const vlans = untrack(() => {
		const keyOf = ({ vlans, ports, membership }: Network) =>
			JSON.stringify([vlans, ports, membership?.ports.map(({ name }) => name)]);
		const onVlans = all.filter(({ vlans }) => vlans.length);
		return [...new Set(onVlans.map(keyOf))].map((key): Vlan => {
			const networks = onVlans.filter((other) => keyOf(other) === key);
			const names = networks.map(({ name }) => name);
			return {
				first: names.includes(network.name) ? network : networks[0]!,
				names,
				label: text.networks.names(names.map(text.networks.name))
			};
		});
	});
	const own = untrack(() => vlans.find(({ first }) => first === network)!);
	const has = ({ first }: Vlan, name: string, tagged: boolean) =>
		first.ports.some((port) => port.name === name && port.tagged === tagged);

	interface Place {
		/** The network that has the port untagged. There is one at most. */
		main: Vlan | undefined;
		/** Whether this network has it tagged. It only counts while `main` is another one. */
		also: boolean;
	}
	let ports = $state.raw(
		untrack(() =>
			membership.ports.map(({ name, can_untag }) => {
				const main = vlans.find((vlan) => has(vlan, name, false));
				const before: Place = { main, also: has(own, name, true) };
				// Only this network gets or loses a port here (ADR 0016).
				const others = vlans.filter(({ first }) =>
					first.membership?.ports.some((port) => port.name === name)
				);
				const choices: (Vlan | undefined)[] =
					main === own
						? [...others, undefined]
						: main
							? vlans.filter((vlan) => vlan === main || vlan === own)
							: [undefined, own];
				return { name, can_untag, before, now: before, choices };
			})
		)
	);
	type Port = (typeof ports)[number];
	function place(port: Port, change: Partial<Place>) {
		ports = ports.map((other) =>
			other.name === port.name ? { ...other, now: { ...other.now, ...change } } : other
		);
	}

	const stateOf = ({ main, also }: Place): PortState =>
		main === own ? 'untagged' : also ? 'tagged' : 'off';
	const isMoved = ({ before, now }: Port) => now.main !== before.main;
	const isChanged = (port: Port) => isMoved(port) || stateOf(port.now) !== stateOf(port.before);

	/** What is on the port now, so that somebody who plugs in a cable sees which port it is. */
	const cableOf = (name: string) => membership.ports.find((port) => port.name === name);
	function cableText(name: string): string {
		const port = cableOf(name);
		if (port?.connected == null) return words.cableUnknown;
		return port.connected ? text.connected(port.speed) : text.unplugged;
	}

	const clients = useClients();
	let known = $derived(clients.data?.checked != null && !clients.error);
	let wired = $derived(
		(clients.data?.clients ?? []).flatMap(({ connection, network, name, address, mac }) =>
			connection.type === 'wired'
				? [{ port: connection.port, network, name: name ?? address ?? mac }]
				: []
		)
	);
	/** The devices of a network on a port, also those behind a switch. */
	const devicesOn = (port: string, { names }: Vlan) =>
		wired
			.filter((device) => device.port === port && names.includes(device.network ?? ''))
			.map(({ name }) => name);

	/** What a change does to a port in the other networks, and to the devices on it. */
	function effectOf(port: Port): string {
		const { name, before, now } = port;
		if (!isChanged(port)) return '';
		const effects: string[] = [];
		const left = isMoved(port) ? before.main : undefined;
		if (left && now.main && !(left === own && now.also))
			effects.push(words.leaves(name, left.label));
		const isElsewhere = vlans.some((vlan) => vlan !== own && has(vlan, name, true));
		if (port.can_untag && !now.main && !now.also && !isElsewhere) effects.push(words.unused(name));

		const moved = left ? devicesOn(name, left) : [];
		if (left && moved.length)
			effects.push(now.main ? words.moves(moved, now.main.label) : words.loses(moved, left.label));
		// A device that tells networks apart loses the one that the port doesn't have with a tag any more.
		const untagged = [own, ...(now.main && now.main !== own ? [now.main] : [])].filter(
			(vlan) => has(vlan, name, true) && !(vlan === own && stateOf(now) === 'tagged')
		);
		for (const vlan of untagged) {
			const lost = devicesOn(name, vlan);
			if (lost.length) effects.push(words.loses(lost, vlan.label));
		}

		// The router knows of some devices only that they are on a cable.
		const affected = [left, ...untagged].flatMap((vlan) => vlan?.names ?? []);
		const unplaced = wired.some(
			({ port, network }) =>
				(port === null && (network === null || affected.includes(network))) ||
				(port === name && network === null)
		);
		if ((!known || unplaced) && cableOf(name)?.connected !== false)
			effects.push(words.unsure(name));
		return effects.join(' ');
	}
	let replug = $derived(
		ports.some((port) => isMoved(port) && port.now.main && cableOf(port.name)?.connected !== false)
	);

	const focusFirst = (list: HTMLElement) =>
		list.querySelector<HTMLElement>('select, input')?.focus();

	async function send(): Promise<Change | undefined> {
		const networks: PortChange = {};
		const put = (network: string, port: string, state: PortState) => {
			(networks[network] ??= {})[port] = state;
		};
		for (const port of ports) {
			const { name, before, now } = port;
			if (isMoved(port) && now.main) put(now.main.first.name, name, 'untagged');
			if (stateOf(now) !== stateOf(before)) put(network.name, name, stateOf(now));
		}
		if (!Object.keys(networks).length) return void onclose();
		const { timeout, change } = await setPorts(session.id ?? '', networks);
		const until = Date.now() + timeout * 1000;
		return { kind: 'ports', id: change, until, network: network.name };
	}
</script>

<ChangeForm {send} {onclose} effect={replug ? words.effect : undefined} failed={words.failed}>
	<ul {@attach focusFirst} class="flex flex-col gap-4" aria-label={text.networks.ports}>
		{#each ports as port (port.name)}
			{const { name, can_untag, now, choices } = $derived(port)}
			<li>
				<div class="flex flex-wrap items-baseline justify-between gap-x-3 pb-1.5">
					<label for="{id}-{name}" class="font-semibold wrap-anywhere">
						{name}
					</label>
					<span id="{id}-{name}-cable" class="text-[15px] text-ink-muted">{cableText(name)}</span>
				</div>
				{#if can_untag}
					<select
						id="{id}-{name}"
						{name}
						bind:value={() => now.main, (main) => place(port, { main })}
						aria-describedby="{id}-{name}-cable"
						class="field"
					>
						{#each choices as vlan (vlan)}
							<option value={vlan}>{vlan?.label ?? words.none}</option>
						{/each}
					</select>
				{:else}
					<p>{words.outside}</p>
				{/if}
				{#if now.main !== own}
					<label class="flex min-h-11 items-center gap-2.5 text-[15px]">
						<input
							type="checkbox"
							id={can_untag ? undefined : `${id}-${name}`}
							name={can_untag ? `${name}-tagged` : name}
							bind:checked={() => now.also, (also) => place(port, { also })}
							aria-label="{words.also(text.networks.name(network.name))}, {name}"
							class="size-4.5 shrink-0"
						/>
						{words.also(text.networks.name(network.name))}
					</label>
				{/if}
				<p class="text-[15px] wrap-anywhere not-empty:mt-1.5" aria-live="polite">
					{effectOf(port)}
				</p>
			</li>
		{/each}
	</ul>
</ChangeForm>
