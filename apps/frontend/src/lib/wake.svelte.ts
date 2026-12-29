// What a person did with Wake-on-LAN in this tab. The list and the page of a device share it.
import { ApiError, wake, type Wake } from '@lanvyr/api-client';
import { queryClient } from './queries.ts';
import { session } from './session.svelte.ts';
import { text } from './text.ts';

class Waker {
	/** From the press until the page knows that the router waits for the device. */
	busy = $state(false);
	/** Why the router didn't send the magic packet. */
	failure = $state<string>();
	private left?: boolean;

	constructor(private readonly mac: string) {}

	/** `wake` is what the router knows about the last one. */
	stateOf(wake: Wake | undefined): 'waiting' | 'late' | undefined {
		if (this.busy) return 'waiting';
		if (wake?.took === null) return isLate(wake) ? 'late' : 'waiting';
	}

	/** A failure is over when the device comes back or leaves. */
	follow(left: boolean) {
		if (this.left !== undefined && this.left !== left) this.failure = undefined;
		this.left = left;
	}

	async press() {
		this.busy = true;
		this.failure = undefined;
		try {
			await wake(session.id ?? '', this.mac);
			await queryClient.invalidateQueries({ queryKey: ['clients'] });
		} catch (cause) {
			this.failure =
				cause instanceof ApiError && cause.reason === 'unreachable'
					? text.unreachable.title
					: text.wake.notSent;
		} finally {
			this.busy = false;
		}
	}
}

/** After this many seconds without an answer, somebody should look at the device. */
const LATE = 120;

export const isLate = (wake: Wake | undefined) => wake?.took === null && wake.age >= LATE;

const wakers: Record<string, Waker> = {};

export const wakerOf = (mac: string) => (wakers[mac] ??= new Waker(mac));

/** The devices whose pages showed the feature turning on or off. Only those say why it failed. */
export const turned = $state<Record<string, boolean>>({});

export function startTurning(mac: string) {
	for (const other in turned) delete turned[other];
	turned[mac] = true;
	for (const waker of Object.values(wakers)) waker.failure = undefined;
}
