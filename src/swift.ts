import {parser} from "./parser.js"
import {
  LRLanguage,
  LanguageSupport,
  indentNodeProp,
  foldNodeProp,
  foldInside,
  delimitedIndent,
  TreeIndentContext
} from "@codemirror/language"
import {styleTags, tags as t} from "@lezer/highlight"
import {completeFromList, CompletionSource} from "@codemirror/autocomplete"

// Swift puts a switch's cases at the indentation of the switch itself and
// indents only what follows the colon, which is the one place a brace does not
// mean one more unit.
const caseLabel = /^\s*(case\b|default\b|\})/

function switchIndent(context: TreeIndentContext) {
  const base = context.lineIndent(context.node.from)
  return caseLabel.test(context.textAfter) ? base : base + context.unit
}

const braced =
  "Block MemberBlock ClosureExpression AccessorBlock PrecedenceGroupDeclaration"

const bracketed = "Arguments ParameterClause TupleExpression TupleType TokenList"

export const swiftLanguage = LRLanguage.define({
  name: "swift",
  parser: parser.configure({
    props: [
      indentNodeProp.add({
        [braced]: delimitedIndent({closing: "}"}),
        SwitchStatement: switchIndent,
        SwitchCase: context => context.baseIndent + context.unit,
        [bracketed]: delimitedIndent({closing: ")"}),
        "ArrayExpression DictionaryExpression CaptureList": delimitedIndent({closing: "]"}),
        BlockComment: () => null
      }),
      foldNodeProp.add({
        [braced]: foldInside,
        "SwitchStatement MemberBlock": foldInside,
        [bracketed]: foldInside,
        "ArrayExpression DictionaryExpression": foldInside,
        "BlockComment DocComment": foldInside
      }),
      styleTags({
        "func var let class struct enum protocol extension init subscript operator precedencegroup import":
          t.definitionKeyword,
        "typealias associatedtype macro deinit actor": t.definitionKeyword,
        "if else guard switch case default for in while repeat do catch defer": t.controlKeyword,
        "return throw break continue fallthrough where": t.controlKeyword,
        "try await async throws rethrows": t.controlKeyword,
        "public private fileprivate internal open package static final lazy weak unowned": t.modifier,
        "override required convenience mutating nonmutating dynamic indirect optional": t.modifier,
        "infix prefix postfix nonisolated isolated borrowing consuming distributed": t.modifier,
        "some any each escaping autoclosure": t.modifier,
        "get set willSet didSet _read _modify unsafeAddress unsafeMutableAddress": t.modifier,
        "higherThan lowerThan associativity assignment": t.modifier,
        "self Self super": t.self,
        "is as inout Type Protocol dynamicType": t.operatorKeyword,
        Any: t.typeName,
        nil: t.null,
        Boolean: t.bool,
        Number: t.number,
        "String MultilineString ExtendedString": t.string,
        "StringStart StringEnd MultilineStringStart MultilineStringEnd": t.string,
        "StringContent MultilineStringContent": t.string,
        Escape: t.escape,
        InterpolationStart: t.special(t.brace),
        LineComment: t.lineComment,
        BlockComment: t.blockComment,
        DocComment: t.docComment,
        "Attribute UnknownAttribute": t.meta,
        "Attribute/Identifier TypeAttribute/Identifier": t.special(t.propertyName),
        "MacroName CompilerCondition": t.macroName,
        "#if #else #elseif #endif #available #unavailable": t.processingInstruction,
        "TypeIdentifier/Identifier": t.typeName,
        "TypeDefinition/Identifier": t.definition(t.typeName),
        "VariableDefinition/Identifier": t.definition(t.variableName),
        "FunctionName/Identifier": t.definition(t.function(t.variableName)),
        "ParameterName/Identifier ClosureParameter/Identifier": t.definition(t.variableName),
        "ArgumentLabel/Identifier Label/Identifier": t.labelName,
        "ClosureLabel ArgumentLabels": t.labelName,
        "PropertyName/Identifier": t.propertyName,
        "CallExpression/Identifier": t.function(t.variableName),
        "CallExpression/MemberExpression/PropertyName/Identifier": t.function(t.propertyName),
        "TrailingClosureExpression/MemberExpression/PropertyName/Identifier": t.function(t.propertyName),
        "EnumCase/Identifier": t.definition(t.propertyName),
        Identifier: t.variableName,
        ImplicitParameter: t.special(t.variableName),
        Wildcard: t.atom,
        AssignOp: t.definitionOperator,
        "InfixOp PrefixOp PostfixOp RangeOp AmpPrefix": t.operator,
        "PostfixBang PostfixQuestion TernaryQuestion": t.operator,
        Arrow: t.typeOperator,
        "TypeArgsStart TypeArgsEnd": t.angleBracket,
        "( )": t.paren,
        "[ ]": t.squareBracket,
        "{ } ClosureBrace": t.brace,
        "\\\\": t.escape,
        ".": t.derefOperator,
        ", ;": t.separator,
        ":": t.punctuation,
        "@": t.meta
      })
    ]
  }),
  languageData: {
    commentTokens: {line: "//", block: {open: "/*", close: "*/"}},
    closeBrackets: {brackets: ["(", "[", "{", '"', "'"]},
    indentOnInput: /^\s*(\}|\)|\]|case\s|default:)$/
  }
})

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
  "CustomStringConvertible", "AnyObject", "Void", "Never", "Task", "Actor", "Sendable"
].map(label => ({label, type: "type"}))

const functions = [
  "print", "abs", "min", "max", "zip", "stride", "map", "filter", "reduce", "sorted",
  "compactMap", "flatMap", "forEach", "assert", "precondition", "fatalError", "swap",
  "type", "readLine", "dump", "withUnsafePointer", "sequence", "repeatElement"
].map(label => ({label, type: "function"}))

/// Autocompletion for Swift's keywords and the parts of the standard library
/// that are used often enough to be worth proposing.
export const swiftCompletion: CompletionSource = completeFromList([...keywords, ...types, ...functions])

/// Swift language support, with completion for keywords and the standard
/// library.
export function swift() {
  return new LanguageSupport(swiftLanguage, [swiftLanguage.data.of({autocomplete: swiftCompletion})])
}

export {parser}
