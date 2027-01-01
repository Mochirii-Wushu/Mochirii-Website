import { readFileSync } from "node:fs";
import ts from "typescript";

// Next 16.5 shares strings and chunk arrays in a generated expression.
// Decode only the literal tables and known helpers, never execute build output.
export function parseClientReferences(source, route) {
  const key = JSON.stringify(route);
  const legacy = "globalThis.__RSC_MANIFEST[" + key + "] = ";
  const index = source.indexOf(legacy);
  if (index !== -1) return JSON.parse(source.slice(index + legacy.length, source.lastIndexOf(";")));

  const assignment = "(globalThis.__RSC_MANIFEST ??= {})[" + key + "] = m;";
  const fail = () => { throw new Error(route + " has an unsupported client-reference manifest."); };
  if (!source.includes(assignment)) fail();

  const file = ts.createSourceFile("manifest.js", source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  if (file.parseDiagnostics.length || file.statements.length !== 1) fail();
  const call = file.statements[0].expression;
  if (!ts.isCallExpression(call) || !ts.isParenthesizedExpression(call.expression)) fail();
  const fn = call.expression.expression;
  if (!ts.isArrowFunction(fn) || !ts.isBlock(fn.body)) fail();
  const values = new Map();

  function decode(node) {
    if (ts.isStringLiteral(node)) return node.text;
    if (ts.isNumericLiteral(node)) return Number(node.text);
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (ts.isArrayLiteralExpression(node)) return node.elements.map(decode);
    if (ts.isObjectLiteralExpression(node)) {
      return Object.fromEntries(node.properties.map((property) => {
        if (!ts.isPropertyAssignment(property) || !ts.isStringLiteral(property.name)) fail();
        return [property.name.text, decode(property.initializer)];
      }));
    }
    if (ts.isIdentifier(node) && values.has(node.text)) return values.get(node.text);
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const left = decode(node.left);
      const right = decode(node.right);
      if (typeof left === "string" && typeof right === "string") return left + right;
    }
    if (ts.isElementAccessExpression(node)) {
      const list = decode(node.expression);
      const position = decode(node.argumentExpression);
      if (Array.isArray(list) && Number.isSafeInteger(position) && position >= 0 && position < list.length) {
        return list[position];
      }
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const args = node.arguments.map(decode);
      if (node.expression.text === "r") {
        if (args.length % 2 !== 0 || !args.every(Number.isSafeInteger)) fail();
        const strings = values.get("s");
        const parts = [];
        for (let i = 0; i < args.length; i += 2) {
          const start = args[i];
          const end = start + args[i + 1];
          if (start < 0 || end < start || end > strings.length) fail();
          parts.push(...strings.slice(start, end));
        }
        return parts;
      }
      if (node.expression.text === "e" || node.expression.text === "n") {
        const [id, chunks, async = false] = args;
        if (!Array.isArray(chunks) || typeof async !== "boolean") fail();
        const entry = { id, name: "*", chunks, async };
        return node.expression.text === "e" ? entry : { "*": entry };
      }
    }
    return fail();
  }

  for (const statement of fn.body.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      const name = declaration.name.text;
      if (/^(p\d+|s|l|m)$/.test(name)) values.set(name, decode(declaration.initializer));
    }
  }
  const manifest = values.get("m");
  if (!manifest?.entryJSFiles || !manifest.entryCSSFiles || !manifest.clientModules) fail();
  return manifest;
}

export function readClientReferences(file, route) {
  return parseClientReferences(readFileSync(file, "utf8"), route);
}
