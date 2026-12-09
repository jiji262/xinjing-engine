const { test } = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../frontend/engine.js');

function score(scoring, values, options = {}) {
  const dimensions = Object.keys(values).map(key => ({ key, name: key }));
  const questions = dimensions.map(({ key }, id) => ({ id, dim: key }));
  const answers = Object.fromEntries(questions.map(q => [q.id, values[q.dim]]));
  return window.XinjingEngine.computeResult({ scoring, dimensions, profiles: {}, ...options }, questions, answers);
}

const cases = [
  ['dimensions_radar', { a: -2, b: 1 }, {}, 'topKey', 'b'],
  ['index_radar', { a: -2, b: 2 }, {}, 'indexPct', 50],
  ['coord_map', { x: 2, y: -2 }, { points: [{ id: 'far', x: 0, y: 100 }, { id: 'near', x: 100, y: 0 }] }, 'bestId', 'near'],
  ['dual_compare', { l: -1, r: 1 }, { pairs: [{ leftKey: 'l', rightKey: 'r' }] }, 'avgL', 25],
  ['level10', { a: 1 }, {}, 'level', 8],
  ['quadrant2d', { AV: -1, AX: 1 }, {}, 'quadKey', 'anxious'],
  ['enneagram', { 1: 2, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 1 }, {}, 'wingCode', '1w9'],
  ['holland', { R: 1, I: 2, A: 0, S: -2, E: -1, C: -2 }, {}, 'code', 'IRA'],
  ['bipolar_16', { a: 1, b: -1, c: 2, d: -2 }, {
    dimensions: ['EI', 'NS', 'TF', 'JP'].map(([left, right], i) => ({ key: 'abcd'[i], left, right })),
  }, 'rawCode', 'ESTP'],
  ['mental_age', { a: 1, b: 1 }, {}, 'mentalAge', 41],
  ['clinical_sum', { a: 1, b: 3 }, { scaleType: 'freq4' }, 'rawScore', 4],
  ['archetype_match', { a: 2, b: -2 }, { archetypes: [
    { id: 'far', vec: { a: 0, b: 100 } }, { id: 'near', vec: { a: 100, b: 0 } },
  ] }, 'bestId', 'near'],
];
for (const [model, values, options, field, expected] of cases) {
  test(model, () => assert.equal(score(model, values, options)[field], expected));
}

for (const [blind, expected] of [[-2, 56], [0, 50], [2, 44]]) {
  test('jung8 盲点作答 ' + blind, () => {
    const values = { Ti: 0, Ne: 0, Si: 0, Fe: 0, Se: blind, Ni: 0, Te: 0, Fi: 0 };
    const types = { INTP: { stack: ['Ti', 'Ne', 'Si', 'Fe'] } };
    assert.equal(score('jung8', values, { types }).topTypes[0].fit, expected);
  });
}
