// What is wrong with the network now, in a few words.
import type { Health, PartName, PartState } from '@lanvyr/api-client';
import { currentState, findPart } from './network.ts';
import { text } from './text.ts';

/** In the order of the network. */
export const partNames: PartName[] = ['internet', 'provider', 'cable', 'router', 'wifi', 'wired'];

export const statesOf = (health: Health | undefined) =>
	Object.fromEntries(
		partNames.map((name) => [name, currentState(findPart(health, name))])
	) as Record<PartName, PartState>;

/** What is wrong, and the row that says what to try. */
export function troubleOf(
	health: Health | undefined
): { topic: keyof typeof text.help; row: PartName } | undefined {
	if (!health) return;
	const states = statesOf(health);
	if (health.problem) {
		const row = partNames.find((name) => states[name] === 'down') ?? 'internet';
		return { topic: health.problem, row };
	}
	if (states.internet === 'unstable') return { topic: 'unstable', row: 'internet' };
	if (states.wired === 'down') return { topic: 'wired', row: 'wired' };
	if (states.wifi === 'down') return { topic: 'wifi', row: 'wifi' };
}

export function verdictOf(health: Health | undefined): string {
	const { verdict } = text;
	if (health?.checked == null) return verdict.checking;
	if (health.problem) return verdict.problems[health.problem];
	if (statesOf(health).internet === 'unchecked') return verdict.unchecked;
	const trouble = troubleOf(health);
	return trouble ? verdict[trouble.topic as 'unstable' | 'wired' | 'wifi'] : verdict.ok;
}
