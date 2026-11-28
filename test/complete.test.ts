// These check which names completion proposes at a given place in a file.
// The `|` in each snippet marks the cursor and is cut out before parsing.

import {test} from "node:test"
import assert from "node:assert"
import {swift, localCompletionSource, swiftCompletion} from "../dist/index.js"
import {EditorState} from "@codemirror/state"
import {CompletionContext} from "@codemirror/autocomplete"
import type {CompletionResult, CompletionSource} from "@codemirror/autocomplete"

function run(source: CompletionSource, code: string, explicit = false) {
  const pos = code.indexOf("|")
  const doc = code.slice(0, pos) + code.slice(pos + 1)
  const state = EditorState.create({doc, extensions: [swift()]})
  const result = source(new CompletionContext(state, pos, explicit)) as CompletionResult | null
  return result ? result.options.map(o => o.label) : []
}

const local = (code: string, explicit = false) => run(localCompletionSource, code, explicit)
const global = (code: string) => run(swiftCompletion, code)

test("names declared at the top level are offered anywhere", () => {
  const names = local("struct Point { }\nfunc distance() -> Int { 1 }\nlet origin = 0\nfunc f() {\n  d|\n}")
  for (const n of ["Point", "distance", "origin", "f"]) assert.ok(names.includes(n), `missing ${n}`)
})

test("parameters use their local name, not their label", () => {
  const names = local("func move(by step: Int, _ count: Int) {\n  s|\n}")
  assert.ok(names.includes("step"))
  assert.ok(names.includes("count"))
  assert.ok(!names.includes("by"))
})

test("a local is offered after its declaration and not before it", () => {
  const before = local("func f() {\n  t|\n  let total = 1\n}")
  assert.ok(!before.includes("total"))
  const after = local("func f() {\n  let total = 1\n  t|\n}")
  assert.ok(after.includes("total"))
})

test("a local stays inside its function", () => {
  const names = local("func f() {\n  let inner = 1\n}\nfunc g() {\n  i|\n}")
  assert.ok(!names.includes("inner"))
})

test("members of a type are offered inside its methods, in any order", () => {
  const names = local("struct Clock {\n  func show() -> Int {\n    h|\n  }\n  var hours: Int\n}")
  assert.ok(names.includes("hours"))
  assert.ok(names.includes("show"))
})

test("loop, binding and closure names are offered where they are bound", () => {
  assert.ok(local("for (i, word) in words.enumerated() {\n  w|\n}").includes("word"))
  assert.ok(local("for (i, word) in words.enumerated() {\n  w|\n}").includes("i"))
  assert.ok(local("if let first = xs.first {\n  f|\n}").includes("first"))
  assert.ok(local("func f() {\n  guard let n = Int(s) else { return }\n  n|\n}").includes("n"))
  assert.ok(local("switch shape {\ncase .circle(let radius):\n  r|\n}").includes("radius"))
  assert.ok(local("xs.map { value in\n  v|\n}").includes("value"))
  assert.ok(!local("xs.map { value in value }\nv|").includes("value"))
})

test("a catch without a pattern binds error", () => {
  assert.ok(local("do {\n  try f()\n} catch {\n  e|\n}").includes("error"))
})

test("enum cases and generic parameters are offered inside their type", () => {
  const names = local("enum Suit<T> {\n  case hearts, spades\n  func f() -> T { h| }\n}")
  assert.ok(names.includes("hearts"))
  assert.ok(names.includes("spades"))
  assert.ok(names.includes("T"))
})

test("nothing is offered in strings, comments, new names or after a dot", () => {
  assert.deepEqual(local('let total = 1\nlet s = "t|"'), [])
  assert.deepEqual(local("let total = 1\n// t|"), [])
  assert.deepEqual(local("let total = 1\nlet t|"), [])
  assert.deepEqual(local("let total = 1\nlet n = x.t|"), [])
  assert.deepEqual(global('let s = "i|"'), [])
  assert.deepEqual(global("// i|"), [])
  assert.deepEqual(global("let i|"), [])
})

test("code inside string interpolation gets names", () => {
  assert.ok(local('let total = 1\nlet s = "\\(t|)"').includes("total"))
})

test("keywords, snippets and the standard library come from fixed lists", () => {
  const names = global("func f() {\n  g|\n}")
  for (const n of ["guard", "if let", "for", "struct", "print", "String", "Int"])
    assert.ok(names.includes(n), `missing ${n}`)
})

test("an accessor binds newValue or oldValue", () => {
  assert.ok(local("var x: Int {\n  get { 1 }\n  set {\n    n|\n  }\n}").includes("newValue"))
  assert.ok(local("var x = 0 {\n  didSet {\n    o|\n  }\n}").includes("oldValue"))
})
