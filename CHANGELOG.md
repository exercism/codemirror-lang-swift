## 1.0.2

Keywords and built-ins are completed after another word and a space, as in `return fal`.

## 1.0.1

The README is restructured. This release is the first published from GitHub Actions, with npm provenance.

## 1.0.0

This is Exercism's first release of the package, published as
`@exercism/codemirror-lang-swift`. It adds completion of keywords, common
standard library names, snippets and the names declared in the file.

## 0.2.0 (2026-08-10)

### The language people ship

0.1.x was measured on 725 small task-program files, which are small task programs and
say almost nothing about the Swift in a package. Measured instead on 8620 files
of Apple's standard library, swift-package-manager, swift-syntax, swift-nio,
swift-collections, swift-corelibs-foundation, Alamofire, Vapor, RxSwift,
lottie-ios, Kingfisher, Charts, realm-swift and nine more, 68.84% parsed with
no error node. That is now 95.01%, and the task-program figure went 94.34% to
97.24% with it.

What was missing was ordinary and nearly all of it recent:

* **Conditions match patterns.** `if case .a(let n) = value` and its `guard`
  and `while` twins were 220 files on their own, and a binding may name its
  type: `guard let ref: T = make()`.
* **Typed throws.** `func f() throws(ParseError) -> Int`, in a declaration, a
  function type and a closure signature alike.
* **Attributes where a type stands.** `: @unchecked Sendable` on a conformance,
  `@convention(c) (CInt) -> CInt` behind a colon, `[@Sendable () -> Void]`
  inside an array, and `@ReducerBuilder<State, Action>` with type arguments.
  A `TypeAttribute` may now carry its own parenthesised list, which is what a
  type could equally open with, so both readings are kept.
* **Suppressed conformances.** `~Copyable` is a type like any other, which is
  what `where Element: Equatable & ~Copyable` needs.
* **More than one trailing closure.** `f { } onCancel: { }` has been in the
  language since 5.3. The label is read by the tokenizer, because a parser
  cannot tell it from the first word of the next statement until the brace
  arrives, and only where a closure has just closed: `name: {` on its own is
  how a computed property is written.
* **Trailing commas**, allowed behind the last item of any list since 6.1.
* **Argument labels in a function type.** `(_ response: HTTPURLResponse, _
  done: @escaping () -> Void) -> Void` writes a label and a name.
* **A compound function reference.** `min(by: closer(lhs:rhs:))` names a
  function by its labels and passes nothing, and the labels are one token for
  the same reason.
* **`#if` inside a switch.** The same directive wraps statements everywhere
  else, and nothing in it says which; the first word inside does, and the
  tokenizer reads it. `@unknown default` came with it.
* **`unsafe` in front of an expression**, `nonisolated(unsafe)` in front of a
  declaration, `__owned`, `__shared` and `__consuming`, `borrow` and `mutate`
  accessors, and `if` and `switch` as expressions.
* **`Any` is a type name**, so `Any.Type` and `[Any]` read the way `Self.Type`
  and `[Int]` do, and every word in the language is a legal member name, since
  a member is looked up by name and nothing is reserved behind a dot.

### The C-style `for` loop

Swift carried it until 3.0 removed it, and a decade of published Swift is still
written with it. All three clauses may be empty, and the parentheses around them
are optional, as they were in the language. A comma in the initialiser belongs
to the declaration holding it: read as a list of expressions as well, `for (a,
b` would be the argument list of the tuple those parentheses could equally open,
and nothing in the text chooses between the two.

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

The grammar was developed against 724 small Swift task-program files, of which
94.34% parse with no error node.
