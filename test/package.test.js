"use strict";

// Checks package.json and the ESM files that build-esm.mjs generates.

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
const pkg = JSON.parse(read("package.json"));
const coreKey = Symbol.for("SuperTimeout-JS");
const extrasKey = Symbol.for("SuperTimeout-JS extras");
const sharedKey = Symbol.for("SuperTimeout-JS shared pause");

// Each new `copy` text loads the module again, as a separate copy. An add-on always gets the core
// that its own import names, so `extras` copies share the first core.
const importFile = (file, copy = "") => import(pathToFileURL(path.join(root, file)).href + (copy && "?copy=" + copy));

async function withWarnings(fn) {
  const original = console.warn;
  const warnings = [];
  console.warn = (message) => warnings.push(message);
  try {
    await fn();
  } finally {
    console.warn = original;
  }
  return warnings;
}

test("the generated files are current (if not, run: node build-esm.mjs)", async () => {
  const { buildAll } = await importFile("build-esm.mjs");
  const built = buildAll(read);
  assert.deepEqual(Object.keys(built), ["supertimeout.mjs", "supertimeout-extras.mjs", "supertimeout.d.mts", "supertimeout-extras.d.mts"]);
  for (const [file, text] of Object.entries(built)) {
    assert.ok(text === read(file), file + " is out of date; run: node build-esm.mjs");
  }
  // Sources checked out with Windows line endings give the same result.
  assert.deepEqual(buildAll((file) => read(file).replace(/\n/g, "\r\n")), built);
});

test("the generator stops instead of writing a wrong file", async () => {
  const { buildAll } = await importFile("build-esm.mjs");
  const buildWith = (file, change) => () => buildAll((name) => {
    const source = read(name);
    if (name !== file) {
      return source;
    }
    const changed = change(source);
    assert.notEqual(changed, source, "the change found nothing to change");
    return changed;
  });
  const core = "supertimeout.js";
  const extras = "supertimeout-extras.js";
  const startGuard = "  // build-esm: start load guard\n";
  const endGuard = "  // build-esm: end load guard\n";
  const cases = [
    [core, (s) => s.replace(startGuard, ""), /must have these markers/],
    [core, (s) => s.replace(endGuard, ""), /must have these markers/],
    [core, (s) => s.replace(startGuard, startGuard + startGuard), /must have these markers/],
    [core, (s) => s.replace(startGuard, "#").replace(endGuard, startGuard).replace("#", endGuard), /must have these markers/],
    [core, (s) => s.replace("start globals", "start globls"), /must have these markers/],
    [extras, (s) => s.replace("// build-esm: start core hook", ""), /must have these markers/],
    // New code inside a section would be missing from the ESM file.
    [core, (s) => s.replace(endGuard, "  prepare();\n" + endGuard), /unexpected line in the section "load guard": prepare\(\);/],
    [core, (s) => s.replace("  global.SuperInterval = SuperInterval;", "  global.SuperInterval = Other;"), /unexpected line in the section "globals"/],
    [core, (s) => s.replace("  global.SuperInterval = SuperInterval;", "  global.SuperTimeout = SuperTimeout;"), /each exported name once/],
    [extras, (s) => s.replace("    FrameLoop,\n", "    FrameLoop: Other,\n"), /unexpected line in the section "globals"/],
    [core, (s) => s.replace("(function (global) {", "(function (root) {"), /exactly once/],
    [core, (s) => s + "extra();\n", /must end with/],
    [core, (s) => s.replace("/*!", "/*"), /license comment/],
    // Code outside the sections that uses what only the script-tag file has.
    [core, (s) => s.replace("  const activeTimers", "  kLoaded;\n  const activeTimers"), /still has a part of the script-tag file/],
    ["supertimeout.d.ts", (s) => s + "declare const surprise: number;\n", /unexpected line: declare const surprise/],
    ["supertimeout.d.ts", (s) => s.replace("// Describes", "// describes"), /exactly once/],
    ["supertimeout-extras.d.ts", (s) => s + "interface Surprise {}\n", /must end with the namespace/],
  ];
  for (const [file, change, message] of cases) {
    assert.throws(buildWith(file, change), message);
  }
});

