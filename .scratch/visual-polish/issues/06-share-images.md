# 06 Share images

Status: resolved
Blocked by: 01

- `share-card.ts`: looks become `fold`, `poster` and `arcs`. Text sizes grow so a
  short palindrome fills the card. Remove the old colors `01` set aside.
- Find the word holding the center from letter positions, so punctuation, accents and
  line breaks do not move the fold.
- The two halves can take different numbers of lines: fit each side to its own half
  of the card, with the fold always at the middle.
- With a QR code, the code sits on a white square and the text keeps clear of it.
- Wait for the font before measuring or painting the canvas.

- Arcs needs one line at 48px or more, so a text can have it in landscape and not in
  portrait. A single letter has no pair, and no Arcs.
- Two center letters on the fold are both violet, as in `fold-final.png`: each is over
  both colors.
- Added at the owner's request: a choice of five pairs of colors for the image,
  violet and green by default. Ready-made, so that each stays readable in every look.

Done when unit tests cover the fold for a pair, a lone center, a center between
words, a very long center word, a one-word palindrome and uneven halves; and Arcs
disappears for text that wraps.
