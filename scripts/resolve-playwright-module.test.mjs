import assert from "node:assert/strict";
import test from "node:test";

import { resolvePlaywrightModule } from "./smoke/resolve-playwright-module.mjs";

function fakeResolver(resolutions, calls) {
  return (specifier) => {
    calls.push(specifier);
    if (resolutions.has(specifier)) return resolutions.get(specifier);
    throw Object.assign(new Error(`Cannot resolve ${specifier}`), {
      code: "MODULE_NOT_FOUND",
    });
  };
}

test("explicit override wins without consulting other locations", () => {
  const calls = [];
  const resolved = resolvePlaywrightModule({
    execPath: "/runtime/bin/node",
    globalPaths: ["/global/modules"],
    moduleOverride: "/custom/playwright",
    resolveModule: fakeResolver(
      new Map([["/custom/playwright", "/custom/playwright/index.js"]]),
      calls,
    ),
  });

  assert.equal(resolved, "/custom/playwright/index.js");
  assert.deepEqual(calls, ["/custom/playwright"]);
});

test("an invalid explicit override fails with actionable guidance", () => {
  assert.throws(
    () =>
      resolvePlaywrightModule({
        moduleOverride: "/missing/playwright",
        resolveModule: fakeResolver(new Map(), []),
      }),
    (error) => {
      assert.match(error.message, /PLAYWRIGHT_MODULE_PATH/);
      assert.match(error.message, /package directory or entry file/);
      return true;
    },
  );
});

test("normal project package resolution precedes fallbacks", () => {
  const calls = [];
  const resolved = resolvePlaywrightModule({
    execPath: "/runtime/bin/node",
    globalPaths: ["/global/modules"],
    moduleOverride: "",
    resolveModule: fakeResolver(
      new Map([["playwright", "/project/node_modules/playwright/index.js"]]),
      calls,
    ),
  });

  assert.equal(resolved, "/project/node_modules/playwright/index.js");
  assert.deepEqual(calls, ["playwright"]);
});

test("runtime-relative and global fallbacks are ordered and bounded", () => {
  const calls = [];
  const resolved = resolvePlaywrightModule({
    execPath: "/opt/homebrew/Cellar/node/26.0.0/bin/node",
    globalPaths: [
      "/global/one",
      "/global/two",
      "/global/three",
      "/global/four",
      "/global/ignored",
    ],
    moduleOverride: "",
    resolveModule: fakeResolver(
      new Map([
        ["/global/two/playwright", "/global/two/playwright/index.js"],
      ]),
      calls,
    ),
  });

  assert.equal(resolved, "/global/two/playwright/index.js");
  assert.deepEqual(calls, [
    "playwright",
    "/opt/homebrew/Cellar/node/26.0.0/node_modules/playwright",
    "/opt/homebrew/Cellar/node/26.0.0/lib/node_modules/playwright",
    "/opt/homebrew/lib/node_modules/playwright",
    "/global/one/playwright",
    "/global/two/playwright",
  ]);
  assert.ok(!calls.some((specifier) => specifier.includes("ignored")));
});

test("resolution failure reports every bounded fallback", () => {
  assert.throws(
    () =>
      resolvePlaywrightModule({
        execPath: "/runtime/bin/node",
        globalPaths: ["/global/modules"],
        moduleOverride: "",
        resolveModule: fakeResolver(new Map(), []),
      }),
    (error) => {
      assert.match(error.message, /PLAYWRIGHT_MODULE_PATH/);
      assert.match(error.message, /\/runtime\/node_modules\/playwright/);
      assert.match(error.message, /\/global\/modules\/playwright/);
      return true;
    },
  );
});
