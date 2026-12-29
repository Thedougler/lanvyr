// The rpcd session of this browser tab. It ends by itself 5 minutes after the last call.
const key = 'lanvyr-session';

class Session {
	id = $state(sessionStorage.getItem(key));
	/** The router ended the session, so the sign-in page says why it is there. */
	ended = $state(false);

	start(id: string) {
		sessionStorage.setItem(key, id);
		this.id = id;
		this.ended = false;
	}

	end(ended: boolean) {
		sessionStorage.removeItem(key);
		this.id = null;
		this.ended = ended;
	}
}

export const session = new Session();
