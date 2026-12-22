import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CRUCE } from '../shared/missions/cruce.ts';
import { playOut, STYLES } from './bot.ts';

test('la misión 1 ni se gana ni se pierde siempre, y pensar compensa', () => {
  const N = 100, rate = Object.fromEntries(Object.entries(STYLES).map(([name, style]) =>
    [name, Array.from({ length: N }, (_, i) => playOut(CRUCE, i + 1, style)).filter(b => b.s.status === 'won').length / N]));
  const text = JSON.stringify(rate);
  assert.ok(rate.prudente > 0.7 && rate.prudente < 1, text);
  assert.ok(rate.tiros > 0.5 && rate.tiros < 0.95, text);
  assert.ok(rate.corriendo < 0.3, text);
});
