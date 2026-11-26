# Vampire: The Masquerade 5e: design notes

VtM-specific decisions and research live here (user, 2026-11-16: VtM has its own design file, for easier
maintenance). The main app's notes are in [DESIGN_NOTES.md](DESIGN_NOTES.md); its section "Long-term: other
game systems" lists the habits that keep the current code ready for a second system.

**Status: not started; don't build it now.**

## Goal

- **If this project succeeds, the user wants to support more complex systems, such as VtM V5** (user note,
  2026-11-13). The user owns many VtM V5 sourcebooks. **Not started; don't build it now.**
- VtM V5 is fundamentally different: d10 dice pools (Attribute + Skill), successes at 6+, criticals on pairs
  of 10s, Hunger dice (messy criticals, bestial failures), Willpower rerolls, superficial/aggravated damage
  tracks, Disciplines and Blood Potency. Little of the BFRPG/SH rules code will carry over.

## Licence: World of Darkness Unbound

VtM is copyrighted (Paradox / World of Darkness). **VtM work will abide by the World of Darkness Unbound
licence** (user, 2026-11-16):
https://www.paradoxinteractive.com/games/world-of-darkness/business/world-of-darkness-unbound. That page is
an overview; the binding terms are its **Licensing Agreement** (PDF on Dropbox, linked from the page; read
2026-11-16, 10 pages). Its rules, as they bear on this project (a summary, not legal advice; Paradox may
change the terms with 30 days' notice, so re-check before release):
- **Sign-up first:** the licence starts when the user submits Paradox's form (linked in the agreement, §1.1).
  Nothing VtM ships before that.
- **What it covers ("Licensed Property"):** VtM 5th Edition **and Hunter: The Reckoning 5th Edition**
  (characters, clans/races, world, stories, events, interface, logos, trademarks). **Not** elements from other
  licensees' games (e.g. *Bloodhunt*, *Coteries of New York*).
- **Where:** the licence is for a "Game" (a computer game) **available only on itch.io**, worldwide.
  Consequence for us: a build with VtM content may be published **only on itch.io**; the VtM data must not
  be published elsewhere (e.g. not in a public repository or another web host). Keep VtM content separable
  from the rest of the app so other builds carry none of it.
- **Price:** free, or at least **US$5.99**. If sold: **33 % of net revenue** to Paradox (net = sales minus
  VAT and itch.io's cut), quarterly royalty reports once US$500 is owed, books kept for 3 years.
- **Ownership:** Paradox owns the Licensed Property **and every derivative work of it** made by us. New
  material (art, music, new characters…) that Paradox judges clearly distinct stays the user's, but Paradox
  gets a perpetual, free licence to use it.
- **Conduct:** no use that is socially or educationally damaging or harms the brand; follow Paradox's
  Marketing and Brand Guidelines; don't register confusing trademarks or challenge Paradox's rights.
- **Termination:** Paradox may end it at any time with 30 days' notice; then the game is withdrawn and all
  VtM material stops being used.
- **Required notices (Exhibit 2)** in the game: "© [year] [your name]", "© [year] Paradox Interactive",
  "Paradox and World of Darkness are trademarks of the Paradox Interactive.", "Developed and published by
  [you] under license from Paradox Interactive." Marketing: "©[year] [you], © [year] Paradox Interactive. All
  Rights Reserved." (The PDF writes 2021 as the year.)
- The agreement has **no clause about AI**.
- **Licensee:** the warranty says the licensee is "a duly organized entity". **The user signs up as their
  Finnish sole proprietorship (toiminimi)**, which they consider sufficient (user, 2026-11-16). Use its name
  in the required notices ("© [year] [your name]", "Developed and published by [you] …").
- **Open question for the user before VtM work:** BFRPG material is CC BY-SA and SH / Mythic / UNE are the
  user's private copyrighted books, so how a VtM itch.io build combines with them needs a decision (likely: a
  VtM-only build). Book text stays out as before: mechanics only, ask the user for book details.
