# Lanvyr sets the first router password

A stock OpenWrt router has no password, so anyone on the network can change it. At the first sign-in, Lanvyr asks for a
router password of at least 15 characters and sets it before it shows anything else. This is the only change the first
feature makes to the router. The password is the router's own, so LuCI and SSH use it too.

15 characters is the minimum in [NIST's password standard](https://pages.nist.gov/800-63-4/sp800-63b.html) for a password
that is the only protection. Following the same standard, Lanvyr doesn't require a mix of character types.

## Considered options

- **Setting the password in LuCI or over SSH:** keeps the first feature fully read-only, but sends a new user to another
  interface before they see Lanvyr.
- **A minimum of 10 characters:** easier to type on a phone, but below the standard.

## Consequences

- Until someone sets the password, anyone on the network can set it. Stock OpenWrt has the same gap.
- A router that already has a password keeps it, even when it's shorter than 15 characters.
- Someone who forgets the password has to reset the router, which erases its settings. The sign-in page says so.
