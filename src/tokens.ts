import {ExternalTokenizer, InputStream, Stack} from "@lezer/lr"
import {
  LineComment,
  BlockComment,
  DocComment,
  StringStart,
  StringContent,
  StringEnd,
  MultilineStringStart,
  MultilineStringContent,
  MultilineStringEnd,
  InterpolationStart,
  Escape,
  ExtendedString,
  CompilerCondition,
  InfixOp,
  PrefixOp,
  PostfixOp,
  AssignOp,
  Arrow,
  RangeOp,
  TernaryQuestion,
  PostfixQuestion,
  PostfixBang,
  AmpPrefix,
  TypeAnd,
  ArgumentLabels,
  CaseIf,
  CaseElseif,
  CaseElse,
  CaseEndif,
  ClosureBrace,
  ClosureLabel,
  BlockBrace,
  TypeArgsStart,
  TypeArgsEnd
} from "./parser.terms.js"

const enum Ch {
  EOF = -1,
  Newline = 10,
  Return = 13,
  Tab = 9,
  Space = 32,
  Bang = 33,
  Quote = 34,
  Hash = 35,
  Dollar = 36,
  Amp = 38,
  At = 64,
  ParenL = 40,
  ParenR = 41,
  Star = 42,
  Comma = 44,
  Dash = 45,
  Dot = 46,
  Slash = 47,
  Zero = 48,
  Nine = 57,
  Colon = 58,
  Semicolon = 59,
  Less = 60,
  Equals = 61,
  Greater = 62,
  Question = 63,
  UpperA = 65,
  UpperZ = 90,
  BracketL = 91,
  Backslash = 92,
  BracketR = 93,
  Underscore = 95,
  LowerA = 97,
  LowerU = 117,
  LowerZ = 122,
  BraceL = 123,
  BraceR = 125
}

// ── Comments ──────────────────────────────────────────────────────────────────

/// Swift's block comments nest: a comment opened inside a comment has to be
/// closed twice, and the first closing delimiter ends the inner one rather than
/// both. Counting that depth is the reason this is here and not in the
/// grammar's own tokenizer.
///
/// `///` and `/**` are documentation, and get a token of their own so a theme
/// can show them differently from the comment somebody left about a workaround.
export const comments = new ExternalTokenizer((input: InputStream) => {
  if (input.next != Ch.Slash) return
  const second = input.peek(1)

  if (second == Ch.Slash) {
    const doc = input.peek(2) == Ch.Slash && input.peek(3) != Ch.Slash
    input.advance(2)
    while (input.next != Ch.EOF && input.next != Ch.Newline) input.advance()
    input.acceptToken(doc ? DocComment : LineComment)
    return
  }

  if (second == Ch.Star) {
    const doc = input.peek(2) == Ch.Star && input.peek(3) != Ch.Slash
    input.advance(2)
    let depth = 1
    while (depth > 0 && input.next != Ch.EOF) {
      if (input.next == Ch.Slash && input.peek(1) == Ch.Star) {
        depth++
        input.advance(2)
      } else if (input.next == Ch.Star && input.peek(1) == Ch.Slash) {
        depth--
        input.advance(2)
      } else {
        input.advance()
      }
    }
    input.acceptToken(doc ? DocComment : BlockComment)
  }
})

// ── Strings ───────────────────────────────────────────────────────────────────

function readEscape(input: InputStream) {
  input.advance()
  if (input.next == Ch.LowerU && input.peek(1) == Ch.BraceL) {
    input.advance(2)
    while (input.next != Ch.EOF && input.next != Ch.BraceR && input.next != Ch.Newline) input.advance()
    if (input.next == Ch.BraceR) input.advance()
  } else if (input.next != Ch.EOF && input.next != Ch.Newline) {
    input.advance()
  }
  input.acceptToken(Escape)
}

