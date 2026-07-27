// The grammar tests prove the tree is right. These prove the things a tree is
// for: that the highlighter attaches tags to it, that the indenter knows where
// a body sits, and that a body folds. A styleTags entry naming a node that does
// not exist is the classic silent failure here, so it is worth a test that
// looks at the classes rather than at the tree.

import {test} from "node:test"
import assert from "node:assert"
import {swift, swiftLanguage} from "../dist/index.js"
import {highlightTree, tagHighlighter, tags as t} from "@lezer/highlight"
import {EditorState} from "@codemirror/state"
import {getIndentation, foldable} from "@codemirror/language"

const probe = tagHighlighter([
  {tag: t.controlKeyword, class: "controlKeyword"},
  {tag: t.definitionKeyword, class: "definitionKeyword"},
  {tag: t.modifier, class: "modifier"},
  {tag: t.operatorKeyword, class: "operatorKeyword"},
  {tag: t.self, class: "self"},
  {tag: t.keyword, class: "keyword"},
  {tag: t.string, class: "string"},
  {tag: t.escape, class: "escape"},
  {tag: t.number, class: "number"},
  {tag: t.bool, class: "bool"},
  {tag: t.null, class: "null"},
  {tag: t.lineComment, class: "comment"},
  {tag: t.blockComment, class: "comment"},
  {tag: t.docComment, class: "docComment"},
  {tag: t.meta, class: "meta"},
  {tag: t.macroName, class: "macroName"},
  {tag: t.processingInstruction, class: "directive"},
  {tag: t.definition(t.function(t.variableName)), class: "functionDefinition"},
  {tag: t.definition(t.typeName), class: "typeDefinition"},
  {tag: t.definition(t.variableName), class: "definition"},
  {tag: t.definition(t.propertyName), class: "propertyDefinition"},
  {tag: t.function(t.variableName), class: "functionCall"},
  {tag: t.function(t.propertyName), class: "methodCall"},
  {tag: t.typeName, class: "typeName"},
  {tag: t.propertyName, class: "propertyName"},
  {tag: t.labelName, class: "labelName"},
  {tag: t.variableName, class: "variableName"},
  {tag: t.special(t.variableName), class: "specialVariable"},
  {tag: t.derefOperator, class: "deref"},
  {tag: t.typeOperator, class: "typeOperator"},
  {tag: t.definitionOperator, class: "assign"},
  {tag: t.angleBracket, class: "angleBracket"},
  {tag: t.operator, class: "operator"}
])

function classesFor(code: string) {
  const tree = swiftLanguage.parser.parse(code)
  const found: Array<[string, string]> = []
  highlightTree(tree, probe, (from, to, classes) => found.push([code.slice(from, to), classes]))
  return found
}

function has(code: string, text: string, cls: string) {
  const found = classesFor(code)
  const hit = found.find(([slice]) => slice === text)
  assert.ok(hit, `nothing highlighted for ${JSON.stringify(text)} in ${JSON.stringify(code)}`)
  assert.ok(
    hit![1].split(" ").includes(cls),
    `${JSON.stringify(text)} got ${hit![1]}, expected to include ${cls}`
  )
}

test("keywords, literals and comments carry tags", () => {
  has("func run() {}", "func", "definitionKeyword")
  has("if ready { }", "if", "controlKeyword")
  has("public let x = 1", "public", "modifier")
  has("let x = value as Int", "as", "operatorKeyword")
  has("let s = self", "self", "self")
  has('let s = "hi"', '"hi"', "string")
  has("let n = 42", "42", "number")
  has("let b = true", "true", "bool")
  has("let n: Int? = nil", "nil", "null")
  has("// a note\nlet x = 1", "// a note", "comment")
  has("/// what it does\nfunc f() {}", "/// what it does", "docComment")
})

test("a name is tagged by what is being said about it", () => {
  has("func greet() {}", "greet", "functionDefinition")
  has("let count = 0", "count", "definition")
  has("struct Point {}", "Point", "typeDefinition")
  has("let p: Point = q", "Point", "typeName")
  has("run(now)", "run", "functionCall")
  has("list.append(x)", "append", "methodCall")
  has("let n = person.name", "name", "propertyName")
  has("f(label: 1)", "label", "labelName")
  has("outer: while ready { }", "outer", "labelName")
  has("let f = { $0 }", "$0", "specialVariable")
})

test("a string keeps its escapes and the code inside it apart", () => {
  const found = classesFor('let s = "a\\nb \\(x) c"')
  assert.ok(
    found.some(([slice, cls]) => slice === "\\n" && cls.split(" ").includes("escape")),
    "an escape should be tagged as one"
  )
  assert.ok(
    found.some(([slice, cls]) => slice === "x" && cls.split(" ").includes("variableName")),
    "an interpolated expression should be code, not string"
  )
})

test("an attribute and a macro are meta, not names", () => {
  has("@MainActor class A {}", "@", "meta")
  has("#if DEBUG\nlet x = 1\n#endif", "#if", "directive")
})

test("operators are tagged by what they do", () => {
  has("let s = a + b", "+", "operator")
  has("let x = 1", "=", "assign")
  has("func f() -> Int { 1 }", "->", "typeOperator")
  has("let n = a.b", ".", "deref")
  has("let a = Array<Int>()", "<", "angleBracket")
})

function indentAt(code: string, pos: number) {
  const state = EditorState.create({doc: code, extensions: [swift()]})
  return getIndentation(state, pos)
}

test("a body indents and its closing brace comes back out", () => {
  const code = "func main() {\n\n}\n"
  assert.equal(indentAt(code, code.indexOf("\n\n") + 1), 2)
  assert.equal(indentAt(code, code.indexOf("}")), 0)
})

test("a switch keeps its cases at the indentation of the switch", () => {
  const code = "switch value {\ncase .a:\n  break\n}\n"
  assert.equal(indentAt(code, code.indexOf("case")), 0)
  assert.equal(indentAt(code, code.indexOf("break")), 2)
})

test("a body folds", () => {
  const code = "func main() {\n  run()\n  stop()\n}\n"
  const state = EditorState.create({doc: code, extensions: [swift()]})
  const range = foldable(state, 0, code.indexOf("\n"))
  assert.ok(range, "the body should be foldable")
})
