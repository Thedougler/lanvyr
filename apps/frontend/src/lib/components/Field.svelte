<script lang="ts">
	// A text field with its label above it, and what is wrong with it below.
	import type { HTMLInputAttributes } from 'svelte/elements';

	interface Props extends HTMLInputAttributes {
		label: string;
		value: string;
		error?: string | undefined;
		input?: HTMLInputElement | undefined;
	}
	let {
		label,
		value = $bindable(),
		input = $bindable(),
		error,
		class: extra,
		...rest
	}: Props = $props();
	const id = $props.id();
</script>

<div class="flex flex-col gap-1.5">
	<label for={id} class="font-semibold">{label}</label>
	<input
		{id}
		bind:this={input}
		bind:value
		class={['field', extra]}
		autocapitalize="off"
		spellcheck="false"
		aria-invalid={error ? true : undefined}
		aria-describedby={error ? `${id}-error` : undefined}
		{...rest}
	/>
	{#if error}<p id="{id}-error" class="text-sm text-bad">{error}</p>{/if}
</div>