/// A string is handed to the grammar in pieces so that `"sum: \(a + b)"` can
/// hold a real expression. Which piece is wanted is read off the parser: the
/// content tokens are only shiftable inside a string, and the two kinds of
/// string want different ones, so the tokenizer knows where it stands without
/// carrying any state of its own.
///
/// Raw strings are the exception. `#"a\(b)"#` does not interpolate and `##"..."##`
/// ends on a different delimiter again, so the pound count would have to be
/// remembered from the opening token to the closing one. They are read as a
/// single token instead, which colours them as strings and stops there.
export const strings = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (stack.canShift(StringContent)) {
    if (input.next == Ch.Quote) {
      input.advance()
      return input.acceptToken(StringEnd)
    }
    if (input.next == Ch.Backslash) {
      if (input.peek(1) == Ch.ParenL) {
        input.advance(2)
        return input.acceptToken(InterpolationStart)
      }
      return readEscape(input)
    }
    let read = 0
    while (
      input.next != Ch.EOF &&
      input.next != Ch.Quote &&
      input.next != Ch.Backslash &&
      input.next != Ch.Newline
    ) {
      input.advance()
      read++
    }
    if (read) input.acceptToken(StringContent)
    return
  }

  if (stack.canShift(MultilineStringContent)) {
    if (input.next == Ch.Quote && input.peek(1) == Ch.Quote && input.peek(2) == Ch.Quote) {
      input.advance(3)
      return input.acceptToken(MultilineStringEnd)
    }
    if (input.next == Ch.Backslash) {
      if (input.peek(1) == Ch.ParenL) {
        input.advance(2)
        return input.acceptToken(InterpolationStart)
      }
      return readEscape(input)
    }
    let read = 0
    for (;;) {
      if (input.next == Ch.EOF || input.next == Ch.Backslash) break
      if (input.next == Ch.Quote && input.peek(1) == Ch.Quote && input.peek(2) == Ch.Quote) break
      input.advance()
      read++
    }
    if (read) input.acceptToken(MultilineStringContent)
    return
  }

  if (input.next == Ch.Hash) return rawString(input)

  if (input.next == Ch.Quote) {
    if (input.peek(1) == Ch.Quote && input.peek(2) == Ch.Quote) {
      input.advance(3)
      return input.acceptToken(MultilineStringStart)
    }
    input.advance()
    input.acceptToken(StringStart)
  }
})

function rawString(input: InputStream) {
  let pounds = 0
  while (input.peek(pounds) == Ch.Hash) pounds++
  if (input.peek(pounds) != Ch.Quote) return

  input.advance(pounds)
  const multiline = input.peek(1) == Ch.Quote && input.peek(2) == Ch.Quote
  input.advance(multiline ? 3 : 1)

  for (;;) {
    if (input.next == Ch.EOF) break
    if (input.next == Ch.Newline && !multiline) break
    if (input.next == Ch.Backslash && input.peek(1) == Ch.Hash) {
      input.advance(2)
      continue
    }
    if (input.next == Ch.Quote && (!multiline || (input.peek(1) == Ch.Quote && input.peek(2) == Ch.Quote))) {
      const quotes = multiline ? 3 : 1
      let closing = 0
      while (closing < pounds && input.peek(quotes + closing) == Ch.Hash) closing++
      if (closing == pounds) {
        input.advance(quotes + pounds)
        break
      }
    }
    input.advance()
  }
  input.acceptToken(ExtendedString)
}

// ── Operators ─────────────────────────────────────────────────────────────────

// Swift's operator characters. Anybody may build a new operator out of them,
// which is why the grammar has no table of operators and this has no list of
// the ones that exist.
function isOperatorChar(ch: number) {
  if (ch < 128) {
    return (
      ch == Ch.Slash ||
      ch == Ch.Equals ||
      ch == Ch.Dash ||
      ch == 43 /* + */ ||
      ch == Ch.Bang ||
      ch == Ch.Star ||
      ch == 37 /* % */ ||
      ch == Ch.Less ||
      ch == Ch.Greater ||
      ch == Ch.Amp ||
      ch == 124 /* | */ ||
      ch == 94 /* ^ */ ||
      ch == 126 /* ~ */ ||
      ch == Ch.Question
    )
  }
  return (
    (ch >= 0xa1 && ch <= 0xa7) ||
    (ch >= 0x2016 && ch <= 0x2017) ||
    (ch >= 0x2020 && ch <= 0x2027) ||
    ch == 0xa9 ||
    ch == 0xab ||
    ch == 0xac ||
    ch == 0xae ||
    ch == 0xb0 ||
    ch == 0xb1 ||
    ch == 0xb6 ||
    ch == 0xbb ||
    ch == 0xbf ||
    ch == 0xd7 ||
    ch == 0xf7 ||
    (ch >= 0x2190 && ch <= 0x23ff) ||
    (ch >= 0x2500 && ch <= 0x2775) ||
    (ch >= 0x2794 && ch <= 0x2bff) ||
    (ch >= 0x2e00 && ch <= 0x2e7f) ||
    (ch >= 0x3001 && ch <= 0x3003) ||
    (ch >= 0x3008 && ch <= 0x3020) ||
    ch == 0x3030
  )
}

