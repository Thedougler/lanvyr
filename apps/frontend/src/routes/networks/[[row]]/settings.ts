// The ids of the settings on this page. The address of a setting has them too.
import type { Network } from '@lanvyr/api-client';

export const networkKey = ({ name }: Network) => `network:${name}`;
export const factKey = (fact: string, { name }: Network) => `${fact}:${name}`;
export const dhcpKey = (network: Network) => factKey('dhcp', network);
export const portsKey = (network: Network) => factKey('ports', network);
/**
 * Every answer of the router brings new objects, so a Wi-Fi goes by its interfaces. One of those can be in two networks.
 * Undefined when it has none, because then it can't change.
 */
export const wifiKey = (network: Network, { sections }: Network['wifi'][number]) =>
	sections.length ? factKey(`ssid ${sections.join(' ')}`, network) : undefined;
