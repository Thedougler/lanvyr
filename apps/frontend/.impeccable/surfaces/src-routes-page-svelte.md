---
version: 1
slug: 'src-routes-page-svelte'
primary_target: 'src/routes/+page.svelte'
related_targets: ['src/routes/devices/[[mac]]/+page.svelte', 'src/lib/components/SignIn.svelte']
---

# Sign-in, dashboard, and devices

- **Scope:** sign-in, first password, dashboard, device list, and one device. Desktop and phone, light and dark.
- **Mode:** operate. **Build path:** code-led.
- **Audience and job:** someone who switched from UniFi or a store-bought router finds out what's wrong, where, since when, and what to try.
- **Proof:** the router's own checks. Unknown is shown as unknown.
- **Decisions:** docs/adr/0008, 0009, and 0010.

## Direction contract

- **THESIS:** A status board that answers first. A few words say what's wrong, and one row for each part of the network shows where. It refuses the wall of statistics that router dashboards open with.
- **OWN-WORLD:** Graphite surfaces, one teal accent for actions, Inter, and JetBrains Mono for addresses. Red, amber, and green appear only in the history bar, the signs of a failure, and the failing row. What works has its own icon and no color.
- **STORY:** The visitor reads the verdict, sees the failing row open among working ones, tries the steps, and reads the details to the provider.
- **FIRST VIEWPORT:** Verdict at the top left. Below it, one 24-hour bar for the whole network. Then six rows in network order: the part's icon, its name, and its state now. The failing row holds the steps and Copy details. Pointing at the bar, or choosing an incident, shows the rows at that moment.
- **FORM:** The status board, chosen by Nick from three layouts. On December 25, 2026, he found a bar for each part too busy, so one bar stands for all. He also turned down a line that connects the rows, and asked for no taglines, helper text, or secondary labels. seed:ebfaaa53880457d2
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
