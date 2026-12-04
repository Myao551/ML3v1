const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const publicDir = path.join(root, 'public');
const read = filename => readFileSync(path.join(root, filename), 'utf8');

function replaceSection(text, startMarker, endMarker, replacement) {
  const start = text.indexOf(startMarker);
  const end = text.indexOf(endMarker, start + startMarker.length);
  if (start === -1 || end === -1) throw new Error('网页模板标记缺失，请检查点对点版本的打包入口。');
  return text.slice(0, start) + replacement + text.slice(end);
}

const assets = new Map();

function embedAssets(text) {
  return text.replace(/assets\/(?:icons\/[a-z-]+\.svg|courtyard\.webp)/g, filename => {
    if (!assets.has(filename)) {
      const type = filename.endsWith('.svg') ? 'image/svg+xml' : 'image/webp';
      const data = readFileSync(path.join(publicDir, filename)).toString('base64');
      assets.set(filename, `data:${type};base64,${data}`);
    }
    return assets.get(filename);
  });
}

async function build() {
  const { outputFiles } = await esbuild.build({
    entryPoints: [path.join(root, 'src/peer/lobby.cjs')],
    platform: 'browser',
    format: 'iife',
    bundle: true,
    write: false,
    target: ['es2022']
  });
  const lobby = read('src/peer/lobby.html');
  const styles = embedAssets(read('public/style.css') + '\n' + read('src/peer/lobby.css'));
  const scripts = `<script>\n${outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}\n</script>
  <script type="module">\n${embedAssets(read('public/game.js')).replace(/<\/script/gi, '<\\/script')}\n</script>\n`;
  const template = read('public/index.html');
  const skin = replaceSection(template, '    <div id="loading-screen"', '    <!-- 规则弹窗 -->', lobby);
  const body = replaceSection(skin, '  <script src="/socket.io/socket.io.js"', '</body>', `  ${scripts}`);
  const html = embedAssets(body).replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${styles}\n</style>`);
  const licenses = read('LICENSE') + '\n' + read('public/assets/icons/LICENSE');
  const destination = path.join(root, 'dist');
  mkdirSync(destination, { recursive: true });
  writeFileSync(path.join(destination, 'sanda1-peer.html'), `<!--\n${licenses}\n-->\n${html}`);
  console.log('已生成 dist/sanda1-peer.html');
}

build().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
