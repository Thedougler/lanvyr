// Motion explains what changed, and never delays it. It runs in the browser alone, so it costs the router nothing.
import { cubicOut } from 'svelte/easing';
import { prefersReducedMotion } from 'svelte/motion';

/** For Svelte's own transitions: nothing moves for a person who asked for less motion. */
export const lasting = (duration: number) => ({
	duration: prefersReducedMotion.current ? 0 : duration,
	easing: cubicOut
});

/** For Svelte's `scale`: a sign that replaces another one in the same place. */
export const pop = () => ({ ...lasting(220), start: 0.6, opacity: 1 });