// What Swift calls left-bound: the operator is stuck to whatever came before it.
// Whitespace does not bind, and neither does an opening bracket or a separator,
// which is what makes the `-` in `(-1, x)` a prefix operator.
function boundLeft(input: InputStream) {
  const ch = input.peek(-1)
  if (ch == Ch.EOF || ch == Ch.Space || ch == Ch.Tab || ch == Ch.Newline || ch == Ch.Return) return false
  if (
    ch == Ch.ParenL ||
    ch == Ch.BracketL ||
    ch == Ch.BraceL ||
    ch == Ch.Comma ||
    ch == Ch.Semicolon ||
    ch == Ch.Colon
  )
    return false
  return true
}

function boundRight(input: InputStream, offset: number) {
  const ch = input.peek(offset)
  if (ch == Ch.EOF || ch == Ch.Space || ch == Ch.Tab || ch == Ch.Newline || ch == Ch.Return) return false
  if (
    ch == Ch.ParenR ||
    ch == Ch.BracketR ||
    ch == Ch.BraceR ||
    ch == Ch.Comma ||
    ch == Ch.Semicolon ||
    ch == Ch.Colon
  )
    return false
  // A comment closes the operator off as surely as a space does.
  if (ch == Ch.Slash && (input.peek(offset + 1) == Ch.Slash || input.peek(offset + 1) == Ch.Star)) return false
  return true
}

// `Array<Int>()` and `a < b` open the same way. Where a type is expected the
// parser has already ruled the comparison out; where an expression is expected
// this reads ahead for the closing bracket. A generic argument list holds only
// what a type may hold, and the call or member access that follows it is what
// tells it apart from a chain of comparisons.
function genericAhead(input: InputStream) {
  let depth = 0
  for (let pos = 0; pos < 200; pos++) {
    const ch = input.peek(pos)
    if (ch == Ch.EOF) return false
    if (ch == Ch.Less) {
      depth++
    } else if (ch == Ch.Dash && input.peek(pos + 1) == Ch.Greater) {
      pos++
    } else if (ch == Ch.Greater) {
      depth--
      if (depth == 0) {
        let after = pos + 1
        while (input.peek(after) == Ch.Space || input.peek(after) == Ch.Tab) after++
        const next = input.peek(after)
        // A line ends after the closing bracket where a type stands as a value:
        // `typealias Result = Either<A, B>` has nothing behind it, and a chain
        // of comparisons that ends in `>` is not something anybody writes.
        return (
          next == Ch.ParenL ||
          next == Ch.Dot ||
          next == Ch.Newline ||
          next == Ch.Return ||
          next == Ch.EOF
        )
      }
    } else if (
      !(
        ch == Ch.Space ||
        ch == Ch.Tab ||
        ch == Ch.Comma ||
        ch == Ch.Dot ||
        ch == Ch.Colon ||
        ch == Ch.Question ||
        ch == Ch.Amp ||
        ch == Ch.BracketL ||
        ch == Ch.BracketR ||
        ch == Ch.ParenL ||
        ch == Ch.ParenR ||
        ch == Ch.Underscore ||
        (ch >= Ch.Zero && ch <= Ch.Nine) ||
        (ch >= Ch.UpperA && ch <= Ch.UpperZ) ||
        (ch >= Ch.LowerA && ch <= Ch.LowerZ) ||
        ch > 127
      )
    ) {
      return false
    }
  }
  return false
}

