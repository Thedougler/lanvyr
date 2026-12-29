# The dashboard shows one history for the whole network

The dashboard shows the last 24 hours as one bar for the whole network, above the rows. This replaces the timeline beside
each row in [ADR 0009](0009-find-the-first-failing-connection-step.md). The rest of that decision stands.

Most of the six timelines only said that nothing happened, and Nick found the screen busy. One bar shows when something
was wrong, which is what people look for first. To see which part it was, they point at the bar or choose an incident. The
rows then show that moment.

## Considered options

- **A thin line for each part:** quieter than bars, but still six histories where one has something to say.
- **No history on the dashboard:** the calmest screen, but it hides an outage that is already over.

## Consequences

- When two parts fail together, the bar has one mark. The rows tell them apart.
- A screen reader reads the failures from the bar's description, and the list of incidents names the part of each.
