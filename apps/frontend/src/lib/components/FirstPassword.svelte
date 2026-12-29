<script lang="ts">
	// The first change Lanvyr makes to a router (ADR 0008).
	import { ApiError, minPasswordLength, setPassword, signIn } from '@lanvyr/api-client';
	import { text } from '#lib/text.ts';
	import PasswordField from './PasswordField.svelte';
	import { signedIn, type useSummary } from '#lib/queries.ts';

	let { summary }: { summary: ReturnType<typeof useSummary> } = $props();
	let password = $state('');
	let repeated = $state('');
	let tried = $state(false);
	let failure = $state<string>();
	let busy = $state(false);
	let passwordField = $state<HTMLInputElement>();
	let repeatField = $state<HTMLInputElement>();

	let missing = $derived(minPasswordLength - [...password].length);
	let tooShort = $derived(missing > 0);
	let different = $derived(password !== repeated);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		tried = true;
		failure = undefined;
		if (tooShort) return passwordField?.focus();
		if (different) return repeatField?.focus();
		busy = true;
		try {
			// A router without a password lets everyone in with an empty one.
			const id = await signIn('');
			await setPassword(id, password);
			await signedIn(id);
		} catch (cause) {
			const reason = cause instanceof ApiError ? cause.reason : 'failed';
			// Someone else just set it.
			if (reason === 'denied') await summary.refetch();
			failure = reason === 'unreachable' ? text.unreachable.title : text.firstPassword.failed;
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>{text.firstPassword.title} · {text.product}</title></svelte:head>

<h1 class="text-[28px] leading-tight font-semibold tracking-tight">{text.firstPassword.title}</h1>
<form onsubmit={submit} class="flex flex-col gap-3">
	<input type="text" name="username" value="root" autocomplete="username" hidden readonly />
	<PasswordField
		id="new-password"
		label={text.firstPassword.password}
		autocomplete="new-password"
		bind:input={passwordField}
		bind:value={password}
		error={tried && tooShort ? text.firstPassword.tooShort(missing) : undefined}
		hint={password && tooShort
			? text.firstPassword.tooShort(missing)
			: text.firstPassword.rule(minPasswordLength)}
	/>
	<PasswordField
		id="repeat-password"
		label={text.firstPassword.repeat}
		autocomplete="new-password"
		bind:input={repeatField}
		bind:value={repeated}
		error={tried && !tooShort && different ? text.firstPassword.different : undefined}
	/>
	<button class="button-primary" disabled={busy}>{text.firstPassword.submit}</button>
	<p class="text-bad" role="alert">{failure ?? ''}</p>
</form>
