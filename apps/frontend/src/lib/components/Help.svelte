<script lang="ts">
	// Beside the part that fails: what to try, and what to tell the provider.
	import type { Health } from '@lanvyr/api-client';
	import Check from '@lucide/svelte/icons/check';
	import CopyIcon from '@lucide/svelte/icons/copy';
	import { copy } from '#lib/copy.ts';
	import { scale } from 'svelte/transition';
	import { pop } from '#lib/motion.ts';
	import { text } from '#lib/text.ts';

	interface Props {
		topic:
			| 'uplink'
			| 'cable'
			| 'address'
			| 'gateway'
			| 'outside'
			| 'dns'
			| 'unstable'
			| 'wifi'
			| 'wired';
		health: Health;
		at: (age: number) => Date;
	}
	let { topic, health, at }: Props = $props();
	let copied = $state<boolean>();

	let facts = $derived.by((): [string, string, boolean][] => {
		if (!['address', 'gateway', 'outside', 'unstable'].includes(topic)) return [];
		const since: [string, string, boolean][] =
			health.since === null ? [] : [[text.details.since, text.client.at(at(health.since)), false]];
		return [
			...since,
			[text.details.gateway, health.gateway ?? text.details.none, health.gateway !== null],
			[text.details.address, health.address ?? text.details.none, health.address !== null],
			[text.details.cable, text.connected(health.speed), false]
		];
	});

	async function copyFacts() {
		copied = await copy(facts.map(([label, value]) => `${label}: ${value}`).join('\n'));
	}
</script>

<div
	class={[
		'mt-2 mb-1.5 ml-10 grid gap-x-9 gap-y-4 rounded-xl border p-4 lg:grid-cols-[1fr_auto] lg:px-6 lg:py-5',
		topic === 'unstable' ? 'border-warn-line bg-warn-surface' : 'border-bad-line bg-bad-surface'
	]}
>
	<ol class="flex max-w-[65ch] list-decimal flex-col gap-1.5 pl-5">
		{#each text.help[topic] as step (step)}<li>{step}</li>{/each}
	</ol>
	{#if facts.length}
		<div>
			<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[15px]">
				{#each facts as [label, value, code] (label)}
					<dt class="text-ink-muted">{label}</dt>
					<dd class={['break-all', code && 'font-mono text-sm leading-6']}>{value}</dd>
				{/each}
			</dl>
			<button class="button-quiet mt-3.5" onclick={copyFacts}>
				{const Icon = $derived(copied ? Check : CopyIcon)}
				{#key Icon}<span in:scale={pop()}><Icon size={18} aria-hidden="true" /></span>{/key}
				{text.details.copy}
			</button>
			<p class={['text-[15px]', copied === false ? 'mt-2' : 'sr-only']} role="status">
				{copied === undefined ? '' : copied ? text.details.copied : text.details.copyFailed}
			</p>
		</div>
	{/if}
</div>
