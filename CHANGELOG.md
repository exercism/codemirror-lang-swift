## 0.1.2 (2026-08-06)

The repository link, which npm renders as a link and a browser cannot follow
with `git+` in front of it.

## 0.1.1 (2026-07-29)

A line in the README saying what this was written for, and a link to the
platform it was written for. Nothing in the code changed.

## 0.1.0 (2026-07-27)

### First release

Swift language support: a Lezer grammar covering Swift 5.9, plus highlighting,
folding, indentation and completion.

CodeMirror 6 has never shipped Swift, and no Lezer grammar for it existed
anywhere, so there was nothing to be compatible with. The CodeMirror 5 stream
mode that gets used in its place colours keywords and builds no tree.

The grammar was developed against 724 Swift files from Rosetta Code, of which
94.34% parse with no error node.
