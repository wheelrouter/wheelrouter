import { readFile } from "node:fs/promises";

import ts from "typescript";

const surfacePaths = {
  compare: "src/routes/compare.tsx",
  detail: "src/routes/models/$provider/$model.tsx",
  directory: "src/routes/models.tsx",
  providerEndpoints: "src/components/model-provider-endpoints.tsx",
  quickStart: "src/components/model-quick-start.tsx",
} as const;

type SurfaceName = keyof typeof surfacePaths;

type Surface = Readonly<{
  name: SurfaceName;
  path: string;
  source: string;
  sourceFile: ts.SourceFile;
}>;

type Violation = Readonly<{
  column: number;
  line: number;
  message: string;
  path: string;
}>;

const violations: Violation[] = [];
const surfaces = await Promise.all(
  Object.entries(surfacePaths).map(async ([name, path]) => {
    const source = await readFile(
      new URL(`../${path}`, import.meta.url),
      "utf8",
    );
    return {
      name: name as SurfaceName,
      path,
      source,
      sourceFile: ts.createSourceFile(
        path,
        source,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      ),
    } satisfies Surface;
  }),
);

for (const surface of surfaces) {
  inspectBrandBoundary(surface);
}

requireInternalNavigation();

if (violations.length > 0) {
  console.error(
    `Model UI brand boundary failed with ${violations.length} violation${violations.length === 1 ? "" : "s"}:`,
  );
  for (const violation of violations) {
    console.error(
      `- ${violation.path}:${violation.line}:${violation.column} ${violation.message}`,
    );
  }
  process.exit(1);
}

console.log(
  "Model UI brand boundary passed: 5 surfaces, 0 competitor links/CTAs/attribution headers, 6 internal navigation requirements.",
);

function inspectBrandBoundary(surface: Surface) {
  visit(surface.sourceFile);

  function visit(node: ts.Node) {
    if (ts.isJsxAttribute(node)) {
      inspectLinkAttribute(surface, node);
    }

    if (isStringLikeNode(node)) {
      inspectUserFacingString(surface, node, node.text);
    }

    ts.forEachChild(node, visit);
  }
}

function inspectLinkAttribute(surface: Surface, attribute: ts.JsxAttribute) {
  const attributeName = attribute.name.getText(surface.sourceFile);
  if (attributeName !== "href" && attributeName !== "to") return;

  const target = readStaticJsxAttribute(attribute, surface.sourceFile);
  if (target && isCompetitorUrl(target)) {
    addViolation(
      surface,
      attribute,
      `clickable ${attributeName} must not target competitor URL ${JSON.stringify(target)}`,
    );
  }
}

function inspectUserFacingString(
  surface: Surface,
  node: ts.StringLiteralLike,
  value: string,
) {
  if (/\bofficial details\b/i.test(value)) {
    addViolation(
      surface,
      node,
      'user-facing "Official details" CTA is forbidden',
    );
  }

  const forbiddenHeader = findForbiddenAttributionHeader(value);
  if (forbiddenHeader) {
    addViolation(
      surface,
      node,
      `competitor app-attribution header ${JSON.stringify(forbiddenHeader)} is forbidden`,
    );
  }
}

