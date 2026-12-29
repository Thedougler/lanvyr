<script lang="ts">
	import { useSummary } from '#lib/queries.ts';
	import { text } from '#lib/text.ts';
	import FirstPassword from './FirstPassword.svelte';
	import Logo from './Logo.svelte';
	import PublicStatus from './PublicStatus.svelte';
	import SignIn from './SignIn.svelte';

	const summary = useSummary();
	let first = $derived(summary.data?.password_set === false);
</script>

<main
	class="mx-auto flex min-h-dvh max-w-102 flex-col gap-5 px-6 pt-6 pb-10 sm:justify-center sm:pt-10"
>
	<p
		class="flex items-center gap-2.5 text-xl font-bold tracking-tight sm:absolute sm:top-6 sm:left-6.5"
	>
		<Logo />{text.product}
	</p>
	{#if first}
		<FirstPassword {summary} />
	{:else}
		<PublicStatus {summary} />
		{#if summary.isFetched}<SignIn />{/if}
	{/if}
</main>
