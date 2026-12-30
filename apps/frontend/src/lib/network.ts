// What the router's answers mean to a person: signal strengths, incidents, and the timeline.
import type {
	Client,
	Clients,
	Health,
	Part,
	PartName,
	PartState,
	Problem
} from '@lanvyr/api-client';

export const DAY = 24 * 60 * 60;

export type Signal = 'good' | 'weak' | 'veryWeak' | 'unknown';

// In dBm, to be tuned on real networks. Below -70 a connection slows down, and below -80 it drops out.
export function signalOf({ connection }: Client): Signal {
	if (connection.type === 'wired') return 'good';
	if (connection.signal === null) return 'unknown';
	return connection.signal >= -70 ? 'good' : connection.signal >= -80 ? 'weak' : 'veryWeak';
}

export const isWeak = (client: Client) => ['weak', 'veryWeak'].includes(signalOf(client));

const strength = (client: Client) =>
	isWeak(client) && client.connection.type === 'wifi' ? (client.connection.signal ?? 0) : 0;

/** A client, or a wired device that isn't connected any more. */
export type Device = Client & { left?: boolean };

export const devicesOf = ({ clients, left }: Clients): Device[] => [
	...clients,
	...left.map((device) => ({
		...device,
		left: true,
		connection: { type: 'wired' as const, speed: null, port: null }
	}))
];

/** Weakest first, then by name. Those that aren't connected come last. */
export const sortClients = <T extends Device>(clients: T[]) =>
	clients.toSorted(
		(a, b) =>
			Number(a.left ?? false) - Number(b.left ?? false) ||
			strength(a) - strength(b) ||
			Number(a.name === null) - Number(b.name === null) ||
			(a.name ?? a.mac).localeCompare(b.name ?? b.mac, undefined, { numeric: true })
	);

export interface Segment {
	state: PartState;
	problem: Problem | null;
	/** Ages in seconds, at most a day. `to` is 0 when it goes on. */
	from: number;
	to: number;
}

export function segments({ history }: Part): Segment[] {
	return history
		.map(({ state, problem, age }, index) => ({
			state,
			problem,
			from: Math.min(age, DAY),
			to: history[index + 1]?.age ?? 0
		}))
		.filter(({ from, to }) => to < DAY && (from > to || to === 0));
}

/** The state this many seconds ago. Time before the first check is unchecked. */
export const stateAt = (part: Part, age: number): PartState =>
	segments(part).findLast(({ from, to }) => age <= from && age >= to)?.state ?? 'unchecked';

/** Midnight, 06:00, 12:00 and 18:00 on this browser's clock, with their place in the day before `end` in percent. */
export function hours(end: number): { position: number; at: Date }[] {
	const now = new Date(end);
	const latest = now.getHours() - (now.getHours() % 6);
	return [0, 6, 12, 18]
		.map((back) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), latest - back))
		.map((at) => ({ at, position: 100 - (end - at.getTime()) / (DAY * 10) }))
		.filter(({ position }) => position > 0);
}

export const currentState = (part: Part | undefined): PartState =>
	part?.history.at(-1)?.state ?? 'unchecked';

export const findPart = (health: Health | undefined, name: PartName) =>
	health?.parts.find(({ part }) => part === name);

/** The day of the whole network as one part: it works, except where one of its parts doesn't. */
export function wholeNetwork(health: Health): Segment[] {
	const troubles = health.parts
		.flatMap(segments)
		.filter(({ state }) => state === 'down' || state === 'unstable' || state === 'unchecked')
		.toSorted((a, b) => b.from - a.from);
	return [{ state: 'ok', problem: null, from: Math.min(health.started, DAY), to: 0 }, ...troubles];
}

export interface Incident {
	part: PartName;
	state: 'down' | 'unstable' | 'unchecked';
	problem: Problem | null;
	from: number;
	to: number;
	count: number;
	/** The middle of its last failure, as an age. The time between two failures isn't part of either. */
	middle: number;
}

// Two incidents of the same kind this close together are one, as Cisco Meraki's client timeline has it.
export const MERGE = 10 * 60;

/** What went wrong in the last 24 hours and is over, latest first. */
export function incidents(health: Health): Incident[] {
	const found: Incident[] = [];
	for (const part of health.parts) {
		for (const { state, problem, from, to } of segments(part)) {
			if (state !== 'down' && state !== 'unstable' && state !== 'unchecked') continue;
			// The monitor stops for all parts at once.
			if (to === 0 || (state === 'unchecked' && part.part !== 'router')) continue;
			const previous = found.findLast((incident) => incident.part === part.part);
			if (previous?.state === state && previous.problem === problem && previous.to - from < MERGE) {
				previous.to = to;
				previous.count += 1;
				previous.middle = (from + to) / 2;
			} else {
				found.push({
					part: part.part,
					state,
					problem,
					from,
					to,
					count: 1,
					middle: (from + to) / 2
				});
			}
		}
	}
	return found.toSorted((a, b) => a.from - b.from);
}
