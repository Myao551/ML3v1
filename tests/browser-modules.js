const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Compile imports once, then instantiate fresh browser state for every DOM fixture.
// Native vm.SourceTextModule still needs an experimental flag in Node 24.
const scripts = new Map();
function loadBrowser(context, entry = 'game.js') {
  const modules = new Map();
  function load(filename) {
    if (modules.has(filename)) return modules.get(filename);
    if (!scripts.has(filename)) {
      const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
      });
      scripts.set(filename, new vm.Script(`(function(exports, require){${outputText}\n})`, { filename }));
    }
    const exports = {};
    modules.set(filename, exports);
    scripts.get(filename).runInContext(context)(exports, name => load(path.resolve(path.dirname(filename), name)));
    return exports;
  }
  load(path.resolve(__dirname, '../public', entry));
  return Object.assign({}, ...modules.values());
}

module.exports = { loadBrowser };
