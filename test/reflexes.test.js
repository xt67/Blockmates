'use strict'

// Regression test for the live death on 8 December 2026: Alex fled a skeleton at 4 health, the
// executor resumed the interrupted attack, the reflex fled again, and this repeated until he died.

const test = require('node:test')
const assert = require('node:assert')
const { Vec3 } = require('vec3')
const { Executor } = require('../src/body/executor')
const { startReflexes } = require('../src/body/reflexes')
const { fakeBot, until, wait } = require('./helpers')

test('fleeing at low health holds the fight instead of restarting it', async () => {
  const bot = fakeBot()
  bot.health = 4
  const skeleton = { id: 9, name: 'skeleton', type: 'hostile', position: new Vec3(3, 64, 0), isValid: true }
  bot.nearestEntity = (pred) => (pred(skeleton) ? skeleton : null)
  const log = []
  const actions = {
    stop: { description: 'stop', params: {}, run: async () => 'stopped' },
    attack: {
      description: 'fight',
      params: { target: 't' },
      run: async (ctx) => {
        log.push('attack')
        for (;;) await ctx.sleep(20)
      }
    }
  }
  const executor = new Executor(bot, actions)
  const notices = []
  const config = { reflexes: { fleeHealth: 6, selfDefense: true, defendRadius: 6, autoEat: true, hazards: false } }
  const reflexes = startReflexes(bot, executor, config, (text, wake) => notices.push({ text, wake }))
  try {
    executor.setPlan([{ name: 'attack', args: { target: 'skeleton' } }])
    await until(() => log.includes('attack'))
    // The skeleton stays on the bot long enough to start the flee, then it is left behind.
    setTimeout(() => { skeleton.position = new Vec3(40, 64, 0) }, 250)
    await until(() => notices.some(n => /ran away from a skeleton/.test(n.text)), 8000)
    await wait(500)
    assert.strictEqual(log.filter(x => x === 'attack').length, 1, 'the fight must not restart after fleeing')
    assert.ok(executor.isIdle())
    assert.ok(executor.suspended, 'the fight is parked, not forgotten')
    assert.strictEqual(executor.suspended.name, 'attack')
    assert.deepStrictEqual(executor.suspended.args, { target: 'skeleton' })
    assert.ok(notices.some(n => n.wake && /Do not restart that fight/.test(n.text)), 'the brain is woken with the reason')
  } finally {
    reflexes.stop()
    executor.cancelAll()
  }
})
