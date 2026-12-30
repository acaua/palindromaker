# 06 Share images

Status: ready-for-agent
Blocked by: 01

- `share-card.ts`: looks become `fold`, `poster` and `arcs`. Text sizes grow so a
  short palindrome fills the card. Remove the old colors `01` set aside.
- Find the word holding the center from letter positions, so punctuation, accents and
  line breaks do not move the fold.
- The two halves can take different numbers of lines: fit each side to its own half
  of the card, with the fold always at the middle.
- With a QR code, the code sits on a white square and the text keeps clear of it.
- Wait for the font before measuring or painting the canvas.

Done when unit tests cover the fold for a pair, a lone center, a center between
words, a very long center word, a one-word palindrome and uneven halves; and Arcs
disappears for text that wraps.
