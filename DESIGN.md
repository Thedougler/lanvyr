---
name: Lanvyr
description: A status board for a home network that answers first
colors:
  canvas: "light-dark(oklch(97.5% 0.003 255), oklch(17% 0.006 255))"
  surface: "light-dark(oklch(100% 0 0), oklch(21% 0.007 255))"
  raised: "light-dark(oklch(93.5% 0.006 255), oklch(26% 0.01 255))"
  line: "light-dark(oklch(88% 0.006 255), oklch(30% 0.009 255))"
  edge: "light-dark(oklch(62% 0.012 255), oklch(54% 0.014 255))"
  ink: "light-dark(oklch(23% 0.012 255), oklch(95% 0.004 255))"
  ink-muted: "light-dark(oklch(45% 0.014 255), oklch(75% 0.012 255))"
  accent: "light-dark(oklch(47% 0.1 195), oklch(80% 0.1 195))"
  accent-strong: "light-dark(oklch(40% 0.09 195), oklch(86% 0.09 195))"
  on-accent: "light-dark(oklch(99% 0.005 195), oklch(20% 0.03 195))"
  ok: "light-dark(oklch(50% 0.11 160), oklch(77% 0.11 160))"
  warn: "light-dark(oklch(50% 0.11 70), oklch(82% 0.12 80))"
  bad: "light-dark(oklch(52% 0.19 27), oklch(74% 0.16 27))"
typography:
  page-title:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  page-title-phone:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "27px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  page-title-small:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 600
  detail-title:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  secondary:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
  address:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "14px"
    fontWeight: 400
rounded:
  control: "8px"
  panel: "12px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.control}"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.accent-strong}"
  button-quiet:
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "44px"
---

# Design system: Lanvyr

<!-- impeccable:design-map -->
Name: Lanvyr
Colors: canvas light-dark(oklch(97.5% 0.003 255), oklch(17% 0.006 255)), surface light-dark(oklch(100% 0 0), oklch(21% 0.007 255)), raised light-dark(oklch(93.5% 0.006 255), oklch(26% 0.01 255)) (+10 more in the frontmatter)
Fonts: Inter Variable (page-title, page-title-phone, page-title-small, detail-title, body, secondary); JetBrains Mono Variable (address)
Type sizes: page-title 40px, page-title-phone 27px, page-title-small 28px, detail-title 20px, body 16px, secondary 15px, address 14px
Radius: control 8px, panel 12px
North Star: "The status board"
Rules:

- The Layout Speaks Rule. No tagline, helper text, or secondary label.
- The Three Signs Rule. A failure always has a color, a sign, and a word.
- The Quiet Rule. What works has no color and no sign.
- The Honest Gap Rule. Time without a check is empty with a dashed border, and never green.
- The One Path Rule. The eye goes from the answer to the list, and from the list to the detail. From 1024 px, one row is always open.

Don't:

- Don't open with statistics, or with cards of equal weight.
- Don't show a number that the router didn't measure.
- Don't color something that isn't a state.
- Don't say a thing twice on one screen.

Do:

- Say what a person can see or do.
- Make every control at least 44 px high.
- Keep all text in `apps/frontend/src/lib/text.ts`.

Components (8): Primary button, Quiet button, History bar, Changing a setting, Help, Search, Keyboard, Focus
Shared patterns (7): A list that is edited inline, A form with a preview, Turning on a feature with a package, A test before applying, A read-only setting, A chart over time, An empty state
Map: docs/feature-map.md (where each feature goes)
Map: packages/ui/src/tokens.css
Map: apps/frontend/src/lib/motion.ts
Map: apps/frontend/src/lib/text.ts
Full: .impeccable/design-full.md (read a section when you need its detail)
