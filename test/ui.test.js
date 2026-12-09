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
