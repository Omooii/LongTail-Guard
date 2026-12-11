import test from 'node:test';
import assert from 'node:assert';
import { gateState, checkpointStates, GATE_CHECKPOINTS } from '../gate.js';
import { scoreToken } from '../guard.js';

test('gate: SIGN opens fully, orb through, cap carried from score', () => {
  const g = gateState({ decision: 'SIGN', risk: 14, capSol: 2, warnings: [] });
  assert.equal(g.door, 'open');
  assert.equal(g.orb, 'through');
  assert.equal(g.capSol, 2);
  assert.match(g.caption, /Gate open/);
});

test('gate: CAUTION half-opens with small cap', () => {
  const g = gateState({ decision: 'CAUTION', risk: 36, capSol: 0.25, warnings: [] });
  assert.equal(g.door, 'half');
  assert.equal(g.orb, 'slow');
  assert.equal(g.capSol, 0.25);
});

test('gate: BLOCK and unknown decisions fail closed, cap forced 0', () => {
  for (const d of ['BLOCK', 'MAYBE', undefined]) {
    const g = gateState({ decision: d, risk: 90, capSol: 2, warnings: [] });
    assert.equal(g.door, 'shut');
    assert.equal(g.orb, 'stopped');
    assert.equal(g.capSol, 0);
    assert.match(g.caption, /no receipt signed/);
  }
});

test('gate checkpoints: worst warning wins, unmatched is unknown not clear', () => {
  const states = checkpointStates([
    { level: 'info', code: 'mint-authority-none', title: 'No mint authority' },
    { level: 'high', code: 'freeze-authority', title: 'Freeze authority still active' },
    { level: 'medium', code: 'holder-concentration', title: 'Moderate holder concentration' },
    { level: 'info', code: 'sell-simulation', title: 'Sell simulation: route quoted' },
  ]);
  const byId = Object.fromEntries(states.map(s => [s.id, s]));
  assert.equal(byId.authority.status, 'blocked');
  assert.equal(byId.authority.detail, 'Freeze authority still active');
  assert.equal(byId.holders.status, 'caution');
  assert.equal(byId.exit.status, 'clear');
  assert.equal(byId.liquidity.status, 'unknown');
  assert.equal(states.length, GATE_CHECKPOINTS.length);
});

test('gate: real unknown-token score renders shut gate with blocked checkpoints', () => {
  const g = gateState(scoreToken({ known: false }));
  assert.equal(g.decision, 'BLOCK');
  assert.equal(g.door, 'shut');
  assert.equal(g.capSol, 0);
  const byId = Object.fromEntries(g.checkpoints.map(s => [s.id, s]));
  assert.equal(byId.media.status, 'blocked'); // unknown-token critical
  assert.equal(byId.authority.status, 'blocked'); // authority-unverified high
  assert.equal(byId.exit.status, 'blocked'); // honeypot-unverified high
});

test('gate QA regression: every preset mint passes validMint so presets reach the gate', async () => {
  const { PRESETS, validMint } = await import('../guard.js');
  for (const [name, p] of Object.entries(PRESETS)) assert.ok(validMint(p.mint), name + ' preset mint must be valid base58');
});
