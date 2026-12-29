// The client of the product API: ubus calls through the router's uhttpd, checked against the schemas.
// Source: https://github.com/openwrt/uhttpd/blob/93b05e0b65d9/ubus.c
import * as z from 'zod/mini';
import * as schemas from './schemas.ts';

export * from './schemas.ts';

export type ChangeId = z.infer<typeof schemas.settingChange>['change'];

/** The shortest password Lanvyr sets (ADR 0008). The router checks it too. */
export const minPasswordLength = 15;

/** The shortest password of a Wi-Fi. */
export const minWifiPassword = 8;

/** Whether a Wi-Fi can have this password. The router checks it too. */
export const isWifiPassword = (password: string) => /^[ -~]{8,63}$/.test(password);

/** Whether a Wi-Fi can have this name: up to 32 bytes. The router checks it too. */
export const isWifiName = (name: string) =>
	name !== '' && new TextEncoder().encode(name).length <= 32;

/** An IPv4 address as a number, to compare it with another. Undefined when it isn't one. */
export function addressNumber(address: string): number | undefined {
	const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(address)?.slice(1).map(Number);
	return parts?.every((part) => part < 256)
		? parts.reduce((number, part) => number * 256 + part, 0)
		: undefined;
}

/**
 * - `unreachable`: the router doesn't answer.
 * - `denied`: the session has ended, or the password is wrong.
 * - `missing`: the part of Lanvyr that answers isn't running.
 * - `nothing`: the router has nothing to answer with.
 * - `failed`: anything else.
 */
export class ApiError extends Error {
	constructor(
		readonly reason: 'unreachable' | 'denied' | 'missing' | 'nothing' | 'failed',
		message: string
	) {
		super(message);
	}
}

const envelope = z.object({
	result: z.optional(z.array(z.unknown())),
	error: z.optional(z.object({ code: z.number(), message: z.string() }))
});

const noSession = '0'.repeat(32);
// uhttpd's codes for an unknown object and a denied call, and ubus's status for the same.
const reasons = new Map([
	[-32000, 'missing'],
	[-32002, 'denied'],
	[4, 'missing'],
	[5, 'nothing'],
	[6, 'denied']
] as const);

async function call<T extends z.ZodMiniType>(
	schema: T,
	session: string | null,
	object: string,
	method: string,
	args: Record<string, unknown> = {},
	/** In milliseconds. */
	limit = 10_000
): Promise<z.infer<T>> {
	const name = `${object} ${method}`;
	let response: Response;
	try {
		response = await fetch('/ubus', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				jsonrpc: '2.0',
				id: 1,
				method: 'call',
				params: [session ?? noSession, object, method, args]
			}),
			// A router that lost its connection to the browser leaves a request open. uhttpd gives up on a call after
			// 60 seconds, and Lanvyr's methods answer from memory.
			signal: AbortSignal.timeout(limit)
		});
	} catch (error) {
		throw new ApiError('unreachable', `${name}: ${String(error)}`);
	}
	if (!response.ok) throw new ApiError('unreachable', `${name}: HTTP ${response.status}`);

	const { result, error } = envelope.parse(await response.json());
	const status = error?.code ?? result?.[0];
	if (status !== 0) {
		const reason = reasons.get(status as 4) ?? 'failed';
		throw new ApiError(reason, `${name}: ${error?.message ?? `ubus status ${String(status)}`}`);
	}
	return schema.parse(result?.[1]);
}

export const getSummary = () => call(schemas.summary, null, 'lanvyr.network', 'summary');

export const getHealth = (session: string) =>
	call(schemas.health, session, 'lanvyr.network', 'health');

export const getClients = (session: string) =>
	call(schemas.clients, session, 'lanvyr.network', 'clients');

export const getNetworks = (session: string, limit?: number) =>
	call(schemas.networks, session, 'lanvyr', 'networks', {}, limit);

export const getFeatures = (session: string) =>
	call(schemas.features, session, 'lanvyr.features', 'list');

/** Starts turning a feature on or off. `getFeatures` tells how it goes. */
export const turnFeature = (session: string, feature: schemas.FeatureName, on: boolean) =>
	call(schemas.feature, session, 'lanvyr.features', on ? 'turn_on' : 'turn_off', { feature });

/** Sends a magic packet to a wired device. `getClients` tells when it's back. */
export const wake = (session: string, mac: string) =>
	call(z.unknown(), session, 'lanvyr.network', 'wake', { mac });

export interface WifiChange {
	sections: string[];
	ssid: string;
	/** Without one, the Wi-Fi keeps its password. */
	password?: string | undefined;
}

/** Changes a Wi-Fi. The router undoes it when its time is up, unless `confirmChange` comes first. */
export const setWifi = (session: string, change: WifiChange) =>
	call(schemas.settingChange, session, 'lanvyr', 'set_wifi', { ...change });

export interface DhcpChange {
	/** The network, by its name. */
	network: string;
	/** The first and the last address that devices get. Without them, the network keeps its range. */
	from?: string | undefined;
	to?: string | undefined;
	/** In seconds, and 0 for good. Without one, the network keeps its lease time. */
	lease?: number | undefined;
}

/** Changes what a network gives out by DHCP. The router undoes it like a change of a Wi-Fi. */
export const setDhcp = (session: string, change: DhcpChange) =>
	call(schemas.settingChange, session, 'lanvyr', 'set_dhcp', { ...change });

export type PortState = 'off' | 'untagged' | 'tagged';

export interface PortChange {
	/** The network, by its name. */
	network: string;
	/** The ports that change. One that becomes untagged leaves the network where it was untagged before. */
	ports: Record<string, PortState>;
}

/** Changes which cable ports a network has. The router undoes it like a change of a Wi-Fi. */
export const setPorts = (session: string, change: PortChange) =>
	call(schemas.settingChange, session, 'lanvyr', 'set_ports', { ...change });

/** Whether the router is still configured with a change, by what the method that made it returned. */
export const hasChange = async (session: string, change: ChangeId): Promise<boolean> =>
	(await call(z.object({ configured: z.boolean() }), session, 'lanvyr', 'has_change', { change }))
		.configured;

/** Keeps the change that this session made. False when the router no longer waits for that. */
export async function confirmChange(session: string): Promise<boolean> {
	try {
		await call(z.unknown(), session, 'uci', 'confirm');
		return true;
	} catch (error) {
		if (error instanceof ApiError && error.reason === 'nothing') return false;
		throw error;
	}
}

const login = z.object({ ubus_rpc_session: z.string() });

/** Signs in with the router's own account, and returns the session. */
export async function signIn(password: string): Promise<string> {
	const args = { username: 'root', password };
	return (await call(login, null, 'session', 'login', args)).ubus_rpc_session;
}

export async function signOut(session: string): Promise<void> {
	await call(z.unknown(), session, 'session', 'destroy');
}

export async function setPassword(session: string, password: string): Promise<void> {
	await call(z.unknown(), session, 'lanvyr', 'set_password', { password });
}
