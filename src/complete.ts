import {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
  ifNotIn,
  snippetCompletion as snip
} from "@codemirror/autocomplete"
import {syntaxTree} from "@codemirror/language"
import type {Text} from "@codemirror/state"
import {SyntaxNode, NodeWeakMap, IterMode} from "@lezer/common"
import {completeWords} from "./complete-words"

const keywords = (
  "associatedtype class deinit enum extension fileprivate func import init inout internal " +
  "let open operator private precedencegroup protocol public rethrows static struct subscript " +
  "typealias var actor macro break case continue default defer do else fallthrough for guard " +
  "if in repeat return switch where while as catch is nil super self Self throw throws try " +
  "true false async await some any weak unowned lazy final override mutating convenience " +
  "required indirect dynamic get set willSet didSet"
)
  .split(" ")
  .map(label => ({label, type: "keyword"}))

// The types and functions somebody reaches for without looking them up, which
// is the half of the standard library worth proposing.
const types = [
  "Int", "Int8", "Int16", "Int32", "Int64", "UInt", "UInt8", "UInt16", "UInt32", "UInt64",
  "Double", "Float", "Bool", "String", "Character", "Substring", "Array", "Dictionary", "Set",
  "Optional", "Result", "Range", "ClosedRange", "Sequence", "Collection", "Iterator",
  "Equatable", "Comparable", "Hashable", "Codable", "Encodable", "Decodable", "Error",
  "CustomStringConvertible", "AnyObject", "Void", "Never", "Task", "Actor", "Sendable",
  "CaseIterable", "RawRepresentable", "Identifiable", "Numeric", "BinaryInteger",
  "FloatingPoint", "StringProtocol", "AnyHashable", "IteratorProtocol", "Foundation"
].map(label => ({label, type: "type"}))

const functions = [
  "print", "abs", "min", "max", "zip", "stride", "map", "filter", "reduce", "sorted",
  "compactMap", "flatMap", "forEach", "assert", "precondition", "fatalError", "swap",
  "type", "readLine", "dump", "withUnsafePointer", "sequence", "repeatElement", "pow", "sqrt"
].map(label => ({label, type: "function"}))

/// Snippets for the constructs a Swift file is built from.
export const snippets: readonly Completion[] = [
  snip("func ${name}(${}) -> ${Type} {\n\t${}\n}", {label: "func", detail: "definition", type: "keyword"}),
  snip("if ${condition} {\n\t${}\n}", {label: "if", detail: "block", type: "keyword"}),
  snip("if ${condition} {\n\t${}\n} else {\n\t${}\n}", {label: "if", detail: "/ else block", type: "keyword"}),
  snip("if let ${name} = ${value} {\n\t${}\n}", {label: "if let", detail: "optional binding", type: "keyword"}),
  snip("guard let ${name} = ${value} else {\n\t${return}\n}", {label: "guard", detail: "let / else", type: "keyword"}),
  snip("for ${item} in ${sequence} {\n\t${}\n}", {label: "for", detail: "in loop", type: "keyword"}),
  snip("while ${condition} {\n\t${}\n}", {label: "while", detail: "loop", type: "keyword"}),
  snip("repeat {\n\t${}\n} while ${condition}", {label: "repeat", detail: "while loop", type: "keyword"}),
  snip("switch ${value} {\ncase ${pattern}:\n\t${}\ndefault:\n\t${}\n}", {label: "switch", detail: "statement", type: "keyword"}),
  snip("struct ${Name} {\n\t${}\n}", {label: "struct", detail: "definition", type: "keyword"}),
  snip("class ${Name} {\n\t${}\n}", {label: "class", detail: "definition", type: "keyword"}),
  snip("enum ${Name} {\n\tcase ${}\n}", {label: "enum", detail: "definition", type: "keyword"}),
  snip("protocol ${Name} {\n\t${}\n}", {label: "protocol", detail: "definition", type: "keyword"}),
  snip("extension ${Type} {\n\t${}\n}", {label: "extension", detail: "definition", type: "keyword"}),
  snip("init(${}) {\n\t${}\n}", {label: "init", detail: "initializer", type: "keyword"}),
  snip("do {\n\ttry ${}\n} catch {\n\t${}\n}", {label: "do", detail: "/ catch block", type: "keyword"})
]

