import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOpenApiDocument } from '../src/lib/openapi-contract.server.ts';

// Consume an actual Vitest JSON report; never infer execution from source names.
const root = fileURLToPath(new URL('..', import.meta.url));
const reportPath = process.argv[2];
if (!reportPath) throw new Error('Usage: node --import tsx scripts/build-test-catalog.mjs <vitest-json-report>');
const report = JSON.parse(await readFile(path.resolve(reportPath), 'utf8'));
if (!Array.isArray(report.testResults)) throw new Error('Expected a Vitest JSON report with testResults');
const sha = (value) => createHash('sha256').update(value).digest('hex');
const cell = (value) => String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
const outputDir = path.join(root, 'docs/testing');
await mkdir(outputDir, { recursive: true });
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', '--', 'src', 'scripts', 'drizzle', '.github/workflows', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'vite.config.ts', 'vite.cloudflare.config.ts', 'tsconfig.json', 'tsconfig.scripts.json'], { cwd: root }).toString().split('\0').filter(Boolean);
const hashes = [];
for (const file of [...new Set(files)].sort()) {
  try { hashes.push([file, sha(await readFile(path.join(root, file)))]); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
const manifest = {
  generatedAt: new Date().toISOString(),
  gitBase: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root }).toString().trim(),
  sourceFingerprint: sha(JSON.stringify(hashes)),
  fingerprintScope: 'Current src/scripts/drizzle/CI and listed package/build config files, including untracked files. Captured at catalog generation, not proof of deployed version. No env or local preview configuration.',
  sourceFiles: hashes.map(([file, sha256]) => ({ file, sha256 })),
  reportSha256: sha(await readFile(path.resolve(reportPath))),
  testStartTime: report.startTime ?? null,
};
const cases = [];
const occurrences = new Map();
for (const suite of report.testResults) {
  const file = path.relative(root, suite.name);
  if (file.startsWith('..')) throw new Error('Test report must belong to this workspace');
  for (const test of suite.assertionResults ?? []) {
    const title = test.fullName ?? [...(test.ancestorTitles ?? []), test.title].join(' ');
    const key = `${file}\0${title}`;
    const ordinal = (occurrences.get(key) ?? 0) + 1;
    occurrences.set(key, ordinal);
    cases.push({ id: `AUTO-${sha(`${key}\0${ordinal}`).slice(0, 14)}`, file, title, ordinal, status: test.status, durationMs: test.duration ?? null });
  }
}
const counts = Object.fromEntries([...new Set(cases.map((test) => test.status))].map((status) => [status, cases.filter((test) => test.status === status).length]));
if (cases.length !== report.numTotalTests) throw new Error('Expanded case count does not match Vitest report total');
if (new Set(cases.map((test) => test.id)).size !== cases.length) throw new Error('Duplicate test IDs');
await writeFile(path.join(outputDir, 'automated-test-cases.json'), JSON.stringify({ schemaVersion: 1, manifest, suiteCount: report.testResults.length, total: cases.length, counts, success: report.success, cases }, null, 2) + '\n');
const lines = ['# 自动化测试逐条执行台账', '', `生成时间：${manifest.generatedAt}。基点：\`${manifest.gitBase}\`。`, '', `共 ${report.testResults.length} 文件 / ${cases.length} 用例；状态：${JSON.stringify(counts)}。`, '', '来自实际 Vitest JSON 报告。不是浏览器端到端或线上认证；参数化测试逐条记录。测试实现给出具体输入和预期。源码哈希与报告摘要见同名 JSON；原始错误堆栈及运行配置不复制进文档。', '', '| ID | 文件 / 可执行用例名 | 状态 | 毫秒 |', '| --- | --- | --- | --- |'];
for (const test of cases) lines.push(`| ${test.id} | [${cell(test.file)}](../../${test.file}) · ${cell(test.title)} | ${test.status} | ${test.durationMs ?? '—'} |`);
await writeFile(path.join(outputDir, 'automated-test-cases.md'), lines.join('\n') + '\n');

