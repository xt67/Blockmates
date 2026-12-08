'use strict'

const test = require('node:test')
const assert = require('node:assert')
const { Executor } = require('../src/body/executor')
const { fakeBot, until, wait } = require('./helpers')

function testActions (log) {
  return {
    stop: { run: async () => 'stopped' },
    quick: { run: async (ctx, a) => { log.push('quick:' + a.n); return 'ok ' + a.n } },
    slow: {
      run: async (ctx, a) => {
        const total = a.count
        for (let done = 0; done < total; done++) {
          await ctx.sleep(30)
          ctx.resumeArgs = { count: total - done - 1 }
          log.push('slow-step')
        }
        return `did ${total}`
      }
    },
    forever: { persistent: true, run: async (ctx) => { for (;;) await ctx.sleep(20) } },
    boom: { run: async () => { throw new Error('no path to the destination') } }
  }
}

test('runs a plan in order and reports results', async () => {
  const log = []
  const ex = new Executor(fakeBot(), testActions(log))
  let finished = null
  ex.on('planFinished', (e) => { finished = e })
  ex.setPlan([{ name: 'quick', args: { n: 1 } }, { name: 'quick', args: { n: 2 } }])
  await until(() => finished)
  assert.deepStrictEqual(log, ['quick:1', 'quick:2'])
  assert.deepStrictEqual(finished.results, ['quick: ok 1', 'quick: ok 2'])
  assert.ok(ex.isIdle())
})

test('unknown actions are reported and skipped', () => {
  const ex = new Executor(fakeBot(), testActions([]))
  const problems = ex.setPlan([{ name: 'fly', args: {} }])
  assert.deepStrictEqual(problems, ['unknown action "fly"'])
})

test('a new plan replaces a running persistent action', async () => {
  const log = []
  const ex = new Executor(fakeBot(), testActions(log))
  ex.setPlan([{ name: 'forever', args: {} }])
  await until(() => ex.isBusyWith('forever'))
  ex.setPlan([{ name: 'quick', args: { n: 7 } }])
  await until(() => log.includes('quick:7'))
  await until(() => ex.isIdle())
})

test('failure clears the rest of the plan and emits actionFailed', async () => {
  const ex = new Executor(fakeBot(), testActions([]))
  let failed = null
  ex.on('actionFailed', (e) => { failed = e })
  ex.setPlan([{ name: 'quick', args: { n: 1 } }, { name: 'boom', args: {} }, { name: 'quick', args: { n: 2 } }])
  await until(() => failed)
  assert.strictEqual(failed.name, 'boom')
  assert.deepStrictEqual(failed.skipped, ['quick'])
  assert.match(failed.results.join('|'), /quick: ok 1\|boom FAILED: no path/)
  assert.ok(ex.isIdle())
})

test('stop cancels everything', async () => {
  const ex = new Executor(fakeBot(), testActions([]))
  ex.setPlan([{ name: 'forever', args: {} }, { name: 'quick', args: { n: 1 } }])
  await until(() => ex.isBusyWith('forever'))
  ex.setPlan([{ name: 'stop', args: {} }])
  await until(() => ex.isIdle())
})

test('a reflex interrupts and the action resumes with its remaining work', async () => {
  const log = []
  const ex = new Executor(fakeBot(), testActions(log))
  let finished = null
  ex.on('planFinished', (e) => { finished = e })
  ex.setPlan([{ name: 'slow', args: { count: 6 } }])
  await until(() => log.filter(x => x === 'slow-step').length >= 2)
  await ex.interrupt('eat', async () => { log.push('REFLEX'); await wait(20) })
  await until(() => finished)
  const steps = log.filter(x => x === 'slow-step').length
  assert.ok(log.includes('REFLEX'))
  assert.strictEqual(steps, 6, 'resumed with the remaining count instead of starting over')
  assert.match(finished.results[0], /^slow: did \d$/)
})

test('a fight a reflex fled from is held back instead of restarted', async () => {
  const log = []
  const acts = testActions(log)
  acts.attack = { run: async (ctx) => { log.push('attack'); for (;;) await ctx.sleep(20) } }
  const ex = new Executor(fakeBot(), acts)
  const held = []
  ex.on('stepSuspended', (e) => held.push(e))
  ex.setPlan([{ name: 'attack', args: { target: 'skeleton' } }])
  await until(() => log.includes('attack'))
  await ex.interrupt('flee', async () => {
    await wait(20)
    ex.suspendResumed('you fled from a skeleton at 4/20 health', { when: (n) => n === 'attack' })
  })
  await wait(100)
  assert.strictEqual(held.length, 1, 'the brain is told that the fight is on hold')
  assert.strictEqual(held[0].name, 'attack')
  assert.deepStrictEqual(held[0].args, { target: 'skeleton' })
  assert.strictEqual(log.filter(x => x === 'attack').length, 1, 'the fight must not restart on its own')
  assert.ok(ex.isIdle())
  assert.match(ex.describe(), /Held back after a reflex: attack/)

  // Resuming on purpose still works, and the parked job survives until then.
  assert.ok(ex.resumeSuspended())
  await until(() => log.filter(x => x === 'attack').length === 2)
  ex.cancelAll()
  assert.strictEqual(ex.suspended, null, 'a new plan or stop clears the parked job')
})

test('a step that is not a fight still resumes after a reflex', async () => {
  const log = []
  const acts = testActions(log)
  acts.chop = {
    run: async (ctx, a) => {
      for (let done = 0; done < a.count; done++) {
        await ctx.sleep(120)
        ctx.resumeArgs = { count: a.count - done - 1 }
        log.push('chop-step')
      }
      return `chopped ${a.count}`
    }
  }
  const ex = new Executor(fakeBot(), acts)
  let finished = null
  ex.on('planFinished', (e) => { finished = e })
  ex.setPlan([{ name: 'chop', args: { count: 4 } }])
  await until(() => log.includes('chop-step'))
  await ex.interrupt('flee', async () => {
    await wait(20)
    assert.strictEqual(ex.suspendResumed('ran away', { when: (n) => n === 'attack' }), null)
  })
  await until(() => finished, 5000)
  assert.strictEqual(log.filter(x => x === 'chop-step').length, 4, 'the job finished instead of being dropped')
  assert.ok(!ex.suspended)
})

test('an action that makes no progress is failed by the watchdog', async () => {
  const bot = fakeBot()
  const acts = { hang: { run: async (ctx) => { for (;;) await ctx.sleep(100) } } }
  const ex = new Executor(bot, acts, { stuckSeconds: 1 })
  let failed = null
  ex.on('actionFailed', (e) => { failed = e })
  ex.setPlan([{ name: 'hang', args: {} }])
  await until(() => failed, 8000)
  assert.match(failed.error, /got stuck: no progress/)
  assert.ok(ex.isIdle())
})

test('actions that report progress are not considered stuck', async () => {
  const bot = fakeBot()
  const acts = { busy: { run: async (ctx) => { for (let i = 0; i < 12; i++) { ctx.setStatus(`step ${i}`); await ctx.sleep(300) } return 'done' } } }
  const ex = new Executor(bot, acts, { stuckSeconds: 1 })
  let finished = null
  ex.on('planFinished', (e) => { finished = e })
  ex.setPlan([{ name: 'busy', args: {} }])
  await until(() => finished, 8000)
  assert.deepStrictEqual(finished.results, ['busy: done'])
})
