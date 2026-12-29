import { createSubscriber } from 'svelte/reactivity';

const subscribe = createSubscriber((update) => {
	const interval = setInterval(update, 1000);
	return () => clearInterval(interval);
});

/** The time, updated every second for whoever shows it. */
export const clock = {
	get now(): number {
		subscribe();
		return Date.now();
	}
};
