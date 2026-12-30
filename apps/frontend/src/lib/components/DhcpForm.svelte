<script lang="ts">
	// Changes which addresses a network gives out, and for how long.
	import { addressNumber, setDhcp, type Network } from '@lanvyr/api-client';
	import { untrack } from 'svelte';
	import type { Change } from '#lib/change.svelte.ts';
	import ChangeForm from '#lib/components/ChangeForm.svelte';
	import Field from '#lib/components/Field.svelte';
	import { session } from '#lib/session.svelte.ts';
	import { text } from '#lib/text.ts';

	interface Props {
		network: Network;
		dhcp: NonNullable<Network['dhcp']>;
		onclose: () => void;
	}
	let { network, dhcp, onclose }: Props = $props();
	const words = text.changeDhcp;
	const id = $props.id();

	const [minute, hour, day] = [60, 3600, 86_400];
	const before = untrack(() => ({ range: dhcp.range, lease: dhcp.lease ?? 0 }));
	// In seconds. 0 is for good, and stands last. Another one that somebody set in LuCI is also there.
	const leases = [30 * minute, hour, 2 * hour, 6 * hour, 12 * hour, day, 3 * day, 7 * day, 0];
	const choices = [...new Set([...leases, before.lease])].toSorted(
		(a, b) => (a || Infinity) - (b || Infinity) || 0
	);

	let first = $state(before.range?.from ?? '');
	let last = $state(before.range?.to ?? '');
	let lease = $state(before.lease);
	let tried = $state(false);
	let firstField = $state<HTMLInputElement>();
	let lastField = $state<HTMLInputElement>();
	let leaseField = $state<HTMLSelectElement>();

	const number = (address: string) => addressNumber(address.trim()) ?? NaN;
	function problem(address: string): string | undefined {
		const { from, to } = dhcp.limits;
		if (!(number(address) >= number(from) && number(address) <= number(to)))
			return words.outside(from, to);
		return address.trim() === network.address?.address ? words.router : undefined;
	}
	let firstError = $derived(before.range ? problem(first) : undefined);
	let lastError = $derived(
		before.range
			? (problem(last) ?? (number(last) < number(first) ? words.backwards : undefined))
			: undefined
	);

	$effect(() => (firstField ?? leaseField)?.focus());

	async function send(): Promise<Change | undefined> {
		tried = true;
		if (firstError) return void firstField?.focus();
		if (lastError) return void lastField?.focus();
		const [from, to] = [first.trim(), last.trim()];
		const moved = before.range && (from !== before.range.from || to !== before.range.to);
		if (!moved && lease === before.lease) return void onclose();
		const { timeout, change } = await setDhcp(session.id ?? '', {
			network: network.name,
			...(moved ? { from, to } : {}),
			...(lease === before.lease ? {} : { lease })
		});
		const until = Date.now() + timeout * 1000;
		return { kind: 'dhcp', id: change, until, network: network.name };
	}
</script>

<ChangeForm {send} {onclose} effect={words.effect} failed={words.failed}>
	{#if before.range}
		<Field
			bind:input={firstField}
			bind:value={first}
			name="first"
			label={words.first}
			class="font-mono"
			error={tried ? firstError : undefined}
		/>
		<Field
			bind:input={lastField}
			bind:value={last}
			name="last"
			label={words.last}
			class="font-mono"
			error={tried ? lastError : undefined}
		/>
	{/if}
	<div class="flex flex-col gap-1.5">
		<label for="{id}-lease" class="font-semibold">{words.lease}</label>
		<select id="{id}-lease" name="lease" bind:this={leaseField} bind:value={lease} class="field">
			{#each choices as seconds (seconds)}
				<option value={seconds}>{words.leaseTime(seconds)}</option>
			{/each}
		</select>
	</div>
</ChangeForm>