test("package.json, the sources, and the types have the same version", () => {
  for (const file of ["supertimeout.js", "supertimeout-extras.js", "supertimeout.mjs", "supertimeout-extras.mjs"]) {
    const source = read(file);
    assert.equal(source.match(/const VERSION = "([^"]*)";/)[1], pkg.version, file);
    assert.equal(source.match(/^ \* SuperTimeout(?:-JS|Extras) (\S+)$/m)[1], pkg.version, file + " header");
  }
  for (const file of ["supertimeout.d.ts", "supertimeout-extras.d.ts", "supertimeout.d.mts", "supertimeout-extras.d.mts"]) {
    assert.equal(read(file).match(/^ \* Type definitions for \S+ (\S+)$/m)[1], pkg.version, file);
  }
});

test("every file that package.json names exists, and nothing can be published by accident", () => {
  const files = [pkg.main, pkg.types, pkg.jsdelivr, pkg.unpkg, ...pkg.typesVersions["*"].extras];
  for (const target of Object.values(pkg.exports)) {
    files.push(...(typeof target === "string" ? [target] : Object.values(target)));
  }
  for (const file of files) {
    assert.ok(fs.existsSync(path.join(root, file)), file);
  }
  assert.equal(pkg.private, true);
});

// The next tests share one process, so their order matters: this one must be the first to load the library.
test("importing exports the same names as the script-tag files, and adds one hidden global property", async () => {
  const before = Reflect.ownKeys(globalThis);
  const core = await import("supertimeout-js");
  const extras = await import("supertimeout-js/extras");
  assert.deepEqual(Reflect.ownKeys(globalThis).filter((key) => !before.includes(key)), [sharedKey]);
  assert.equal(Object.getOwnPropertyDescriptor(globalThis, sharedKey).enumerable, false);

  const page = vm.createContext({});
  const builtIn = vm.runInContext("Object.getOwnPropertyNames(globalThis)", page);
  vm.runInContext(read("supertimeout.js"), page);
  const globals = Object.getOwnPropertyNames(page).filter((name) => !builtIn.includes(name));
  assert.equal(globals.length, 11);
  assert.deepEqual(Object.keys(core), globals.sort());
  vm.runInContext(read("supertimeout-extras.js"), page);
  assert.deepEqual(Object.keys(extras), Object.keys(page.SuperTimeoutExtras).sort());
  assert.deepEqual(Object.keys(core.SuperTimeout), []); // the add-on's hook does not show
});

test("require() gives the same copy as import", async () => {
  // Node 22 can warn that this is experimental; that is a process warning, not an error.
  assert.equal(require("supertimeout-js").SuperTimeout, (await import("supertimeout-js")).SuperTimeout);
  assert.equal(require("supertimeout-js/extras").FrameLoop, (await import("supertimeout-js/extras")).FrameLoop);
});

test("an imported FrameLoop is a real super timer of the imported core", async (t) => {
  const { pauseAllSuperTimers, resumeAllSuperTimers, getActiveSuperTimerCount, SuperTimerGroup } = await importFile("supertimeout.mjs");
  const { FrameLoop } = await importFile("supertimeout-extras.mjs");
  const frames = new Map();
  let lastId = 0;
  globalThis.requestAnimationFrame = (fn) => (frames.set(++lastId, fn), lastId);
  globalThis.cancelAnimationFrame = (id) => frames.delete(id);
  t.after(() => {
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  const frame = () => {
    const due = [...frames.values()];
    frames.clear();
    due.forEach((fn) => fn(performance.now()));
  };
  let calls = 0;
  const loop = new FrameLoop(() => (calls += 1));
  assert.equal(new SuperTimerGroup().add(loop), true);
  frame();
  assert.deepEqual([calls, getActiveSuperTimerCount()], [1, 1]);
  pauseAllSuperTimers();
  frame();
  assert.deepEqual([calls, loop.status], [1, "paused"]);
  resumeAllSuperTimers();
  frame();
  assert.equal(calls, 2);
  loop.clear();
});

test("an imported copy warns about a 2.0.0 script or a script add-on that loaded first, and still loads", async (t) => {
  t.after(() => {
    delete globalThis[coreKey];
    delete globalThis[extrasKey];
  });
  const define = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true });
  define(coreKey, Object.freeze({ version: "2.0.0" }));
  define(extrasKey, Object.freeze({ version: "2.1.0" }));
  const warnings = await withWarnings(async () => {
    const core = await importFile("supertimeout.mjs", "after-2.0.0");
    const timer = new core.SuperTimeout(() => {}, 1000);
    assert.equal(timer.status, "running");
    timer.clear();
    assert.equal(typeof (await importFile("supertimeout-extras.mjs", "after-script")).FrameLoop, "function");
  });
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /cannot share pauseAllSuperTimers\(\) with the script of version 2\.0\.0/);
  assert.match(warnings[1], /SuperTimeoutExtras .* was imported, but the script of version 2\.1\.0 is also loaded/);
});

