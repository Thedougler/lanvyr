// What the product API answers (openwrt/lanvyr-core/files/). All ages are in seconds.
// Context7: /colinhacks/zod, "zod/mini object nullable enum"
import * as z from 'zod/mini';

const age = z.number();
/** ucode leaves a field without a value out of an answer, or sends null. */
const optional = <T extends z.ZodMiniType>(schema: T) =>
	z.pipe(
		z.optional(z.nullable(schema)),
		z.transform((value) => value ?? null)
	);

/** `blocked`: an earlier step failed, so this one can't be checked. `unchecked`: Lanvyr wasn't checking. */
export const partState = z.enum(['ok', 'unstable', 'down', 'off', 'blocked', 'unchecked']);

/** The first step to the internet that fails (ADR 0009). */
export const problem = z.enum(['uplink', 'cable', 'address', 'gateway', 'outside', 'dns']);

export const partName = z.enum(['internet', 'provider', 'cable', 'router', 'wifi', 'wired']);

export const summary = z.object({
	/** Null until the first round of checks ends. */
	checked: optional(age),
	internet: optional(partState),
	since: optional(age),
	password_set: z.boolean()
});

export const health = z.object({
	checked: optional(age),
	/** When the monitor started. Nothing is known from before. */
	started: age,
	uptime: age,
	problem: optional(problem),
	since: optional(age),
	gateway: optional(z.string()),
	address: optional(z.string()),
	/** Of the cable to the modem, in Mbit/s. */
	speed: optional(z.number()),
	/** In milliseconds. */
	latency: z.object({ provider: optional(z.number()), internet: optional(z.number()) }),
	parts: z.array(
		z.object({
			part: partName,
			/** Oldest first. Each state lasts until the next one starts. */
			history: z.array(z.object({ state: partState, problem: optional(problem), age }))
		})
	)
});

export const clients = z.object({
	checked: optional(age),
	started: age,
	clients: z.array(
		z.object({
			mac: z.string(),
			name: optional(z.string()),
			address: optional(z.string()),
			/** The name of its network. */
			network: optional(z.string()),
			/** Null when it was there before the monitor started. */
			since: optional(age),
			connection: z.discriminatedUnion('type', [
				z.object({
					type: z.literal('wifi'),
					/** In GHz. */
					band: z.enum(['2.4', '5', '6']),
					/** In dBm. */
					signal: optional(z.number())
				}),
				z.object({
					type: z.literal('wired'),
					/** In Mbit/s. */
					speed: optional(z.number()),
					/** The cable port it's on, also behind a switch. */
					port: optional(z.string())
				})
			])
		})
	),
	/** The wired devices that aren't connected any more. */
	left: z.array(
		z.object({
			mac: z.string(),
			name: optional(z.string()),
			address: optional(z.string()),
			network: optional(z.string()),
			/** Null when it left before the monitor started. */
			since: optional(age)
		})
	),
	/** The devices that somebody woke. One that came back stays for 10 minutes, and another one until it's there. */
	wakes: z.array(
		z.object({
			mac: z.string(),
			age,
			/** Whether it was still connected when somebody woke it, or looked like that. */
			connected: z.boolean(),
			/** How long the device took to answer. Null while it hasn't. */
			took: optional(age)
		})
	)
});

export const featureName = z.enum(['wake_on_lan']);

export const feature = z.object({
	feature: featureName,
	on: z.boolean(),
	/** Whether the router has its packages. Without them, turning it on needs the internet. */
	installed: z.boolean(),
	/** What the router is doing. Null when it's done. */
	step: optional(z.enum(['checking', 'downloading', 'installing', 'removing'])),
	/** Why the last try to turn it on or off failed. */
	failure: optional(
		z.object({
			/**
			 * - `waiting`: a change of a setting waits for its confirmation.
			 * - `busy`: something else installs packages.
			 * - `offline`: the router can't download.
			 * - `unavailable`: the router's package feeds don't have it.
			 * - `conflict`: `packages` are in the way.
			 * - `flash`: `needed` and `free` are in bytes.
			 */
			reason: z.enum(['waiting', 'busy', 'offline', 'unavailable', 'conflict', 'flash', 'failed']),
			packages: optional(z.array(z.string())),
			needed: optional(z.number()),
			free: optional(z.number()),
			/** What OpenWrt's package manager said. */
			detail: optional(z.string())
		})
	)
});

