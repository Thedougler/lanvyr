// What the pages read from the router, and how often.
// Context7: /tanstack/query, "svelte createQuery runes refetchInterval"
import {
	ApiError,
	getClients,
	getFeatures,
	getHealth,
	getNetworks,
	getSummary
} from '@lanvyr/api-client';
import { createQuery, QueryCache, QueryClient } from '@tanstack/svelte-query';
import { session } from './session.svelte.ts';

// The router checks its network every 10 seconds, so a page is never more than half a round behind.
const refetchInterval = 5_000;

export const queryClient = new QueryClient({
	queryCache: new QueryCache({
		onError: (error) => {
			if (error instanceof ApiError && error.reason === 'denied' && session.id) signedOut(true);
		}
	}),
	defaultOptions: {
		queries: {
			refetchInterval,
			// Another page shows the last answer, and leaves the router alone until the next round.
			staleTime: refetchInterval,
			// The search opens with the last answers, however long ago somebody was on their page. There are only a few.
			// Context7: /tanstack/query, "gcTime Infinity"
			gcTime: Infinity,
			// The next round asks again. The router is on the local network, so `navigator.onLine` says nothing about it.
			retry: false,
			networkMode: 'always'
		}
	}
});

/** Reads the network before the dashboard shows, so that it opens with answers. */
export async function signedIn(id: string) {
	// The dashboard itself says when one of them fails.
	await Promise.allSettled([
		queryClient.query({ queryKey: ['health'], queryFn: () => getHealth(id) }),
		queryClient.query({ queryKey: ['clients'], queryFn: () => getClients(id) })
	]);
	session.start(id);
}

/** Reads what the search needs and the first page might not. A page or the search says so when one of them fails. */
export function readAhead() {
	const id = session.id ?? '';
	void Promise.allSettled([
		queryClient.query({ queryKey: ['health'], queryFn: () => getHealth(id) }),
		queryClient.query({ queryKey: ['clients'], queryFn: () => getClients(id) }),
		queryClient.query({ queryKey: ['networks'], queryFn: () => getNetworks(id) }),
		queryClient.query({ queryKey: ['features'], queryFn: () => getFeatures(id) })
	]);
}

export function signedOut(ended: boolean) {
	session.end(ended);
	queryClient.clear();
}

export const useSummary = () =>
	createQuery(
		() => ({ queryKey: ['summary'], queryFn: getSummary }),
		() => queryClient
	);

export const useHealth = () =>
	createQuery(
		() => ({
			queryKey: ['health'],
			queryFn: () => getHealth(session.id ?? ''),
			enabled: session.id !== null
		}),
		() => queryClient
	);

export const useClients = () =>
	createQuery(
		() => ({
			queryKey: ['clients'],
			queryFn: () => getClients(session.id ?? ''),
			enabled: session.id !== null,
			// While the router looks for a device that somebody woke: WAKE_LIMIT in monitor.uc, 10 minutes.
			// Context7: /tanstack/query, "polling"
			refetchInterval: (query) =>
				query.state.data?.wakes.some(({ took, age }) => took === null && age <= 600)
					? 1_000
					: refetchInterval
		}),
		() => queryClient
	);

export const useFeatures = () =>
	createQuery(
		() => ({
			queryKey: ['features'],
			queryFn: () => getFeatures(session.id ?? ''),
			enabled: session.id !== null,
			refetchInterval: (query) =>
				query.state.data?.features.some(({ step }) => step !== null) ? 1_000 : refetchInterval
		}),
		() => queryClient
	);

export const useNetworks = () =>
	createQuery(
		() => ({
			queryKey: ['networks'],
			queryFn: () => getNetworks(session.id ?? ''),
			enabled: session.id !== null
		}),
		() => queryClient
	);

/** Whether the router answered a page's question, and when it last did, in milliseconds. */
export type Source = Pick<ReturnType<typeof useNetworks>, 'error' | 'dataUpdatedAt'>;
