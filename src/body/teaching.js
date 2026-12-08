'use strict'

// Teaching and learning actions.
//
// A teacher demonstrates a simple job (the body really does it, and the inventory has to show the
// result), then sends the steps over the team channel. The learner keeps them as "to practise"
// and only writes them down after doing the job itself and seeing its own inventory grow.
// A failed attempt is kept as feedback instead of a lesson.

const { LessonBook, describeSteps } = require('../brain/learning')

const { JOBS } = require('../brain/curriculum')

const normaliseTask = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

// A model may describe the same job in different words ("gather logs", "chop tree"). Fall back to
// the keyword so a lesson still lines up with a job the teacher can actually demonstrate.
function jobFor (task) {
  const t = normaliseTask(task)
  if (Object.hasOwn(JOBS, t)) return JOBS[t]
  const aliases = Object.values(JOBS).find(job => ['craft ', 'make '].some(verb => t === verb + job.item.replace(/_/g, ' ')))
  if (aliases) return aliases
  if (/\b(log|logs|wood|tree|trees|trunk)\b/.test(t)) return JOBS['gather a log']
  if (/\b(stone|cobblestone|rock)\b/.test(t)) return JOBS['gather stone']
  if (/\bsand\b/.test(t)) return JOBS['gather sand']
  return null
}

// How many items of this kind the bot is carrying ("log" means any log).
function countFamily (bot, item) {
  const q = String(item || '').toLowerCase()
  const items = bot.inventory.items()
  if (!q) return 0
  if (q === 'log' || q === 'logs' || q === 'wood') return items.filter(i => /_(log|stem|wood|hyphae)$/.test(i.name)).reduce((n, i) => n + i.count, 0)
  if (q === 'planks') return items.filter(i => /_planks$/.test(i.name)).reduce((n, i) => n + i.count, 0)
  return items.filter(i => i.name === q || i.name.endsWith('_' + q)).reduce((n, i) => n + i.count, 0)
}

