<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { text } from '#lib/text.ts';

	let problem = $derived(page.status === 404 ? text.notFound : text.failed);
</script>

<svelte:head><title>{problem.title} · {text.product}</title></svelte:head>

<main class="mx-auto w-full max-w-332 px-6 pt-5 pb-14 lg:px-12 lg:pt-10">
	<h1 class="title">{problem.title}</h1>
	<p class="mt-2 text-lg text-ink-muted">{problem.detail}</p>
	<p class="mt-6"><a class="link" href={resolve('/')}>{text.nav.dashboard}</a></p>
</main>