// Nothing is proposed inside a string or a comment, or where a new name is
// being written.
const dontComplete = [
  "String", "MultilineString", "ExtendedString", "LineComment", "BlockComment", "DocComment",
  "VariableDefinition", "FunctionName", "TypeDefinition", "ParameterName", "ClosureParameter",
  "EnumCase", "Label", "PropertyName", "ArgumentLabel", "ClosureLabel", "ArgumentLabels"
]

// The innermost node is enough for names, so that code inside `\( )` in a
// string still gets them.
const dontCompleteInner = new Set([
  ...dontComplete, "StringContent", "MultilineStringContent", "StringStart", "StringEnd",
  "MultilineStringStart", "MultilineStringEnd", "Escape", "InterpolationStart", ".", "Number"
])

/// Keywords, snippets, and the standard library names in the lists above.
export const swiftCompletion: CompletionSource = ifNotIn(
  dontComplete,
  completeWords([...snippets, ...keywords, ...types, ...functions])
)

interface Def { label: string, type: string, from: number }

// A local declared further down a function body can't be used above it, but
// a member or a top-level name can, because Swift reads those in any order.
const ordered = new Set(["Block", "ClosureExpression", "SwitchCase"])

const ScopeNodes = new Set([
  "SourceFile", "Block", "MemberBlock", "ClosureExpression", "Accessor",
  "FunctionDeclaration", "InitializerDeclaration", "SubscriptDeclaration", "MacroDeclaration",
  "ClassDeclaration", "StructDeclaration", "ActorDeclaration", "EnumDeclaration",
  "ProtocolDeclaration", "ExtensionDeclaration", "TypealiasDeclaration",
  "IfStatement", "WhileStatement", "ForStatement", "SwitchCase", "CatchClause"
])

type Gather = (node: SyntaxNode, def: (node: SyntaxNode, type: string) => void) => boolean

function child(name: string, type: string): Gather {
  return (n, def) => {
    const c = n.getChild(name)
    const id = c?.getChild("Identifier")
    if (id) def(id, type)
    return true
  }
}

// Patterns are expressions in this grammar, so the names a pattern binds are
// the plain identifiers in it. `Shape.circle(let r)` names `Shape` too, as the
// object of a member, and that one is skipped.
function patternNames(node: SyntaxNode | null, def: (node: SyntaxNode, type: string) => void) {
  if (!node) return
  if (node.name == "Identifier") {
    const p = node.parent
    if (p && (p.name == "MemberExpression" || p.name == "CallExpression") && p.firstChild?.from == node.from) return
    def(node, "variable")
    return
  }
  if (node.name == "ClosureExpression" || node.name == "TypeAnnotation") return
  for (let c = node.firstChild; c; c = c.nextSibling) patternNames(c, def)
}

const gather: {[name: string]: Gather} = {
  FunctionDeclaration: child("FunctionName", "function"),
  ClassDeclaration: child("TypeDefinition", "class"),
  StructDeclaration: child("TypeDefinition", "class"),
  ActorDeclaration: child("TypeDefinition", "class"),
  EnumDeclaration: child("TypeDefinition", "enum"),
  ProtocolDeclaration: child("TypeDefinition", "interface"),
  TypealiasDeclaration: child("TypeDefinition", "type"),
  AssociatedTypeDeclaration: child("TypeDefinition", "type"),
  GenericParameter: child("TypeDefinition", "type"),
  MacroDeclaration: () => true,
  VariableDeclaration: (node, def) => {
    for (const b of node.getChildren("Binding")) {
      const v = b.getChild("VariableDefinition")?.getChild("Identifier")
      if (v) def(v, "variable")
      else patternNames(b.getChild("TupleExpression"), def)
    }
    return true
  },
  EnumCaseDeclaration: (node, def) => {
    for (const c of node.getChildren("EnumCase")) {
      const id = c.getChild("Identifier")
      if (id) def(id, "enum")
    }
    return true
  },
  // `func move(by step: Int)` calls the parameter `step` inside the body.
  Parameter: (node, def) => {
    let last: SyntaxNode | null = null
    for (let c = node.firstChild; c; c = c.nextSibling) {
      if (c.name == "ParameterName" || c.name == "Wildcard") last = c
    }
    if (last?.name == "ParameterName") def(last, "variable")
    return true
  },
  ClosureParameter: (node, def) => {
    const id = node.getChild("Identifier")
    if (id) def(id, "variable")
    return true
  },
  BindingPattern: (node, def) => {
    patternNames(node.firstChild?.nextSibling ?? null, def)
    return true
  }
}

