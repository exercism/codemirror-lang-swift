# @exercism/codemirror-lang-swift [![NPM version](https://img.shields.io/npm/v/@exercism/codemirror-lang-swift.svg)](https://www.npmjs.org/package/@exercism/codemirror-lang-swift)

[ [**CHANGELOG**](https://codeberg.org/reeven/codemirror-lang-swift/src/branch/master/CHANGELOG.md) ]

This package implements Swift language support for the
[CodeMirror](https://codemirror.net/) code editor, using a
[Lezer](https://lezer.codemirror.net/) grammar written for this package.

CodeMirror 6 has never shipped Swift. What it offers is the stream mode ported
from CodeMirror 5, which colours a list of keywords and leaves no tree behind,
so nothing above it can fold a function, indent a switch or ask what the word
under the cursor is. No Lezer grammar for Swift existed anywhere before this
one.

Written in part for [CodinCod](https://codincod.com/), a competitive coding
platform, where it colours the editor people solve puzzles in.

This code is released under an
[MIT license](https://codeberg.org/reeven/codemirror-lang-swift/src/branch/master/LICENSE).

## Exercism's fork

This is Exercism's fork of `@codincod/codemirror-lang-swift`, published as
`@exercism/codemirror-lang-swift`. Our changes are on the `main` branch.
The original is [@codincod/codemirror-lang-swift](https://codeberg.org/reeven/codemirror-lang-swift)
by CodinCod. The grammar is unchanged.

The fork adds completion to `swift()`:

- keywords, and the standard library types and functions that Swift solutions
  use most often
- snippets for functions, `if`, `if let`, `guard`, loops, `switch`, `do` and
  `catch`, and type definitions
- the names declared in the file: functions, types, enum cases, generic
  parameters, properties, locals, parameters, closure parameters, and the
  names bound by `for`, `if let`, `guard let` and `case let`, plus `error` in
  a `catch` and `newValue` and `oldValue` in accessors

Each name is offered inside its scope. Inside a function body, a local
is offered after its declaration. Members and top-level names are offered
anywhere, because Swift lets code use them before they are declared.
Completion stays quiet inside strings and comments, and where a new name is
being written. Code inside `\( )` in a string still gets names.

## Install

```bash
npm install @exercism/codemirror-lang-swift
```

## Usage

```javascript
import {EditorView, basicSetup} from "codemirror"
import {swift} from "@exercism/codemirror-lang-swift"

const view = new EditorView({
  parent: document.body,
  doc: `struct Greeter {
    let name: String

    func greet() {
        print("Hello, \\(name)!")
    }
}
`,
  extensions: [basicSetup, swift()]
})
```

## Coverage

Swift 6.2. Async and await, actors, structured concurrency, opaque and
existential types (`some` and `any`), property wrappers, result builders,
macros, parameter packs, pattern matching, generics with where clauses, key
paths, multi-line and raw strings, operator and precedence group declarations,
typed throws, suppressed conformances (`~Copyable`), `if` and `switch` as
expressions, more than one trailing closure on a call, and the trailing comma
6.1 allows behind the last item of a list.

The Swift 1 and 2 spellings a decade of published code still carries are in
too: `inout` in front of a parameter name, `var` parameters, curried functions,
constraints written inside the angle brackets, and the C-style `for` loop
Swift 3 removed, written with its parentheses or without them.

Measured against 8620 files of Swift people ship, which is Apple's standard
library, swift-package-manager, swift-syntax, swift-nio, swift-collections,
swift-corelibs-foundation, swift-crypto, swift-argument-parser,
swift-algorithms, swift-composable-architecture, Alamofire, Vapor, RxSwift,
ReactiveSwift, lottie-ios, Kingfisher, Charts, realm-swift, Moya, SnapKit,
SQLite.swift, SwiftyJSON and swift-log: 95.01% parse with no error node. A
set of 725 small task programs reads 97.24%, which is the softer of the two
measurements, since they are short programs and not whole packages.

The compiler's own `test` and `validation-test` trees are left out of that
corpus on purpose. They are inputs written to be rejected, and a parser is not
judged on source the language refuses.

## What a tokenizer has to settle

Almost all of Swift can be written down as a grammar. Eight things cannot, and
they are the whole of `tokens.ts`.

**Whitespace decides what an operator is.** Swift's operator set is open, so
`a - b`, `a -b` and `a-b` cannot be told apart by spelling. The language settles
it by spacing: an operator with space on both sides or neither is infix, one
with space only in front is prefix, and one with space only behind is postfix.
The same rule separates `x!` from `!x`, and `a ?? b` from `x?.y`.

**An angle bracket is two different things.** `Array<Int>` opens a generic
argument list and `a < b` compares. Where a type is expected the parser has
already ruled the comparison out. Where an expression is expected, the tokenizer
reads ahead for the closing bracket and takes the call or member access that
follows it as the proof, or the end of the line, which is what stands behind
`typealias Result = Either<A, B>` and behind no chain of comparisons anybody
writes.

**A second trailing closure carries a name.** `f { } onCancel: { }` has been in
the language since 5.3, and that name stands exactly where the next statement's
first word would. Only the brace behind the colon tells them apart, so the
tokenizer reads ahead for it, and asks the parser first: a label can stand only
where a closure has just closed. Read as an ordinary label it would take every
`var x: T {` in the language with it.

**A function may be named by its argument labels.** `min(by: closer(lhs:rhs:))`
hands over no arguments at all, and nothing tells that list from an ordinary one
until the closing bracket, so the whole of it is one token.

**A `#if` inside a switch holds whole cases.** The same directive holds
statements everywhere else, both can stand at the end of a case body, and the
directive says nothing about which. What settles it is the first word inside.

**A brace is two different things.** `if x { }` is a condition and a body;
`xs.map { }` is a call and a closure. Swift tells them apart by where the brace
stands, so the tokenizer asks the parser whether a body could stand here and
lets the answer decide. A closure that opens with a signature (`{ x in ... }`)
is a third case, found by reading ahead for the `in` over nothing but what a
signature may hold.

**Block comments nest.** A comment opened inside a comment has to be closed
twice, which no regular token can count.

**A string holds code.** `"total: \(a + b)"` is a string with an expression
inside it, and that expression may hold another string. The tokenizer cuts the
string into pieces and the grammar parses what lies between them.

## What the tree does not say

Two things are deliberately shallower than the language reference.

**Operator precedence is flat.** Swift lets anybody declare an operator and give
it a precedence group, so no fixed table here could be right about a program it
has not seen. Infix operators are one left-associative level, which is wrong
about the shape of `a + b * c` and right about every operator this grammar has
never heard of. A highlighter reads tokens rather than shapes.

**Patterns are expressions.** `case .some(let x)` holds a binding that only
appears in a pattern. Rather than carry a second grammar for patterns, `let x`
is accepted as an expression and the tree says `BindingPattern` where a pattern
was written.

Raw strings (`#"..."#`) are one token rather than a parsed string, because the
delimiter's pound count would have to be carried from the opening token to the
closing one. Nothing interpolates inside them anyway.

## Building and testing

```bash
npm install   # installs the dependencies and builds dist/
npm run build # regenerates the parser and rebuilds dist/
npm test      # builds, then runs the tests
```