export const features = z.object({ features: z.array(feature) });

const subnet = z.object({ address: z.string(), mask: z.number() });

export const networks = z.object({
	networks: z.array(
		z.object({
			/** As OpenWrt has it, such as `lan`. */
			name: z.string(),
			up: z.boolean(),
			/** The router's own. */
			address: optional(subnet),
			/** Null when DHCP is off. */
			dhcp: optional(
				z.object({
					/** The addresses that devices get. Null when only those with a fixed one get any. */
					range: optional(z.object({ from: z.string(), to: z.string() })),
					/** The first and the last address that the range can have. */
					limits: z.object({ from: z.string(), to: z.string() }),
					/** Null when devices keep their address for good. */
					lease: optional(age),
					/** Whether the DHCP server runs what the configuration says. */
					applied: z.boolean(),
					/** Whether the DHCP server runs at all, maybe with other settings. */
					running: z.boolean()
				})
			),
			ipv6: z.array(subnet),
			vlans: z.array(z.number()),
			ports: z.array(z.object({ name: z.string(), tagged: z.boolean() })),
			/** The ports it can have. Null for a network without a VLAN of its own, whose ports can't change. */
			membership: optional(
				z.object({
					ports: z.array(
						z.object({
							name: z.string(),
							/** False while the port is untagged in the VLAN of something else, such as the internet connection. */
							can_untag: z.boolean(),
							/** Whether a cable connects it to a device that is on. Null when the router can't tell. */
							connected: optional(z.boolean()),
							/** In Mbit/s. */
							speed: optional(z.number())
						})
					),
					/** Whether the bridge runs what the configuration says. */
					applied: z.boolean()
				})
			),
			wifi: z.array(
				z.object({
					ssid: optional(z.string()),
					/** Null when Lanvyr doesn't know the setting. */
					security: optional(
						z.enum(['open', 'owe', 'wpa', 'wpa-wpa2', 'wpa2', 'wpa2-wpa3', 'wpa3'])
					),
					isolated: z.boolean(),
					/** In GHz. */
					bands: z.array(z.enum(['2.4', '5', '6'])),
					/** What OpenWrt calls its interfaces, one for each band. */
					sections: z.array(z.string()),
					/** Whether it has one password for everybody. */
					password: z.boolean(),
					/** Whether the radios run what the configuration says. */
					applied: z.boolean()
				})
			),
			/** What the firewall lets its devices open a connection to. Null when the firewall doesn't mention the network. */
			reach: optional(
				z.array(
					z.object({
						/** `zone`: a firewall zone that is neither, such as a VPN's. */
						to: z.enum(['internet', 'network', 'zone']),
						name: optional(z.string()),
						/** `some`: rules let a part of it through. */
						traffic: z.enum(['all', 'some'])
					})
				)
			)
		})
	)
});

/** What a method that changes a setting answers. */
export const settingChange = z.object({
	/** Until the router undoes it, in seconds. */
	timeout: z.number(),
	/** Identifies the change for `has_change`, without its values, because one can be a password. */
	change: z.object({
		salt: z.string(),
		options: z.array(z.string()),
		digest: z.string()
	})
});

export type PartState = z.infer<typeof partState>;
export type PartName = z.infer<typeof partName>;
export type Problem = z.infer<typeof problem>;
export type Summary = z.infer<typeof summary>;
export type Health = z.infer<typeof health>;
export type Part = Health['parts'][number];
export type Network = z.infer<typeof networks>['networks'][number];
export type Client = z.infer<typeof clients>['clients'][number];
export type Clients = z.infer<typeof clients>;
export type LeftDevice = Clients['left'][number];
export type Wake = Clients['wakes'][number];
export type FeatureName = z.infer<typeof featureName>;
export type Feature = z.infer<typeof feature>;
export type FeatureFailure = NonNullable<Feature['failure']>;