/// Every operator in Swift is a run of operator characters, and what the run
/// means depends on the space around it: `a - b` subtracts, `a -b` calls `a`
/// with a negative argument, `x!` unwraps and `!x` negates. The rule is Swift's
/// own, and it is the only way to read an operator nobody has declared yet.
export const operators = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  const first = input.next

  if (first == Ch.Less && stack.canShift(TypeArgsStart)) {
    if (!stack.canShift(InfixOp) || genericAhead(input)) {
      input.advance()
      return input.acceptToken(TypeArgsStart)
    }
  }

  if (first == Ch.Amp && input.peek(1) != Ch.Amp && stack.canShift(TypeAnd)) {
    input.advance()
    return input.acceptToken(TypeAnd)
  }

  // `?>` closes an optional and then the generic arguments it stood in, and
  // `init?<T>` is a failable initializer that is also generic. Neither `?` is
  // the start of an operator.
  if (
    first == Ch.Question &&
    ((input.peek(1) == Ch.Greater && stack.canShift(TypeArgsEnd)) ||
      (input.peek(1) == Ch.Less && stack.canShift(TypeArgsStart)))
  ) {
    input.advance()
    return input.acceptToken(PostfixQuestion)
  }

  if (first == Ch.Greater && stack.canShift(TypeArgsEnd)) {
    input.advance()
    return input.acceptToken(TypeArgsEnd)
  }

  // A run of dots is an operator, a single dot is punctuation the grammar reads
  // itself.
  if (first == Ch.Dot) {
    if (input.peek(1) != Ch.Dot) return
  } else if (!isOperatorChar(first)) {
    return
  }

  // `//` and `/*` open comments rather than operators.
  if (first == Ch.Slash && (input.peek(1) == Ch.Slash || input.peek(1) == Ch.Star)) return

  const left = boundLeft(input)
  let length = 0
  let text = ""
  for (;;) {
    const ch = input.peek(length)
    if (ch == Ch.EOF) break
    if (ch == Ch.Slash && (input.peek(length + 1) == Ch.Slash || input.peek(length + 1) == Ch.Star)) break
    if (first == Ch.Dot) {
      if (ch != Ch.Dot && !(length >= 2 && isOperatorChar(ch))) break
    } else if (!isOperatorChar(ch)) {
      break
    }
    text += String.fromCharCode(ch)
    length++
  }
  if (!length) return

  const right = boundRight(input, length)
  const infix = left == right
  const prefix = !left && right
  const postfix = left && !right

  let term = infix ? InfixOp : prefix ? PrefixOp : PostfixOp

  if (text == "=" && infix) term = AssignOp
  else if (text == "->") term = Arrow
  else if (text == "..." || text == "..<") term = RangeOp
  else if (text == "?") term = left ? PostfixQuestion : right ? PrefixOp : TernaryQuestion
  else if (text == "!" && left) term = PostfixBang
  else if (text == "&" && prefix) term = AmpPrefix

  input.advance(length)
  input.acceptToken(term)
})

// ── Compiler control ──────────────────────────────────────────────────────────

/// `#if swift(>=5.5)` puts an operator where a value belongs, and `#if os(iOS)`
/// names a platform nothing declared. Neither is an expression, and both end at
/// the end of the line, so the condition is handed over as one token.
export const compilerConditions = new ExternalTokenizer((input: InputStream) => {
  let read = 0
  while (input.next != Ch.EOF && input.next != Ch.Newline) {
    if (input.next == Ch.Slash && (input.peek(1) == Ch.Slash || input.peek(1) == Ch.Star)) break
    input.advance()
    read++
  }
  if (read) input.acceptToken(CompilerCondition)
})

// ── Braces ────────────────────────────────────────────────────────────────────

// Words that end the scan below: none of them can stand in a closure's
// signature, so meeting one means the brace opened a body rather than a
// parameter list. Without this, `{ for x in xs { } }` would read the `for`
// loop's `in` as the `in` that ends a signature.
const notSignatureWords = new Set([
  "for", "if", "guard", "while", "repeat", "switch", "return", "let", "var", "do",
  "defer", "throw", "case", "default", "func", "class", "struct", "enum", "import",
  "try", "break", "continue", "fallthrough", "else", "catch", "extension", "protocol",
  "init", "deinit", "subscript", "typealias", "print", "true", "false", "nil"
])

