---
status: accepted
---

# MIT code and CC BY 4.0 pt-BR data

ADR-0007 assumed the pt-BR word list was GPL-2.0 and therefore constrained the
application license. That premise is wrong for the file this app ships.

`public/dictionary/pt-br.txt` is byte-for-byte
https://www.ime.usp.br/~pf/dicios/br-utf8.txt (2,927,338 bytes, 261,788 lines,
SHA-256 `36ae3cead899c9746d116d2332422bc5ba23476132449d9f06911ef396bf3558`).
The IME-USP page (updated 2025-05-17) states that the material is licensed
under **Creative Commons Attribution 4.0 International (CC BY 4.0)** and links
to https://creativecommons.org/licenses/by/4.0/.

The FSF's license list describes CC BY 4.0 as a non-copyleft free license
compatible with all versions of the GNU GPL. It can also be combined with an
MIT-licensed application, provided the attribution and license notice are
kept. The five other word lists are MIT; the bundled dependencies are MIT,
Apache-2.0 or Unlicense. None is GPL or AGPL.

## Decision

- The application code is **MIT** (`LICENSE`).
- The five English/Spanish/French/German/Italian lists remain **MIT**.
- `pt-br.txt` remains **CC BY 4.0**; it is not relicensed by the app's MIT
  license.
- Attribution and license notices live in
  [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md),
  [`public/dictionary/NOTICE`](../public/dictionary/NOTICE) and the About page.
- The code license does not override the data licenses; the notices state
  which license applies to what.

## License basis and fallback

The IME-USP page also says the list was prepared from the GPL-2.0 `br.ispell`
dictionary. The project relies on the IME-USP page as the authoritative
license statement for the list: the page publishes CC BY 4.0, so no separate
permission or written confirmation is being sought. The underlying GPL-2.0
origin is recorded here for transparency.

If a rights holder later asserts that the list is GPL-2.0-only, the fallback
is to relicense the application as GPL-2.0 or replace the word list; the MIT
code license itself is unaffected, only the combined distribution is.

ADR-0007 is superseded: its “choosing MIT requires replacing the data”
conclusion followed from the incorrect GPL premise. Its dictionary-quality
analysis remains useful if the data ever has to be replaced.

## Consequences

- The repository has a real `LICENSE` and package metadata says `MIT`.
- The About page and the data directory carry the data attribution.
- A production license check should keep GPL/AGPL/SSPL code dependencies out
  of an MIT bundle; Apache-2.0, BSD and ISC dependencies are acceptable with
  notices.
- The public release relies on the IME-USP page's published CC BY 4.0
  statement. The ADR records the factual GPL-2.0 origin and the fallback if a
  rights holder ever objects.
