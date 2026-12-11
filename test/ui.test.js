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
  assert.match(html, /⚠️ Caution: USDC \(active auth\)/);
  assert.match(html, /title="USDC: regulated \/ active authority — expected CAUTION"/);
  assert.doesNotMatch(html, /Healthy: USDC/);
});

test('UI polish: busy disables run+presets, receipt secondary actions side-by-side', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /if\(running\)return;running=true;setBusy\(true\);try\{/);
  assert.match(html, /\$\('run'\)\.disabled=b/);
  assert.match(html, /querySelectorAll\('\[data-preset\]'\)\.forEach\(x=>x\.disabled=b\)/);
  assert.match(html, /finally\{running=false;setBusy\(false\);\}/);
  assert.match(html, /button:disabled\{opacity:\.55;cursor:wait\}/);
  assert.match(html, /<button id="verify">Verify receipt signature<\/button><div class="receipt-actions"><button id="copyReceipt">Copy receipt JSON<\/button><button id="exportReceipt">Export receipt JSON<\/button><\/div>/);
  assert.match(html, /\.receipt-actions\{display:grid;grid-template-columns:1fr 1fr;gap:8px\}/);
  assert.match(html, /\.receipt-actions button\{background:#1e2a4d;color:#dbe4ff/);
});

test('UI Tail Gate: scene bound to real score, reduced-motion respected', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="tailGate" data-state="idle" data-door="shut"/);
  assert.match(html, /import \{gateState,GATE_CHECKPOINTS\} from '\.\/gate\.js'/);
  assert.match(html, /renderGate\(s,token\.symbol\)/);
  assert.match(html, /gateChecking\(presetDemo\?\.symbol\)/);
  assert.match(html, /@media \(prefers-reduced-motion:reduce\)/);
  assert.match(html, /button:focus-visible,input:focus-visible/);
  assert.match(html, /aria-live="polite"[^>]*>Gate shut/);
});