// A closure signature is a small language: names, an optional capture list, an
// optional parameter list and result type, and then `in`. Reading ahead for
// that `in` over nothing but what a signature may hold is what tells
// `{ x in x * 2 }` from `{ x }`, which the parser cannot do on its own without
// two readings of everything between the braces.
function signatureAhead(input: InputStream) {
  let word = ""
  let depth = 0
  for (let pos = 1; pos < 300; pos++) {
    const ch = input.peek(pos)
    if (ch == Ch.EOF) return false

    const isWordChar =
      ch == Ch.Underscore ||
      (ch >= Ch.Zero && ch <= Ch.Nine) ||
      (ch >= Ch.UpperA && ch <= Ch.UpperZ) ||
      (ch >= Ch.LowerA && ch <= Ch.LowerZ) ||
      ch > 127
    if (isWordChar) {
      word += String.fromCharCode(ch)
      continue
    }

    if (word == "in" && depth == 0) return true
    if (notSignatureWords.has(word)) return false
    word = ""

    if (ch == Ch.Equals && input.peek(pos + 1) != Ch.Equals) {
      // A capture may rename what it captures: `{ [weak self, x = y] in }`.
    } else if (ch == Ch.BracketL || ch == Ch.ParenL) depth++
    else if (ch == Ch.BracketR || ch == Ch.ParenR) depth--
    else if (ch == Ch.Dash && input.peek(pos + 1) == Ch.Greater) pos++
    else if (
      !(
        ch == Ch.Space ||
        ch == Ch.Tab ||
        ch == Ch.Newline ||
        ch == Ch.Return ||
        ch == Ch.Comma ||
        ch == Ch.Colon ||
        ch == Ch.Question ||
        ch == Ch.Dot ||
        ch == Ch.Amp ||
        ch == Ch.At ||
        ch == Ch.Dollar ||
        ch == Ch.Less ||
        ch == Ch.Greater
      )
    ) {
      return false
    }
    if (depth < 0) return false
  }
  return false
}

/// Swift writes a body and a closure with the same brace, and which one is
/// meant depends on where the brace stands rather than on what follows it.
/// The parser knows where a body may stand, so it is asked: where one may, the
/// brace opens a body, and everywhere else it opens a closure.
export const braces = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (input.next != Ch.BraceL) return
  if (stack.canShift(BlockBrace)) {
    input.advance()
    return input.acceptToken(BlockBrace)
  }
  if (stack.canShift(ClosureBrace) && signatureAhead(input)) {
    input.advance()
    input.acceptToken(ClosureBrace)
  }
})

/// Swift 5.3 lets a call carry more than one trailing closure, and every one
/// after the first is written `name: { ... }`. That name looks exactly like
/// the first word of the next statement, and nothing tells them apart until
/// the brace arrives, so the label is read only when the colon and the brace
/// are both ahead of it. The parser is asked first: a label can stand only
/// where a closure has just closed.
export const closureLabels = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (!stack.canShift(ClosureLabel)) return

  const first = input.next
  const startsWord =
    first == Ch.Underscore ||
    (first >= Ch.UpperA && first <= Ch.UpperZ) ||
    (first >= Ch.LowerA && first <= Ch.LowerZ) ||
    first > 127
  if (!startsWord) return

  let length = 1
  for (;;) {
    const ch = input.peek(length)
    const isWordChar =
      ch == Ch.Underscore ||
      (ch >= Ch.Zero && ch <= Ch.Nine) ||
      (ch >= Ch.UpperA && ch <= Ch.UpperZ) ||
      (ch >= Ch.LowerA && ch <= Ch.LowerZ) ||
      ch > 127
    if (!isWordChar) break
    length++
  }

  let after = skipSpace(input, length)
  if (input.peek(after) != Ch.Colon) return
  after = skipSpace(input, after + 1)
  if (input.peek(after) != Ch.BraceL) return

  input.acceptToken(ClosureLabel, length)
})