test("imported copies and a script-tag copy share the global pause, whichever loads first", async () => {
  const warnings = await withWarnings(async () => {
    const first = await importFile("supertimeout.mjs");
    vm.runInThisContext(read("supertimeout.js"));
    const last = await importFile("supertimeout.mjs", "after-script");
    const copies = [first, globalThis, last];
    assert.equal(new Set(copies.map((copy) => copy.SuperTimeout)).size, 3);
    const timers = copies.map((copy) => new copy.SuperTimeout(() => {}, 100000));
    for (const copy of copies) {
      assert.equal(copy.getActiveSuperTimerCount(), 3);
      copy.pauseAllSuperTimers();
      assert.deepEqual(timers.map((timer) => timer.status), ["paused", "paused", "paused"]);
      copy.resumeAllSuperTimers();
      assert.deepEqual(timers.map((timer) => timer.status), ["running", "running", "running"]);
    }
    timers.forEach((timer) => timer.clear());
  });
  assert.deepEqual(warnings, []);
});

// The other two test files load script-tag files. Here they run again on the code of the ESM files, with
// the import and export lines replaced by globals. These tests are about script loading, so they are left out;
// the tests above cover how the ESM files load.
const SCRIPT_ONLY_TESTS = [
  "loading the script twice keeps the first copy so pause-all still reaches every timer",
  "loading a different version second warns once and keeps the first copy",
  "the shared global pause is one hidden property, and a second script copy does not join it",
  "loading the add-on twice keeps the first copy, and warns only if the versions differ",
  "FrameLoop finds the core whichever file loads first, and says clearly when it cannot",
];

test("the code of the ESM files passes the script-tag files' tests", (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "supertimeout-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const asScript = (file, publish) => {
    const source = read(file);
    const code = source.replace(/^import \{ SuperTimeout \} .*\n/m, "const { SuperTimeout } = globalThis;\n").replace(/^export const \{[^}]*\} = library;\n/m, publish);
    assert.doesNotMatch(code, /^(import|export) /m);
    fs.writeFileSync(path.join(folder, file), "{\n" + code + "}\n");
    return path.join(folder, file);
  };
  const env = {
    ...process.env,
    SUPERTIMEOUT_CORE: asScript("supertimeout.mjs", `
      Object.assign(globalThis, library);
      const key = Symbol.for("SuperTimeout-" + "JS");
      if (!globalThis[key]) {
        Object.defineProperty(globalThis, key, { value: library.SuperTimeout[Symbol.for("SuperTimeout-JS internals")] });
      }
    `),
    SUPERTIMEOUT_EXTRAS: asScript("supertimeout-extras.mjs", "globalThis.SuperTimeoutExtras = Object.freeze(library);\n"),
  };
  delete env.NODE_TEST_CONTEXT; // set for this file by the outer test run
  const escape = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const { status, stdout, stderr } = spawnSync(process.execPath, [
    "--test",
    "--test-reporter=tap",
    ...SCRIPT_ONLY_TESTS.map((name) => "--test-skip-pattern=^" + escape(name) + "$"),
    path.join(__dirname, "supertimeout.test.js"),
    path.join(__dirname, "supertimeout-extras.test.js"),
  ], { env, encoding: "utf8" });
  assert.equal(status, 0, "the tests failed on the ESM code:\n" + stdout + stderr);
  const total = ["supertimeout.test.js", "supertimeout-extras.test.js"]
    .reduce((sum, file) => sum + fs.readFileSync(path.join(__dirname, file), "utf8").match(/^test\(/gm).length, 0);
  assert.equal(Number(stdout.match(/^# pass (\d+)$/m)[1]), total - SCRIPT_ONLY_TESTS.length);
});
