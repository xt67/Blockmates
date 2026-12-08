'use strict'

// Learning without training: a teacher demonstrates a job, the steps travel over the team channel,
// and the learner writes them down only after doing it and seeing its own inventory grow.

const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { Memory } = require('../src/brain/memory')
const { LessonBook, describeSteps } = require('../src/brain/learning')
const { teachingActions } = require('../src/body/teaching')
const { Team } = require('../src/brain/team')
const { fakeBot } = require('./helpers')

const addItem = (bot, name, count = 1) => {
  const hit = bot._items.find(i => i.name === name)
  if (hit) hit.count += count
  else bot._items.push({ name, count, type: 1 })
}

function lessonCtx (bot, memory, { sent = [], adds = true, botName = 'Sam' } = {}) {
  const team = new Team({ memory, botName })
  team.send = (env) => sent.push(env)
  return {
    bot,
    memory,
    skills: { gate () {} },
    config: { bot: { learning: { enabled: true, teachers: ['Alex'], students: [] } } },
    team,
    executor: {
      actions: {
        collect_block: {
          run: async (ctx, args) => {
            if (adds) addItem(bot, 'oak_log', args.count || 1)
            return adds ? `collected ${args.count || 1} ${args.block}` : 'nothing happened'
          }
        }
      }
    }
  }
}

test('a demonstrated lesson stays pending until the learner does it and its inventory grows', async () => {
  const memory = new Memory(null)
  const bot = fakeBot()
  const sent = []
  const book = LessonBook.forMemory(memory)

  const demo = {
    from: 'Alex',
    task: 'gather a log',
    item: 'log',
    expect: 1,
    steps: [{ name: 'collect_block', args: { block: 'log', count: 1 } }]
  }
  book.receiveDemo(demo)
  assert.strictEqual(book.pending().length, 1)
  assert.match(book.summaryLines()[0], /Lesson to practise "gather a log"/)

  // A failed attempt is kept as feedback, not learned.
  await assert.rejects(
    teachingActions.try_lesson.run(lessonCtx(bot, memory, { sent, adds: false }), {}),
    /inventory did not grow/
  )
  assert.strictEqual(book.pending().length, 1)
  assert.strictEqual(book.pending()[0].attempts, 1)
  assert.match(book.pending()[0].lastError, /nothing happened/)
  assert.ok(sent.some(e => e.kind === 'lesson_failed'))

  // The second attempt really produces a log: now it is learned.
  const result = await teachingActions.try_lesson.run(lessonCtx(bot, memory, { sent }), {})
  assert.match(result, /learned "gather a log" myself/)
  assert.strictEqual(book.pending().length, 0)
  assert.strictEqual(book.learned().length, 1)
  assert.ok(sent.some(e => e.kind === 'learned'))
  assert.match(book.summaryLines().join('\n'), /Lesson you know "gather a log"/)
})

test('a learned lesson survives a restart and can be used again without a new demonstration', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcai-lesson-'))
  const file = path.join(dir, 'sam.json')
  const memory = new Memory(file)
  const bot = fakeBot()
  const sent = []
  const book = LessonBook.forMemory(memory)
  book.receiveDemo({
    from: 'Alex',
    task: 'gather a log',
    item: 'log',
    expect: 1,
    steps: [{ name: 'collect_block', args: { block: 'log', count: 1 } }]
  })
  await teachingActions.try_lesson.run(lessonCtx(bot, memory, { sent }), {})
  memory.saveNow()

  // A fresh Memory object is what a restarted bot loads.
  const after = new Memory(file)
  const book2 = LessonBook.forMemory(after)
  assert.ok(book2.isLearned('gather a log'))
  assert.strictEqual(book2.pending().length, 0)
  assert.match(describeSteps(book2.find('gather a log').steps), /collect_block/)

  const result = await teachingActions.try_lesson.run(lessonCtx(bot, after, { sent }), {})
  assert.match(result, /used my saved lesson "gather a log" again/)
})

test('a teacher demonstrates the job itself before sending the steps', async () => {
  const memory = new Memory(null)
  const bot = fakeBot()
  const sent = []
  const ctx = lessonCtx(bot, memory, { sent, botName: 'Alex' })
  const result = await teachingActions.teach.run(ctx, { task: 'gather a log', to: 'Sam' })
  assert.match(result, /showed Sam how to gather a log/)
  assert.strictEqual(bot._items.find(i => i.name === 'oak_log').count, 1)
  const msg = sent.find(e => e.kind === 'teach')
  assert.ok(msg, 'the steps go over the team channel')
  assert.strictEqual(msg.to, 'Sam')
  const learner = new Team({ memory: new Memory(null), botName: 'Sam' })
  assert.strictEqual(learner.receive(msg), 'teach')
  assert.strictEqual(msg.data.task, 'gather a log')
  assert.strictEqual(msg.data.item, 'log')
  assert.deepStrictEqual(msg.data.steps, [{ name: 'collect_block', args: { block: 'log', count: 1 } }])
})

test('a teacher refuses to teach a job that produced nothing', async () => {
  const memory = new Memory(null)
  const bot = fakeBot()
  const ctx = lessonCtx(bot, memory, { adds: false })
  await assert.rejects(
    teachingActions.teach.run(ctx, { task: 'gather a log', to: 'Sam' }),
    /didn't produce a log/
  )
})

test('vague wording still asks for a job the teacher can demonstrate', async () => {
  const memory = new Memory(null)
  const bot = fakeBot()
  const sent = []
  const ctx = lessonCtx(bot, memory, { sent })
  const said = await teachingActions.ask_teacher.run(ctx, { task: 'collect_block', teacher: 'Alex' })
  assert.match(said, /gather a log/)
  assert.strictEqual(sent[0].data.task, 'gather a log')

  const logs = await teachingActions.ask_teacher.run(ctx, { task: 'gather logs', teacher: 'Alex' })
  assert.match(logs, /gather logs/)
  assert.strictEqual(sent[1].data.task, 'gather logs')

  // The teacher's keyword match turns that into the log job it can show.
  const result = await teachingActions.teach.run(ctx, { task: 'gather logs', to: 'Sam' })
  assert.match(result, /showed Sam how to gather logs/)
  assert.strictEqual(sent[2].data.item, 'log')
})

test('the team channel stores a demonstration as a lesson to practise and wakes the learner', () => {
  const memory = new Memory(null)
  const team = new Team({ memory, config: { team: { enabled: true } }, botName: 'Sam' })
  const notes = []
  team.notify = (text, wake) => notes.push({ text, wake })
  const got = team.receive({
    kind: 'teach',
    from: 'Alex',
    data: {
      task: 'gather a log',
      item: 'log',
      expect: 1,
      steps: [{ name: 'collect_block', args: { block: 'log', count: 1 } }]
    }
  })
  assert.strictEqual(got, 'teach')
  assert.strictEqual(LessonBook.forMemory(memory).pending().length, 1)
  assert.ok(notes.some(n => /showed you how to gather a log/.test(n.text) && n.wake))
})
