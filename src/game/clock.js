/** @type {import('./types').Clock} */
const systemClock = {
  now: Date.now,
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: timer => { if (timer) clearTimeout(timer); }
};

module.exports = { systemClock };