function lessonGain (bot, lesson, before, results) {
  if (lesson.item !== 'home') return countFamily(bot, lesson.item) - before
  return results.some(result => /^built a \w+ hut at /.test(result) &&
    !/couldn't be filled|missed \d+ spots|no new blocks/.test(result)) ? 1 : 0
}

const teachingActions = {
  teach: {
    description: 'Show another bot how to do a simple job by doing it yourself first, then send it the steps. Example task "gather a log".',
    params: { task: 'what to teach, e.g. "gather a log"', to: 'student name (default: your student)' },
    timeoutSeconds: 300,
    enabled: (config) => !!(config.bot.learning?.enabled || config.bot.learning?.students?.length),
    run: async (ctx, { task, to }) => {
      const { bot } = ctx
      const student = String(to || ctx.config?.bot?.learning?.students?.[0] || '').trim()
      if (!student) throw new Error('I have no student to teach: name one with to')
      const job = jobFor(task)
      if (!job) throw new Error(`I don't know how to demonstrate "${task}"; I can show: ${Object.keys(JOBS).filter(k => !k.startsWith('get ')).join(', ')}`)
      if (!ctx.team?.sendLesson) throw new Error('the team channel is not available, so I cannot share the steps')
      const book = LessonBook.forMemory(ctx.memory)
      const before = countFamily(bot, job.item)
      const done = []
      for (const step of job.steps) {
        const def = ctx.executor?.actions?.[step.name]
        if (!def) throw new Error(`I cannot demonstrate ${step.name}`)
        ctx.skills?.gate(step.name, step.args)
        const result = await def.run(ctx, step.args)
        done.push(typeof result === 'string' ? result : `${step.name} done`)
      }
      const gained = lessonGain(bot, job, before, done)
      if (gained < job.expect) throw new Error(`the demonstration didn't produce a ${job.item} (${done.join('; ')}), so there is nothing to teach`)
      ctx.team.sendLesson({
        kind: 'teach',
        to: student,
        say: `${student}, watch how I ${normaliseTask(task)}`,
        data: {
          task: normaliseTask(task),
          item: job.item,
          expect: job.expect,
          steps: job.steps,
          result: done.join('; ').slice(0, 120)
        }
      })
      book.recordDemonstration(student, Object.keys(JOBS).find(name => JOBS[name] === job))
      book.memory?.addJournal(`Taught ${student}: ${normaliseTask(task)} (${describeSteps(job.steps)})`)
      return `showed ${student} how to ${normaliseTask(task)}: ${done.join('; ')} (${job.item === 'home' ? 'hut completed' : `inventory ${before} -> ${before + gained} ${job.item}`}); the steps are on their way`
    }
  },

  ask_teacher: {
    description: 'Ask a companion who already knows a job to demonstrate it to you.',
    params: { task: 'the job you want to learn, e.g. "gather a log"', teacher: 'who to ask (default: your teacher)' },
    enabled: (config) => !!config.bot.learning?.enabled,
    run: async (ctx, { task, teacher }) => {
      const who = String(teacher || ctx.config?.bot?.learning?.teachers?.[0] || '').trim()
      if (!who) throw new Error('I have no teacher: name one')
      if (!ctx.team?.sendLesson) throw new Error('the team channel is not available, so I cannot ask')
      const wanted = normaliseTask(task) || 'gather a log'
      const lessonTask = wanted === 'collect block' ? 'gather a log' : wanted
      if (!jobFor(lessonTask)) throw new Error(`No lesson for "${task}". Available: ${Object.keys(JOBS).join(', ')}`)
      ctx.team.sendLesson({
        kind: 'request',
        to: who,
        say: `${who}, can you show me how to ${lessonTask}?`,
        data: { task: lessonTask }
      })
      return `asked ${who} to show me how to ${lessonTask}`
    }
  },

  try_lesson: {
    description: 'Do a job a teacher demonstrated, yourself. The lesson is only written down when your own inventory shows it worked.',
    params: { task: 'the lesson to practise (default: the first one you were given)' },
    timeoutSeconds: 300,
    enabled: (config) => !!config.bot.learning?.enabled,
    run: async (ctx, { task }) => {
      const { bot } = ctx
      const book = LessonBook.forMemory(ctx.memory)
      const lesson = book.find(task)
      if (!lesson) throw new Error('I have no lesson to practise; ask a teacher with ask_teacher first')
      const alreadyLearned = book.isLearned(lesson.task)
      const reportFailure = (why) => {
        if (alreadyLearned || !lesson.from || !ctx.team?.sendLesson) return
        ctx.team.sendLesson({
          kind: 'lesson_failed',
          to: lesson.from,
          say: `${lesson.from}, my try at ${lesson.task} did not work.`,
          data: { task: lesson.task, why: String(why || '').slice(0, 100) }
        })
      }
      const before = countFamily(bot, lesson.item)
      const done = []
      try {
        for (const step of lesson.steps) {
          const def = ctx.executor?.actions?.[step.name]
          if (!def) throw new Error(`I don't know the step ${step.name}`)
          ctx.skills?.gate(step.name, step.args)
          const result = await def.run(ctx, step.args)
          done.push(typeof result === 'string' ? result : `${step.name} done`)
        }
      } catch (err) {
        if (!alreadyLearned) book.attemptFailed(lesson.task, err.message)
        reportFailure(err.message)
        throw new Error(`my attempt at "${lesson.task}" failed (${err.message}); I kept it to try again`)
      }
      const gained = lessonGain(bot, lesson, before, done)
      if (gained < (lesson.expect || 1)) {
        const why = done.join('; ') || 'nothing changed in my inventory'
        if (!alreadyLearned) book.attemptFailed(lesson.task, why)
        reportFailure(why)
        throw new Error(`I went through the steps of "${lesson.task}" but ${lesson.item === 'home' ? 'I did not finish a hut' : 'my inventory did not grow'} (${why}); I kept it to try again`)
      }
      if (!alreadyLearned) {
        book.markLearned(lesson.task, { gained })
        ctx.team.sendLesson({
          kind: 'learned',
          to: lesson.from,
          say: `${lesson.from}, I did it: ${lesson.task}`,
          data: { task: lesson.task, item: lesson.item, gained }
        })
        ctx.memory?.addJournal(`Learned "${lesson.task}" from ${lesson.from}: did it myself (+${gained} ${lesson.item})`)
        return `learned "${lesson.task}" myself: ${done.join('; ')} (${lesson.item === 'home' ? 'hut completed' : `inventory ${before} -> ${before + gained} ${lesson.item}`})`
      }
      return `used my saved lesson "${lesson.task}" again: ${done.join('; ')} (${lesson.item === 'home' ? 'hut completed' : `inventory ${before} -> ${before + gained} ${lesson.item}`})`
    }
  }
}

module.exports = { teachingActions, JOBS, countFamily, jobFor }
