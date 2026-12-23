// Run as an unprivileged user in Fedora, with DISPLAY pointing at Xvfb.
// Uses a fresh profile and never signs in or changes the user's real database.
const { spawn } = require('node:child_process');
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const profile = mkdtempSync(join(tmpdir(), 'madeireira-rpm-smoke-'));
const app = spawn('/usr/bin/madeireira-sol-nascente', [
  `--user-data-dir=${profile}`, '--remote-debugging-port=9222',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
], { stdio: ['ignore', 'inherit', 'inherit'] });
let socket;
const deadline = setTimeout(() => { app.kill(); process.exit(1); }, 60000);
(async () => {
  let page;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (app.exitCode !== null) throw new Error(`Electron exited: ${app.exitCode}`);
    try {
      const pages = await (await fetch('http://127.0.0.1:9222/json/list')).json();
      page = pages.find(item => item.type === 'page' && item.url.startsWith('file:'));
      if (page) break;
    } catch { /* Wait for the debugger to start. */ }
    await delay(200);
  }
  assert.ok(page, 'Installed Electron window did not open');
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let nextId = 0;
  const pending = new Map();
  const exceptions = [];
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params);
    const request = pending.get(message.id);
    if (request) {
      pending.delete(message.id);
      if (message.error) request.reject(new Error(JSON.stringify(message.error)));
      else request.resolve(message.result);
    }
  };
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] });
  await send('Page.reload', { ignoreCache: true });
  let state;
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await send('Runtime.evaluate', {
      expression: `JSON.stringify({url:location.href,title:document.title,rootChildren:document.querySelector('#root')?.children.length,text:document.body.innerText,electron:window.electron?.isElectron,bridge:Object.keys(window.electron||{}),images:[...document.images].every(i=>i.complete&&i.naturalWidth>0)})`,
      returnByValue: true,
    });
    state = result.result.value && JSON.parse(result.result.value);
    if (state?.electron && state.rootChildren && state.text.includes('Painel Consolidado') && state.images) break;
    await delay(200);
  }
  assert.ok(state.url.includes('/opt/Madeireira%20Sol%20Nascente/resources/app.asar/dist/index.html'), state.url);
  assert.ok(state.rootChildren > 0, 'React did not render');
  assert.match(state.text, /Painel Consolidado/);
  // Perfil novo abre vazio: nenhum dado de exemplo pode aparecer como lançamento real.
  assert.match(state.text, /Nenhuma movimentação cadastrada/, 'Fresh profile must open empty');
  assert.equal(state.electron, true, 'Preload bridge did not load');
  assert.ok(state.bridge.includes('googleSignIn') && state.bridge.includes('googleRestoreSession'));
  assert.equal(state.images, true, 'An image failed to load');
  const runtime = await send('Runtime.evaluate', {
    expression: `JSON.stringify({userAgent:navigator.userAgent,nodeExposed:typeof require!=='undefined'||typeof process!=='undefined'})`,
    returnByValue: true,
  });
  state.runtime = JSON.parse(runtime.result.value);
  assert.match(state.runtime.userAgent, /Electron\/44\.13\.3\b/);
  assert.equal(state.runtime.nodeExposed, false, 'Node leaked into the renderer');
  const session = await send('Runtime.evaluate', {
    expression: 'window.electron.googleRestoreSession()',
    awaitPromise: true, returnByValue: true,
  });
  assert.equal(session.exceptionDetails, undefined, 'Session IPC failed');
  assert.equal(session.result.value, null, 'Fresh profile unexpectedly has a session');
  const navigation = [];
  async function visit(selector, label, expected, exact = false) {
    const result = await send('Runtime.evaluate', {
      expression: `(() => { const button = [...document.querySelectorAll(${JSON.stringify(selector + ' button')})].find(b => ${exact ? 'b.textContent.trim() === ' : 'b.textContent.includes('}${JSON.stringify(label)}${exact ? '' : ')'}); if (!button) return false; button.click(); return true; })()`,
      returnByValue: true,
    });
    assert.equal(result.result.value, true, `Missing navigation: ${label}`);
    let text;
    for (let attempt = 0; attempt < 30; attempt++) {
      // Abas e botões de ação da tela ficam na faixa superior (header), fora do <main>; os dois estão em .app-main.
      const content = await send('Runtime.evaluate', { expression: 'document.querySelector(".app-main").innerText', returnByValue: true });
      text = content.result.value;
      // Cartões e rótulos usam CSS em caixa alta: innerText devolve o texto já em maiúsculas.
      if (text.toLowerCase().includes(expected.toLowerCase())) break;
      await delay(100);
    }
    assert.ok(text.toLowerCase().includes(expected.toLowerCase()), `Screen did not update: ${label}`);
    navigation.push(label);
  }
  // React controls the inputs: set the value through the native setter and fire the event.
  async function fill(selector, value) {
    const result = await send('Runtime.evaluate', {
      expression: `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false;
        const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); return true; })()`,
      returnByValue: true,
    });
    assert.equal(result.result.value, true, `Missing field: ${selector}`);
  }
  async function evaluate(expression) {
    return (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  }
  await visit('aside', 'Klabin', 'Cargas abatidas');
  await visit('header', 'Depósitos (', 'Total depósitos');
  // Mão de Obra: logo abaixo de Klabin. O fluxo de lançamento depende do cadastro do produto Tora e do
  // cliente fixo; ele é conferido pelos testes automáticos (maoDeObraModule/maoDeObraHandlers), não aqui.
  assert.match(await evaluate(`[...document.querySelectorAll('aside button')].map(b => b.textContent).join('|')`), /Klabin[^|]*\|Mão de Obra/);
  assert.equal(await evaluate(`[...document.querySelectorAll('aside button')].some(b => b.textContent.includes('Pro Cabos'))`), false, 'Pro Cabos não existe mais');
  await visit('aside', 'Mão de Obra', 'A receber');
  await visit('header', 'Cadastro', 'Produto Tora', true);
  await visit('header', 'Lançamentos', 'Novo lançamento', true);
  await visit('header', 'Quitados (', 'Nenhum lançamento quitado');
  await visit('aside', 'Clientes & Produtos', 'Faturamento total');
  await visit('header', 'Produtos (', 'Novo Produto');
  await visit('aside', 'Gestão de Motoristas', 'Total de fretes');
  await visit('header', 'Quitados (', 'Nenhum frete quitado');
  await visit('header', 'Motoristas (', 'Cadastrar Motorista');
  await visit('aside', 'Configurações e Ajustes', 'Identidade visual da empresa');
  for (const [label, expected] of [
    ['Klabin', 'Preferências para novas cargas'], ['Fretes', 'Configurações e tarifas de frete'], ['Ciclos', 'Fechamento de ciclo'],
    ['Dados & backup', 'Criar backup agora'], ['Aplicativo', 'Informações do aplicativo'],
  ]) await visit('header', label, expected, true);
  // Google e Google Drive ficam escondidos (src/config/hiddenFeatures.ts): sem aba, sem cápsula e sem botão de login.
  assert.equal(await evaluate(`[...document.querySelectorAll('header button, aside button, main button')].some(b => /Google|Drive|Conectar|Entrar/.test(b.textContent))`), false, 'Google e Drive devem ficar escondidos');
  await visit('aside', 'Klabin', 'Cargas abatidas');
  await visit('aside', 'Clientes & Produtos', 'Faturamento total');
  await visit('aside', 'Painel Consolidado', 'Fechamento de competências');
  state.navigation = navigation;
  state.network = 'blocked';
  assert.deepEqual(exceptions, [], 'Renderer threw an exception');
  const screenshot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync('/tmp/madeireira-rpm-smoke.png', Buffer.from(screenshot.data, 'base64'));
  writeFileSync('/tmp/madeireira-rpm-smoke.json', JSON.stringify({ ...state, exceptions, sandboxDisabled: false }, null, 2));
  console.log('PASS: installed RPM navigates all modules and renders Dashboard, images and Electron preload without renderer exceptions or --no-sandbox.');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  socket?.close();
  app.kill();
  await delay(500);
  rmSync(profile, { recursive: true, force: true });
  clearTimeout(deadline);
});
