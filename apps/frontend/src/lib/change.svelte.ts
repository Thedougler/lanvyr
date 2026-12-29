// The change of a setting that waits for this browser to confirm it. A phone loses its connection meanwhile, and can close the
// page or open a new tab, so every tab of the browser knows about it.
import type { ChangeId } from '@lanvyr/api-client';

const key = 'lanvyr-waiting';

export type Change = {
	id: ChangeId;
	/** When the router undoes it, on this browser's clock. */
	until: number;
} & (
	| { kind: 'wifi'; sections: string[]; from: string; to: string }
	| { kind: 'dhcp' | 'ports'; network: string }
);

class Waiting {
	change = $state<Change | null>(JSON.parse(localStorage.getItem(key) ?? 'null') as Change | null);

	start(change: Change) {
		localStorage.setItem(key, JSON.stringify(change));
		this.change = change;
	}

	end() {
		localStorage.removeItem(key);
		this.change = null;
	}
}

export const waiting = new Waiting();
