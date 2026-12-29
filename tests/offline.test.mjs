// 外部と通信しないことの確認。家計簿アプリと同じ場所に置くので、通信できると家計簿の記録まで外に出せてしまう
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const docs = new URL('../docs/', import.meta.url),
  files = readdirSync(docs, { recursive: true }).filter((f) => /\.(html|js|css|webmanifest|json|svg)$/.test(f)),
  read = (f) => readFileSync(new URL(f, docs), 'utf8');
test('画面のファイルをすべて調べている', () => ['index.html', 'sw.js', 'style.css', 'js/app.js', 'js/store.js'].forEach((f) => assert.ok(files.includes(f), f)));
test('CSPで外部通信を禁じている', () => {
  for (const f of files.filter((x) => x.endsWith('.html'))) {
    const csp = read(f).match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/)?.[1];
    assert.equal(csp, "default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'", f);
    assert.ok(read(f).indexOf('Content-Security-Policy') < read(f).search(/<link|<script/), 'CSPは読み込みより前に置く');
  }
});
test('外部のアドレスを書いていない', () => files.forEach((f) => assert.doesNotMatch(read(f), /\b(?:https?|wss?):|["'`(]\s*\/\/[\w$]/i, f)));
test('通信や、CSPで防げない画面の移動を使っていない', () => {
  const ban = /\bfetch\b|XMLHttpRequest|WebSocket|WebTransport|EventSource|sendBeacon|RTCPeerConnection|importScripts|\bimport\s*\(|\beval\b|new Function|window\.open|location\s*=|location\.(?:href|assign|replace)|<iframe|<form|http-equiv="refresh/i;
  files.filter((f) => f !== 'sw.js').forEach((f) => assert.doesNotMatch(read(f), ban, f));
});
test('sw.js の通信は、同じ場所のファイルの読み込みだけ', () => {
  const s = read('sw.js');
  assert.match(s, /url\.origin !== location\.origin\) return;/);
  assert.equal(s.match(/\bfetch\(/g).length, 1);
  assert.match(s, /fetch\(e\.request\)/);
});
