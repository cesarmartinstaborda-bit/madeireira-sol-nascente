#!/usr/bin/env node
// Testes de integração da restauração contra o emulador oficial do Firestore.
// Nunca usa o projeto real: o ID começa com "demo-", que só existe no emulador, e os
// testes abortam sem FIRESTORE_EMULATOR_HOST. Não instala nem baixa nada.
//
// Uso:
//   npm run test:emulator
//     Sobe o JAR do emulador já baixado (~/.cache/firebase/emulators ou FIRESTORE_EMULATOR_JAR)
//     em 127.0.0.1:18081, roda os testes e encerra o emulador.
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:PORTA npm run test:emulator
//     Usa um emulador já iniciado (por exemplo pelo Firebase CLI com um projeto "demo-").
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROJECT_ID = process.env.FIRESTORE_EMULATOR_PROJECT_ID || 'demo-madeireira-restauracao';
const HOST = '127.0.0.1';
const PORT = Number(process.env.FIRESTORE_EMULATOR_PORT || 18081);
const START_TIMEOUT_MS = 90_000;

const HOW_TO = `
Para rodar estes testes é preciso:
  1. Java 21 ou mais novo no PATH (Fedora: sudo dnf install java-21-openjdk-headless).
  2. O emulador do Firestore, de um destes jeitos:
     a. O arquivo cloud-firestore-emulator-v*.jar em ~/.cache/firebase/emulators
        (baixado pelo Firebase CLI com: firebase setup:emulators:firestore),
        ou o caminho dele em FIRESTORE_EMULATOR_JAR; ou
     b. Um emulador já iniciado com projeto "demo-", por exemplo:
        firebase emulators:start --only firestore --project ${PROJECT_ID}
        e então: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run test:emulator
Depois: npm run test:emulator`;

function fail(message) {
  console.error(`\n[test:emulator] ${message}\n${HOW_TO}\n`);
  process.exit(1);
}

/** Processos filhos ainda vivos; encerrados em qualquer saída deste script. */
const children = new Set();
function track(child) {
  children.add(child);
  child.on('exit', () => children.delete(child));
  return child;
}
function stopChildren() {
  for (const child of children) child.kill('SIGTERM');
}
process.on('exit', stopChildren);
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
  process.on(signal, () => { stopChildren(); process.exit(code); });
}

function runTests(emulatorHost) {
  if (!PROJECT_ID.startsWith('demo-')) fail(`O ID de projeto "${PROJECT_ID}" não começa com "demo-".`);
  const tests = track(spawn('npx', ['vitest', 'run', '--config', 'config/vitest.emulator.config.ts'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, FIRESTORE_EMULATOR_HOST: emulatorHost, FIRESTORE_EMULATOR_PROJECT_ID: PROJECT_ID },
  }));
  return new Promise((resolve) => {
    tests.once('error', () => resolve(1));
    tests.once('exit', (code) => resolve(code ?? 1));
  });
}

function findJar() {
  const explicit = process.env.FIRESTORE_EMULATOR_JAR;
  if (explicit) return existsSync(explicit) ? explicit : null;
  const dir = path.join(homedir(), '.cache', 'firebase', 'emulators');
  if (!existsSync(dir)) return null;
  const jars = readdirSync(dir)
    .filter((name) => /^cloud-firestore-emulator-v[\d.]+\.jar$/.test(name))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return jars.length ? path.join(dir, jars[jars.length - 1]) : null;
}

function portIsOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: HOST, port });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}

async function main() {
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    console.log(`[test:emulator] Usando o emulador já iniciado em ${process.env.FIRESTORE_EMULATOR_HOST}.`);
    process.exit(await runTests(process.env.FIRESTORE_EMULATOR_HOST));
  }

  const java = spawnSync('java', ['-version'], { encoding: 'utf8' });
  if (java.error || java.status !== 0) fail('Java não encontrado no PATH.');
  const jar = findJar();
  if (!jar) fail('Arquivo do emulador do Firestore (cloud-firestore-emulator-v*.jar) não encontrado.');
  if (await portIsOpen(PORT)) {
    fail(`A porta ${HOST}:${PORT} já está em uso. Libere a porta ou defina FIRESTORE_EMULATOR_PORT.`);
  }

  console.log(`[test:emulator] Iniciando ${path.basename(jar)} em ${HOST}:${PORT} (projeto ${PROJECT_ID}).`);
  const emulator = track(spawn('java', ['-jar', jar, '--host', HOST, '--port', String(PORT), '--project_id', PROJECT_ID], {
    stdio: ['ignore', 'pipe', 'pipe'],
  }));
  let log = '';
  emulator.stdout.on('data', (chunk) => { log += chunk; });
  emulator.stderr.on('data', (chunk) => { log += chunk; });
  let exited = false;
  emulator.on('exit', () => { exited = true; });
  const stop = () => { if (!exited) emulator.kill('SIGTERM'); };

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (!(await portIsOpen(PORT))) {
    if (exited) fail(`O emulador encerrou antes de abrir a porta.\n${log.slice(-2000)}`);
    if (Date.now() > deadline) { stop(); fail(`O emulador não abriu a porta em ${START_TIMEOUT_MS / 1000} s.\n${log.slice(-2000)}`); }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  const status = await runTests(`${HOST}:${PORT}`);
  stop();
  await new Promise((resolve) => (exited ? resolve() : emulator.once('exit', resolve)));
  process.exit(status);
}

main().catch((error) => {
  stopChildren();
  console.error('[test:emulator] Falha inesperada:', error);
  process.exit(1);
});
