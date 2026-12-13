const assert = require('assert');
const S = require('../js/chop-stretch.js');

const routine = { stages: [{ seconds: 10 }, { seconds: 20 }, { seconds: 30 }] };
const snapshot = {
  version: 1,
  stageCount: routine.stages.length,
  index: 0,
  running: true,
  deadlineMs: 10000,
  remaining: 10,
  skipped: false
};

const restored = S.playerRestore(routine, JSON.parse(JSON.stringify(snapshot)), 25000);
assert.deepStrictEqual(restored, {
  index: 1,
  running: true,
  remaining: 5,
  deadlineMs: 30000,
  skipped: false
});

const paused = S.playerRestore(routine, {
  ...snapshot,
  index: 1,
  running: false,
  remaining: 7.5,
  skipped: true
}, 50000);
assert.deepStrictEqual(paused, {
  index: 1,
  running: false,
  remaining: 7.5,
  deadlineMs: 57500,
  skipped: true
});

assert.strictEqual(S.playerRestore({ stages: [routine.stages[0]] }, snapshot, 25000), null);
console.log('Routine player persistence tests passed');
