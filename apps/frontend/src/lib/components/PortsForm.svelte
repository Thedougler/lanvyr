<script lang="ts">
	// Changes which cable ports a network has.
	import { setPorts, type Network, type PortState } from '@lanvyr/api-client';
	import { untrack } from 'svelte';
	import type { Change } from '#lib/change.svelte.ts';
	import ChangeForm from '#lib/components/ChangeForm.svelte';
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

	function stateOf({ ports }: Network, name: string): PortState {
		const port = ports.find((port) => port.name === name);
		return port ? (port.tagged ? 'tagged' : 'untagged') : 'off';
	}
	const ports = untrack(() =>
		membership.ports.map((port) => ({ ...port, before: stateOf(network, port.name) }))
	);
	let states = $state(Object.fromEntries(ports.map(({ name, before }) => [name, before])));
	let changed = $derived(ports.filter(({ name, before }) => states[name] !== before));

	/** What happens to a changed port outside of this network. */
	function elsewhere(name: string, can_untag: boolean): string | undefined {
		const others = all.filter((other) => other.name !== network.name);
		if (states[name] === 'off')
			return can_untag && others.every((other) => stateOf(other, name) === 'off')
				? words.unused(name)
				: undefined;
		// A port is untagged in one network at most.
		const left = others.find((other) => stateOf(other, name) === 'untagged');
		return states[name] === 'untagged' && left
			? words.leaves(name, text.networks.name(left.name))
			: undefined;
	}
	let effect = $derived(
		[...changed.map(({ name, can_untag }) => elsewhere(name, can_untag)), words.effect]
			.filter(Boolean)
			.join(' ')
	);

	const focus = (select: HTMLSelectElement) => select.focus();

	async function send(): Promise<Change | undefined> {
		if (!changed.length) return void onclose();
		const { timeout, change } = await setPorts(session.id ?? '', {
			network: network.name,
			ports: Object.fromEntries(changed.map(({ name, before }) => [name, states[name] ?? before]))
		});
		const until = Date.now() + timeout * 1000;
		return { kind: 'ports', id: change, until, network: network.name };
	}
</script>

<ChangeForm {send} {onclose} {effect} failed={words.failed}>
	<div class="grid grid-cols-[auto_minmax(8rem,1fr)] items-center gap-x-3 gap-y-2">
		{#each ports as { name, can_untag }, index (name)}
			<label for="{id}-{name}" class="font-semibold wrap-anywhere">{name}</label>
			<select
				id="{id}-{name}"
				{name}
				{@attach index === 0 && focus}
				bind:value={states[name]}
				class="field"
			>
				<option value="off">{words.states.off}</option>
				{#if can_untag}<option value="untagged">{words.states.untagged}</option>{/if}
				<option value="tagged">{words.states.tagged}</option>
			</select>
		{/each}
	</div>
</ChangeForm>
