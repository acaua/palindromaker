---
status: superseded
---

# The pt-BR word list stays GPL until the app license is chosen

> **Superseded by [ADR-0011](0011-mit-code-and-cc-by-data.md).** The shipped
> `pt-br.txt` is the IME-USP `br-utf8.txt` file, and the IME-USP page states
> CC BY 4.0, not GPL-2.0. The app is now MIT with CC BY 4.0 data. This ADR is
> kept for its dictionary-quality analysis and as a record of the earlier
> premise.

`public/dictionary/pt-br.txt` comes from IME USP's `br-utf8.txt` (the br.ispell
dictionary) and is distributed under the GPL. The other five lists are MIT,
but this one is not, and the repository itself still has no license file.

The alternatives were checked against the actual data, not just their labels:

- **`an-array-of-portuguese-words` (MIT, ~189k)** — rejects on quality: it is
  internet-scraped and contains fragments such as `ual`, `enho`, `speto`,
  `grporá` and `coisastrendr`, with only ~75k words overlapping the current
  list.
- **pythonprobr/palavras (MPL-2.0, ~320k)** — a drop-in of the VERO stems, but
  it is unexpanded: `abacates`, `casas`, `correndo` and `cantando` are absent
  because they live in affix rules, so it is a real regression for a word
  finder.
- **VERO hunspell, expanded (LGPL-3.0 / MPL-1.1)** — the highest-quality option
  and file-level copyleft (the app code could stay MIT), but it needs a
  one-off `unmunch` build and a size/heap check before shipping.
- **FrequencyWords / OpenSubtitles (CC BY-SA 4.0)** — frequency-ranked and it
  has conjugations, but even the 50k list contains names and foreign words
  (`geoffrey`, `only`, `flying`, `kitana`), so it needs a Portuguese validity
  filter that would reintroduce this list.
- **words-pt / CSpell pt-br (GPL-3.0)** — no licensing gain over br.ispell.

The interim decision is to keep the current list, document it, and revisit the
swap together with the project license: choosing MIT or Apache-2.0 for the app
requires replacing the data, and the only quality-preserving path is the
expanded VERO list under MPL. Until then the app must not be published under a
permissive license, and the repository should not gain a `LICENSE` file that
implies one.

Regenerate the list from the upstream source, keep its GPL notice with the
data, and record any swap as a new ADR rather than silently re-licensing the
file.
