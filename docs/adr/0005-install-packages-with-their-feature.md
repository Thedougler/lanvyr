# Turning on a feature installs its packages

Lanvyr installs only its own packages at first. The curated packages behind a feature arrive when someone turns it on. This
keeps idle services off the router, and prevents an accidental conflict, such as between DNS filters.

## Considered options

- **Everything up front:** features work offline at once, but the router stores and updates packages nobody uses.

## Consequences

- Turning on a feature for the first time needs internet access. The web interface says so when it's offline.
- Before installing, Lanvyr checks for free flash, conflicts, and capabilities.
- An installation that fails halfway leaves the router as it was.
