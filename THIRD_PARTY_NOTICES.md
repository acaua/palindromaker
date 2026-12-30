# Third-party notices

Palindromaker's application code is licensed under the MIT License; see
[LICENSE](LICENSE). The word lists and bundled dependencies keep their own
licenses, described below. This file does not relicense them.

## Dictionary data

### Portuguese (Brazil) — `public/dictionary/pt-br.txt`

- **Title:** _Lista de todas as palavras do português brasileiro_
- **Source:** https://www.ime.usp.br/~pf/dicios/br-utf8.txt
- **Author:** Paulo Feofiloff, IME-USP
- **License stated by the source:** Creative Commons Attribution 4.0
  International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/
- **Underlying dictionary:** the source page states the list was prepared from
  the `br.ispell` dictionary by Ricardo Ueda Karpischek. The `br.ispell`
  project is GPL-2.0. The project relies on the IME-USP page's published
  CC BY 4.0 statement for the list; see
  [ADR-0011](docs/adr/0011-mit-code-and-cc-by-data.md) for the licensing
  decision and the recorded origin.
- The file is redistributed unmodified as `pt-br.txt`: 2,927,338 bytes,
  261,788 lines, SHA-256
  `36ae3cead899c9746d116d2332422bc5ba23476132449d9f06911ef396bf3558`.
- The short notice shipped with the data is
  [`public/dictionary/NOTICE`](public/dictionary/NOTICE).

### English, Spanish, French, German, Italian

The other five lists are MIT licensed:

| File     | Source                                                | Copyright                          |
| -------- | ----------------------------------------------------- | ---------------------------------- |
| `en.txt` | https://github.com/words/an-array-of-english-words    | Copyright (c) 2014 Zeke Sikelianos |
| `es.txt` | https://github.com/words/an-array-of-spanish-words    | Copyright (c) 2016 Zeke Sikelianos |
| `fr.txt` | https://github.com/words/an-array-of-french-words     | Copyright (c) 2016 Zeke Sikelianos |
| `de.txt` | https://github.com/hexapode/an-array-of-german-words  | See the source repository          |
| `it.txt` | https://github.com/hexapode/an-array-of-italian-words | See the source repository          |

The MIT License text below applies to these lists.

## Bundled dependencies

The application bundles the following production dependencies. They are MIT,
Apache-2.0, Unlicense or, for the typeface, OFL-1.1 licensed. The full license texts follow the table.
Copyright notices remain with each package; the author column is the package
metadata's author.

