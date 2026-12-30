# 05 Reader

Status: resolved
Blocked by: 03

- Layout, buttons and opening arc as in the spec, reusing the arc from `03`. It stays
  static text (ADR-0005): selection, scrolling and swipe are unchanged.
- The post reader and the library reading (`?doc=`) use the same layout, and keep
  their links back to the post and the document.
- The opening arc is announced to nobody and counts as pair 1, so the first › goes to
  pair 2.
- Broken text has no pairs to step through today and keeps none: the hatching, the
  clash blocks and the status do the explaining.

- A library reading is already the reader's own, so its main button is "Edit this"
  and it has no "Make your own".

Done when a shared link opens with its arc on short, wrapped and very long texts,
and a lone-letter or broken text opens without one.