const cache = new NodeWeakMap<Def[]>()

function getScope(doc: Text, node: SyntaxNode): Def[] {
  const cached = cache.get(node)
  if (cached) return cached
  const defs: Def[] = []
  const def = (n: SyntaxNode, type: string) => {
    let label = doc.sliceString(n.from, n.to)
    if (label.startsWith("`")) label = label.slice(1, -1)
    defs.push({label, type, from: n.from})
  }

  // A `for` binds the names before its `in`, which are a plain expression.
  if (node.name == "ForStatement") {
    for (let c = node.firstChild; c && c.name != "in"; c = c.nextSibling) {
      if (c.name == "BindingPattern") gather.BindingPattern(c, def)
      else if (c.name != "for" && c.name != "case") patternNames(c, def)
    }
  }
  // `catch` without a pattern binds `error`, and accessors bind `newValue`
  // and `oldValue` unless they name their own.
  if (node.name == "CatchClause" && node.getChild("Block")?.prevSibling?.name == "catch")
    defs.push({label: "error", type: "variable", from: node.from})
  // The grammar reads `set { }` and `didSet { }` with bodies as a name with a
  // trailing closure, so a closure behind one of those words gets the same.
  if (node.name == "ClosureExpression" && node.parent?.name == "TrailingClosure") {
    const callee = node.parent.parent?.firstChild
    const word = callee?.name == "Identifier" ? doc.sliceString(callee.from, callee.to) : ""
    if (word == "set" || word == "willSet") defs.push({label: "newValue", type: "variable", from: node.from})
    else if (word == "didSet") defs.push({label: "oldValue", type: "variable", from: node.from})
  }
  if (node.name == "Accessor") {
    const param = node.getChild("Identifier")
    let word = ""
    for (let c = node.firstChild; c; c = c.nextSibling)
      if (/^(get|set|willSet|didSet)$/.test(c.name)) word = c.name
    if (param) def(param, "variable")
    else if (word == "set" || word == "willSet") defs.push({label: "newValue", type: "variable", from: node.from})
    else if (word == "didSet") defs.push({label: "oldValue", type: "variable", from: node.from})
  }

  let top = true
  node.cursor(IterMode.IncludeAnonymous).iterate(n => {
    if (top) {
      top = false
      return
    }
    if (n.name) {
      const g = gather[n.name]
      if (g && g(n.node, def)) return false
      if (ScopeNodes.has(n.name)) return false
    } else if (n.to - n.from > 8192) {
      // Allow caching for bigger internal nodes.
      for (const d of getScope(doc, n.node)) defs.push(d)
      return false
    }
  })
  cache.set(node, defs)
  return defs
}

const Identifier = /^[\w$\xa1-￿][\w$\d\xa1-￿]*$/

/// Completes the names declared in the file that are in scope at the cursor:
/// functions, types, variables, parameters, pattern bindings and enum cases.
export const localCompletionSource: CompletionSource = (context: CompletionContext): CompletionResult | null => {
  const inner = syntaxTree(context.state).resolveInner(context.pos, -1)
  if (dontCompleteInner.has(inner.name) || (inner.parent && dontCompleteInner.has(inner.parent.name) && inner.name == "Identifier"))
    return null
  const isWord = inner.name == "Identifier" ||
    (inner.to - inner.from < 20 && Identifier.test(context.state.sliceDoc(inner.from, inner.to)))
  if (!isWord && !context.explicit) return null
  const from = isWord ? inner.from : context.pos
  const seen = new Set<string>()
  const options: Completion[] = []
  for (let pos: SyntaxNode | null = inner; pos; pos = pos.parent) {
    if (!ScopeNodes.has(pos.name)) continue
    for (const d of getScope(context.state.doc, pos)) {
      if (ordered.has(pos.name) && d.from >= from) continue
      // The word being typed is not a suggestion for itself.
      if (d.from == from) continue
      if (seen.has(d.label)) continue
      seen.add(d.label)
      options.push({label: d.label, type: d.type})
    }
  }
  return {options, from, validFor: Identifier}
}