function requireInternalNavigation() {
  const directory = getSurface("directory");
  const detail = getSurface("detail");
  const compare = getSurface("compare");
  const quickStart = getSurface("quickStart");

  requireJsxTarget(
    directory,
    "to",
    (target) => target === "/compare",
    "model directory must link to the internal /compare route",
  );
  requireDynamicJsxTarget(
    directory,
    "to",
    /(?:getModelPath\s*\(|["']\/models\/\$provider\/\$model["'])/,
    "model directory must link rows to internal model detail routes",
  );
  requireRouteDeclaration(
    detail,
    "/models/$provider/$model",
    "model detail route must remain an internal route",
  );
  requireJsxTarget(
    detail,
    "to",
    (target) => target === "/compare",
    "model detail must link to the internal /compare route",
  );
  requireDynamicJsxTarget(
    compare,
    "to",
    /(?:getModelPath\s*\(|["']\/models\/\$provider\/\$model["'])/,
    "compare cards must link to internal model detail routes",
  );
  requireJsxTarget(
    quickStart,
    "href",
    (target) => target === "/models",
    "Quick Start recovery must link back to the internal model directory",
  );
}

function requireJsxTarget(
  surface: Surface,
  attributeName: "href" | "to",
  predicate: (target: string) => boolean,
  message: string,
) {
  let found = false;
  visit(surface.sourceFile);

  if (!found) {
    addViolation(surface, surface.sourceFile, message);
  }

  function visit(node: ts.Node) {
    if (
      ts.isJsxAttribute(node) &&
      node.name.getText(surface.sourceFile) === attributeName
    ) {
      const target = readStaticJsxAttribute(node, surface.sourceFile);
      if (target && predicate(target)) found = true;
    }
    if (!found) ts.forEachChild(node, visit);
  }
}

function requireDynamicJsxTarget(
  surface: Surface,
  attributeName: "href" | "to",
  pattern: RegExp,
  message: string,
) {
  let found = false;
  visit(surface.sourceFile);

  if (!found) {
    addViolation(surface, surface.sourceFile, message);
  }

  function visit(node: ts.Node) {
    if (
      ts.isJsxAttribute(node) &&
      node.name.getText(surface.sourceFile) === attributeName &&
      pattern.test(node.initializer?.getText(surface.sourceFile) ?? "")
    ) {
      found = true;
    }
    if (!found) ts.forEachChild(node, visit);
  }
}

function requireRouteDeclaration(
  surface: Surface,
  route: string,
  message: string,
) {
  let found = false;
  visit(surface.sourceFile);

  if (!found) {
    addViolation(surface, surface.sourceFile, message);
  }

  function visit(node: ts.Node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "createFileRoute" &&
      node.arguments.some(
        (argument) => ts.isStringLiteral(argument) && argument.text === route,
      )
    ) {
      found = true;
    }
    if (!found) ts.forEachChild(node, visit);
  }
}

function readStaticJsxAttribute(
  attribute: ts.JsxAttribute,
  sourceFile: ts.SourceFile,
) {
  const initializer = attribute.initializer;
  if (!initializer) return null;
  if (ts.isStringLiteral(initializer)) return initializer.text;
  if (!ts.isJsxExpression(initializer) || !initializer.expression) return null;
  return readStaticString(initializer.expression, sourceFile);
}

function readStaticString(
  expression: ts.Expression,
  sourceFile: ts.SourceFile,
): string | null {
  if (
    ts.isStringLiteral(expression) ||
    ts.isNoSubstitutionTemplateLiteral(expression)
  ) {
    return expression.text;
  }

  if (
    ts.isBinaryExpression(expression) &&
    expression.operatorToken.kind === ts.SyntaxKind.PlusToken
  ) {
    const left = readStaticString(expression.left, sourceFile);
    const right = readStaticString(expression.right, sourceFile);
    return left === null || right === null ? null : left + right;
  }

  if (ts.isParenthesizedExpression(expression)) {
    return readStaticString(expression.expression, sourceFile);
  }

  if (ts.isAsExpression(expression) || ts.isSatisfiesExpression(expression)) {
    return readStaticString(expression.expression, sourceFile);
  }

  if (ts.isIdentifier(expression)) {
    const symbolName = expression.text;
    for (const statement of sourceFile.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (
          ts.isIdentifier(declaration.name) &&
          declaration.name.text === symbolName &&
          declaration.initializer
        ) {
          return readStaticString(declaration.initializer, sourceFile);
        }
      }
    }
  }

  return null;
}

function isStringLikeNode(node: ts.Node): node is ts.StringLiteralLike {
  return (
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isJsxText(node)
  );
}

function isCompetitorUrl(value: string) {
  try {
    const url = new URL(value, "https://gateway.invalid");
    return (
      url.hostname === "openrouter.ai" ||
      url.hostname.endsWith(".openrouter.ai")
    );
  } catch {
    return /(?:^|\/\/)(?:[^/]+\.)?openrouter\.ai(?:[/:?#]|$)/i.test(value);
  }
}

function findForbiddenAttributionHeader(value: string) {
  if (/\bx-openrouter-title\b/i.test(value)) return "X-OpenRouter-Title";
  if (/\bhttp-referer\b/i.test(value)) return "HTTP-Referer";
  return null;
}

function getSurface(name: SurfaceName) {
  const surface = surfaces.find((candidate) => candidate.name === name);
  if (!surface) throw new Error(`Missing configured surface ${name}`);
  return surface;
}

function addViolation(surface: Surface, node: ts.Node, message: string) {
  const start = node.getStart(surface.sourceFile, false);
  const position = surface.sourceFile.getLineAndCharacterOfPosition(start);
  violations.push({
    column: position.character + 1,
    line: position.line + 1,
    message,
    path: surface.path,
  });
}
