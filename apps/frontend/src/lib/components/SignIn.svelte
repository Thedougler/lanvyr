<script lang="ts">
	import { ApiError, signIn } from '@lanvyr/api-client';
	import { signedIn } from '#lib/queries.ts';
	import { session } from '#lib/session.svelte.ts';
	import { text } from '#lib/text.ts';
	import PasswordField from './PasswordField.svelte';

	let password = $state('');
	let error = $state<string>();
	let busy = $state(false);
	let field = $state<HTMLInputElement>();

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = password ? undefined : text.signIn.empty;
		if (error) return field?.focus();
		busy = true;
		try {
			await signedIn(await signIn(password));
		} catch (cause) {
			const denied = cause instanceof ApiError && cause.reason === 'denied';
			error = denied ? text.signIn.wrong : text.unreachable.title;
			field?.focus();
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>{text.signIn.title} · {text.product}</title></svelte:head>

<h1 class="sr-only">{text.signIn.title}</h1>
{#if session.ended}<p class="text-ink-muted">{text.signIn.ended}</p>{/if}
<form onsubmit={submit} class="flex flex-col gap-3">
	<!-- For password managers. -->
	<input type="text" name="username" value="root" autocomplete="username" hidden readonly />
	<PasswordField
		id="password"
		label={text.signIn.password}
		autocomplete="current-password"
		bind:input={field}
		bind:value={password}
		{error}
		oninput={() => (error = undefined)}
	/>
	<button class="button-primary" disabled={busy}>{text.signIn.submit}</button>
</form>
<details class="text-[15px]">
	<summary class="link -my-2.5 w-fit cursor-pointer py-2.5">{text.signIn.forgotten}</summary>
	{#each text.signIn.reset as paragraph (paragraph)}
		<p class="mt-2.5 text-ink-muted">{paragraph}</p>
	{/each}
</details>
