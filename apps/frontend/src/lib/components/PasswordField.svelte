<script lang="ts">
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import { text } from '#lib/text.ts';

	interface Props {
		id: string;
		label: string;
		value: string;
		autocomplete: 'current-password' | 'new-password';
		error?: string;
		hint?: string;
		oninput?: () => void;
		input?: HTMLInputElement;
	}
	let {
		id,
		label,
		value = $bindable(),
		autocomplete,
		error,
		hint,
		oninput,
		input = $bindable()
	}: Props = $props();
	let visible = $state(false);
</script>

<div class="flex flex-col gap-1.5">
	<label for={id} class="font-semibold">{label}</label>
	<div class="relative">
		<input
			{id}
			bind:this={input}
			bind:value
			{oninput}
			{autocomplete}
			type={visible ? 'text' : 'password'}
			autocapitalize="off"
			spellcheck="false"
			aria-invalid={error ? true : undefined}
			aria-describedby="{id}-help"
			class="h-12 w-full rounded-lg border border-edge bg-surface pr-13 pl-3.5 aria-invalid:border-bad"
		/>
		<button
			type="button"
			class="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-lg text-ink-muted hover:text-ink"
			aria-label={visible ? text.signIn.hide : text.signIn.show}
			onclick={() => (visible = !visible)}
		>
			{#if visible}<EyeOff size={20} />{:else}<Eye size={20} />{/if}
		</button>
	</div>
	<p id="{id}-help" class={['text-sm', error ? 'text-bad' : 'text-ink-muted']} aria-live="polite">
		{error ?? hint ?? ''}
	</p>
</div>