function skipSpace(input: InputStream, from: number) {
  let pos = from
  for (;;) {
    const ch = input.peek(pos)
    if (ch != Ch.Space && ch != Ch.Tab && ch != Ch.Newline && ch != Ch.Return) return pos
    pos++
  }
}

/// `closestToCenter(lhs:rhs:)` and `#selector(textStorage(_:didProcessEditing:))`
/// name a function by its argument labels and hand over no arguments. Nothing
/// tells that list from an ordinary one until the closing bracket, so the whole
/// of it is read here and handed to the parser as a single token.
export const argumentLabels = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (input.next != Ch.ParenL || !stack.canShift(ArgumentLabels)) return

  let pos = 1
  let labels = 0
  for (;;) {
    const start = pos
    for (;;) {
      const ch = input.peek(pos)
      const isWordChar =
        ch == Ch.Underscore ||
        (ch >= Ch.Zero && ch <= Ch.Nine) ||
        (ch >= Ch.UpperA && ch <= Ch.UpperZ) ||
        (ch >= Ch.LowerA && ch <= Ch.LowerZ) ||
        ch > 127
      if (!isWordChar) break
      pos++
    }
    if (pos == start) return
    if (input.peek(pos) != Ch.Colon) return
    pos++
    labels++
    if (input.peek(pos) == Ch.ParenR) break
  }
  if (!labels) return

  input.acceptToken(ArgumentLabels, pos + 1)
})

/// A `#if` inside a switch holds whole cases, and everywhere else the same
/// directive holds statements. Both can stand at the end of a case body, so
/// the directive alone settles nothing: what settles it is the first word
/// inside, which is `case` or `default` when the cases are what is being
/// compiled out.
export const caseDirectives = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (input.next != Ch.Hash) return

  let length = 1
  let word = ""
  for (;;) {
    const ch = input.peek(length)
    if (!((ch >= Ch.LowerA && ch <= Ch.LowerZ) || (ch >= Ch.UpperA && ch <= Ch.UpperZ))) break
    word += String.fromCharCode(ch)
    length++
  }

  if (word == "if") {
    if (stack.canShift(CaseIf) && casesAhead(input, length)) input.acceptToken(CaseIf, length)
    return
  }

  const token =
    word == "elseif" ? CaseElseif : word == "else" ? CaseElse : word == "endif" ? CaseEndif : 0
  if (token && stack.canShift(token)) input.acceptToken(token, length)
})

// The condition runs to the end of the line, so what the directive holds
// begins on the next one. Blank lines and comments stand in front of it as
// often as not.
function casesAhead(input: InputStream, from: number) {
  let pos = from
  for (;;) {
    const ch = input.peek(pos)
    if (ch == Ch.EOF) return false
    if (ch == Ch.Newline) break
    pos++
  }

  for (let line = 0; line < 20; line++) {
    pos++
    while (input.peek(pos) == Ch.Space || input.peek(pos) == Ch.Tab) pos++

    let word = ""
    for (;;) {
      const ch = input.peek(pos + word.length)
      if (!((ch >= Ch.LowerA && ch <= Ch.LowerZ) || (ch >= Ch.UpperA && ch <= Ch.UpperZ))) break
      word += String.fromCharCode(ch)
    }
    if (word == "case" || word == "default") return true
    if (word || input.peek(pos) != Ch.Newline) {
      // `@unknown default` is the one attribute a case carries, and a comment
      // or a blank line is worth stepping over to reach the word behind it.
      const isSkippable =
        input.peek(pos) == Ch.At ||
        input.peek(pos) == Ch.Newline ||
        (input.peek(pos) == Ch.Slash && input.peek(pos + 1) == Ch.Slash)
      if (!isSkippable) return false
      if (input.peek(pos) == Ch.At) {
        let after = pos + 1
        let attribute = ""
        for (;;) {
          const ch = input.peek(after + attribute.length)
          if (!((ch >= Ch.LowerA && ch <= Ch.LowerZ) || (ch >= Ch.UpperA && ch <= Ch.UpperZ))) break
          attribute += String.fromCharCode(ch)
        }
        return attribute == "unknown"
      }
    }
    while (input.peek(pos) != Ch.Newline) {
      if (input.peek(pos) == Ch.EOF) return false
      pos++
    }
  }
  return false
}
