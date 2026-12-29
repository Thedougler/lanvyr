# The dashboard shows the first failing step

The dashboard answers one question first: what's wrong, where, since when, and what to try. The router checks five
steps in order. It starts at the cable to the modem and the address from the provider. The provider's gateway and DNS come
next, and a server outside the provider's network is last. The first step that fails is the answer. The steps after it
show as unknown, because nothing can test them.

The router pings the outside server, Cloudflare's `1.1.1.1`, by address and without DNS. That separates a DNS failure
from a lost connection.

The dashboard shows one row for each part of the network, in network order, beside a 24-hour timeline. A row opens when
its part fails, with the steps to try next to it. A device's page shows the same path for that device alone.

## Considered options

- **Only servers the router already uses:** contacts nobody new, but can't show that the internet beyond the provider
  works.
- **Quad9's `9.9.9.9`:** the same kind of check, run by a nonprofit.
- **Letting the user choose the server:** adds a setting, and the password is the only one in the first
  version.
- **Failing rows moved to the top:** puts the problem first, but hides its place in the network.

## Consequences

- Each router contacts Cloudflare regularly, which shows Cloudflare its public address. The user documentation has to say
  so.
- The sign-in page shows, without a session, whether the internet works and since when. It doesn't show names, addresses,
  or devices. The status needs its own entry in the access control list for unauthenticated requests.
- Time without a check shows as unknown, and never as working.