const api = createOpenApiDocument('https://gateway.example.com');
const methods = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'];
const resolve = (schema) => schema?.$ref?.startsWith('#/') ? schema.$ref.slice(2).split('/').reduce((object, key) => object?.[key.replaceAll('~1', '/').replaceAll('~0', '~')], api) ?? schema : schema;
const describe = (input) => {
  const schema = resolve(input) ?? {};
  return Object.fromEntries(Object.entries(schema).filter(([key]) => ['type', 'format', 'enum', 'const', 'minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems', 'nullable', 'required', '$ref'].includes(key)));
};
const groups = {
  AUTH: '公共操作确认匿名可用；受保护操作依次无凭据、无效、过期、撤销、合法凭据；验证实际 HTTP 状态和零未授权副作用。',
  INPUT: '逐一遗漏 required 参数，空值/错误类型/上下界/非法枚举/重复参数/超大正文；合法边界成功，非法输入明确4xx，不派发或写入。',
  RESPONSE: '合法输入执行操作，对照响应状态/schema/content-type/分页/SSE终态；不以HTTP200单独判成功。',
  ERROR: '注入DB或受控上游超时/429/5xx，验证映射状态、请求ID、无密钥/SQL参数泄露；读操作检查无伪造成功数据。',
  ISOLATION: 'A用户/工作区创建资源，B读写删除同ID；应拒绝且A数据不变。公共数据另验证未混入个人或工作区字段。',
  STATE: '写操作比较前后DB、usage和ledger；只读操作确认不变；对异步操作核实合法状态转移、取消/失败后的恢复。',
  REPLAY: '相同请求串行及并发重放；声明幂等的操作仅一次副作用；非幂等操作各自正确计数计费并遵守原子限额。',
};
const operations = [];
for (const [route, item] of Object.entries(api.paths)) {
  for (const method of methods) {
    if (!item[method]) continue;
    const operation = item[method];
    const body = resolve(operation.requestBody);
    const media = Object.entries(body?.content ?? {}).map(([type, content]) => {
      const schema = resolve(content.schema) ?? {};
      return { type, schema: describe(content.schema), fields: Object.entries(schema.properties ?? {}).map(([name, field]) => ({ name, ...describe(field) })) };
    });
    operations.push({ id: `API-${sha(`${method} ${route}`).slice(0, 12)}`, method: method.toUpperCase(), path: route, operationId: operation.operationId ?? null, security: operation.security ?? api.security ?? [], parameters: [...(item.parameters ?? []), ...(operation.parameters ?? [])].map(resolve).map((parameter) => ({ name: parameter.name, in: parameter.in, required: parameter.required ?? false, schema: describe(parameter.schema) })), bodyRequired: body?.required ?? false, media, responseCodes: Object.keys(operation.responses ?? {}), groups: Object.entries(groups).map(([group, procedure]) => ({ group, procedure, status: 'not_run', evidence: null })) });
  }
}
await writeFile(path.join(outputDir, 'api-operation-test-matrix-current.json'), JSON.stringify({ schemaVersion: 1, generatedAt: manifest.generatedAt, sourceFingerprint: manifest.sourceFingerprint, openapi: api.openapi, pathCount: Object.keys(api.paths).length, operationCount: operations.length, designCaseCount: operations.length * Object.keys(groups).length, warning: 'Design inventory only. Passing source contracts or Vitest does not certify these operations end-to-end. Nested schemas and unions must be expanded from the referenced OpenAPI before execution.', operations }, null, 2) + '\n');
const apiLines = ['# 当前 API 操作测试设计台账', '', `当前定义：${Object.keys(api.paths).length} 路径 / ${operations.length} 操作 / ${operations.length * Object.keys(groups).length} 组设计。全部 not_run；没有把其他测试的通过结果映射成 API 验收通过。`, '', '同名 JSON 提供实际参数、必填字段、枚举/边界、响应码、鉴权定义。复杂嵌套结构须继续按 OpenAPI 展开；此表是完整操作索引，不宣称穷尽全部参数组合。', '', ...Object.entries(groups).map(([group, procedure]) => `- **${group}**：${procedure}`), '', '| ID | 操作 | 参数 / 正文字段 | 声明响应 | 七组状态 |', '| --- | --- | --- | --- | --- |'];
for (const operation of operations) apiLines.push(`| ${operation.id} | ${operation.method} ${cell(operation.path)} | ${cell([...operation.parameters.map((parameter) => `${parameter.in}:${parameter.name}${parameter.required ? '*' : ''}`), ...operation.media.flatMap((media) => media.fields.map((field) => `body:${field.name}`))].join(', ') || '见schema')} | ${operation.responseCodes.join(', ')} | not_run |`);
await writeFile(path.join(outputDir, 'api-operation-test-matrix-current.md'), apiLines.join('\n') + '\n');
console.log(JSON.stringify({ tests: cases.length, counts, apiPaths: Object.keys(api.paths).length, apiOperations: operations.length, designedApiGroups: operations.length * 7, sourceFingerprint: manifest.sourceFingerprint }, null, 2));