| Package                                    | Version  | License    | Author                                  |
| ------------------------------------------ | -------- | ---------- | --------------------------------------- |
| `@floating-ui/core`                        | 1.8.0    | MIT        | atomiks                                 |
| `@floating-ui/dom`                         | 1.8.0    | MIT        | atomiks                                 |
| `@floating-ui/utils`                       | 0.2.12   | MIT        | atomiks                                 |
| `@fontsource-variable/bricolage-grotesque` | 6.0.2    | OFL-1.1    | The Bricolage Grotesque Project Authors |
| `@heroicons/react`                         | 2.2.0    | MIT        |                                         |
| `@sentry/browser`                          | 11.27.0  | MIT        | Sentry                                  |
| `@sentry/browser-utils`                    | 11.27.0  | MIT        | Sentry                                  |
| `@sentry/conventions`                      | 0.38.0   | MIT        |                                         |
| `@sentry/core`                             | 11.27.0  | MIT        | Sentry                                  |
| `@sentry/feedback`                         | 11.27.0  | MIT        | Sentry                                  |
| `@sentry/react`                            | 11.27.0  | MIT        | Sentry                                  |
| `@sentry/replay`                           | 11.27.0  | MIT        | Sentry                                  |
| `@sentry/replay-canvas`                    | 11.27.0  | MIT        | Sentry                                  |
| `@tanstack/history`                        | 1.162.5  | MIT        | Tanner Linsley                          |
| `@tanstack/query-core`                     | 5.108.4  | MIT        | tannerlinsley                           |
| `@tanstack/react-query`                    | 5.108.4  | MIT        | tannerlinsley                           |
| `@tanstack/react-router`                   | 1.170.46 | MIT        | Tanner Linsley                          |
| `@tanstack/react-store`                    | 0.11.4   | MIT        | Tanner Linsley                          |
| `@tanstack/react-virtual`                  | 3.14.32  | MIT        | Tanner Linsley                          |
| `@tanstack/router-core`                    | 1.171.39 | MIT        | Tanner Linsley                          |
| `@tanstack/store`                          | 0.11.3   | MIT        | Tanner Linsley                          |
| `@tanstack/virtual-core`                   | 3.19.17  | MIT        | Tanner Linsley                          |
| `@tiptap/core`                             | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-blockquote`             | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-bold`                   | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-bubble-menu`            | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-bullet-list`            | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-code`                   | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-code-block`             | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-document`               | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-dropcursor`             | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-floating-menu`          | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-gapcursor`              | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-hard-break`             | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-heading`                | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-horizontal-rule`        | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-italic`                 | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-link`                   | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-list`                   | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-list-item`              | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-list-keymap`            | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-ordered-list`           | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-paragraph`              | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-strike`                 | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-text`                   | 3.35.1   | MIT        |                                         |
| `@tiptap/extension-underline`              | 3.35.1   | MIT        |                                         |
| `@tiptap/extensions`                       | 3.35.1   | MIT        |                                         |
| `@tiptap/pm`                               | 3.35.1   | MIT        |                                         |
| `@tiptap/react`                            | 3.35.1   | MIT        |                                         |
| `@tiptap/starter-kit`                      | 3.35.1   | MIT        |                                         |
| `@types/react`                             | 19.3.3   | MIT        |                                         |
| `@types/react-dom`                         | 19.3.0   | MIT        |                                         |
| `@types/use-sync-external-store`           | 0.0.6    | MIT        |                                         |
| `cookie-es`                                | 3.1.1    | MIT        |                                         |
| `csstype`                                  | 3.2.3    | MIT        | Fredrik Nicol                           |
| `fast-equals`                              | 5.4.3    | MIT        | Tony Quetano                            |
| `isbot`                                    | 5.2.2    | Unlicense  |                                         |
| `linkifyjs`                                | 4.3.3    | MIT        | Nick Frasser                            |
| `orderedmap`                               | 2.1.1    | MIT        | Marijn Haverbeke                        |
| `prosemirror-changeset`                    | 2.4.6    | MIT        |                                         |
| `prosemirror-commands`                     | 1.7.2    | MIT        |                                         |
| `prosemirror-dropcursor`                   | 1.8.4    | MIT        |                                         |
| `prosemirror-gapcursor`                    | 1.4.1    | MIT        |                                         |
| `prosemirror-history`                      | 1.5.2    | MIT        |                                         |
| `prosemirror-inputrules`                   | 1.5.1    | MIT        |                                         |
| `prosemirror-keymap`                       | 1.2.3    | MIT        |                                         |
| `prosemirror-model`                        | 1.25.12  | MIT        |                                         |
| `prosemirror-schema-list`                  | 1.5.1    | MIT        |                                         |
| `prosemirror-state`                        | 1.4.4    | MIT        |                                         |
| `prosemirror-tables`                       | 1.8.5    | MIT        |                                         |
| `prosemirror-transform`                    | 1.12.7   | MIT        |                                         |
| `prosemirror-view`                         | 1.44.0   | MIT        |                                         |
| `react`                                    | 19.3.1   | MIT        |                                         |
| `react-dom`                                | 19.3.1   | MIT        |                                         |
| `rope-sequence`                            | 1.3.4    | MIT        | Marijn Haverbeke                        |
| `scheduler`                                | 0.28.0   | MIT        |                                         |
| `seroval`                                  | 1.8.2    | MIT        | Alexis Munsayac                         |
| `seroval-plugins`                          | 1.8.0    | MIT        | Alexis Munsayac                         |
| `uqr`                                      | 0.1.3    | MIT        | Anthony Fu                              |
| `use-sync-external-store`                  | 1.7.0    | MIT        |                                         |
| `w3c-keyname`                              | 2.2.8    | MIT        | Marijn Haverbeke                        |
| `web-vitals`                               | 6.2.3    | Apache-2.0 | Philip Walton                           |

## License texts

### MIT License

```text
MIT License

Copyright (c) the respective package authors and the dictionary copyright
holders named above.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Apache License 2.0 — `web-vitals`

```text
Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright 2020 Google LLC

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       https://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
```

### Unlicense — `isbot`

```text
# Unlicense

This is free and unencumbered software released into the public domain.

Anyone is free to copy, modify, publish, use, compile, sell, or
distribute this software, either in source code form or as a compiled
binary, for any purpose, commercial or non-commercial, and by any
means.

In jurisdictions that recognize copyright laws, the author or authors
of this software dedicate any and all copyright interest in the
software to the public domain. We make this dedication for the benefit
of the public at large and to the detriment of our heirs and
successors. We intend this dedication to be an overt act of
relinquishment in perpetuity of all present and future rights to this
software under copyright law.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS BE LIABLE FOR ANY CLAIM, DAMAGES OR
OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.

For more information, please refer to <http://unlicense.org/>
```

### SIL Open Font License 1.1 — Bricolage Grotesque

```text
Copyright 2022 The Bricolage Grotesque Project Authors (https://github.com/ateliertriay/bricolage)

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
https://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```
