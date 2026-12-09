import test from 'node:test';
import assert from 'node:assert';
import { readFile } from 'node:fs/promises';

test('UI: input is clearly token mint address, not wallet, no connect needed', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<label for="mint">Token mint address \(bukan wallet address\)<\/label>/);
  assert.match(html, /Paste alamat mint token Solana di sini — bukan alamat wallet/);
  assert.match(html, /No wallet connect needed \/ tidak perlu connect wallet/);
  assert.match(html, /placeholder="Paste token mint address…"/);
  assert.doesNotMatch(html, /Check your risk wallet address/i);
});

test('UI presets: Wrapped SOL primary healthy, USDC labelled active authority', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const sol = html.indexOf('data-preset="sol"');
  const usdc = html.indexOf('data-preset="usdc"');
  assert.ok(sol > -1 && usdc > sol, 'SOL preset must come before USDC');
  assert.match(html, /✅ Healthy: Wrapped SOL/);
  assert.match(html, /⚠️ USDC: regulated \/ active authority/);
  assert.doesNotMatch(html, /Healthy: USDC/);
});
