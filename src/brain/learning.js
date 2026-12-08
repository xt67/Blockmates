'use strict'

// Learning without training anything: one companion demonstrates a job, the steps travel over the
// existing team channel, and the learner only writes them down once the game itself shows the
// result (a real inventory gain). Failed attempts stay as feedback so the learner can try again.
//
// The store lives in the learner's own memory file, so it survives restarts. Nothing here touches
// the model: both bots keep using the same pretrained local model.

// Only simple, repeatable jobs may be copied. Anything that moves items between players, changes
// settings or stops the bot is left out on purpose.
const TEACHABLE = new Set(['collect_block', 'craft', 'smelt', 'place_block', 'equip', 'eat', 'sleep', 'farm'])
const MAX_PENDING = 40
const MAX_LEARNED = 64
const MAX_STEPS = 4

const key = (task) => String(task || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 40)

function cleanSteps (steps) {
  if (!Array.isArray(steps)) return []
  const out = []
  for (const s of steps.slice(0, MAX_STEPS)) {
    if (!s || !TEACHABLE.has(s.name)) continue
    const args = {}
    for (const [k, v] of Object.entries(s.args || {})) {
      if (['string', 'number', 'boolean'].includes(typeof v)) args[String(k)] = typeof v === 'string' ? v.slice(0, 40) : v
    }
    out.push({ name: s.name, args })
  }
  return out
}

const describeSteps = (steps) => (steps || []).map(s => `${s.name} ${JSON.stringify(s.args)}`).join(' -> ')

class LessonBook {
  constructor (memory) {
    this.memory = memory
    if (memory) {
      memory.data.learning = memory.data.learning || {}
      memory.data.learning.pending = memory.data.learning.pending || []
      memory.data.learning.learned = memory.data.learning.learned || []
    } else {
      this.local = { pending: [], learned: [] }
    }
  }

  // One book per memory, so the actions and the team channel share the same lessons.
  static forMemory (memory) {
    if (!memory) return new LessonBook(null)
    if (!memory._lessonBook) memory._lessonBook = new LessonBook(memory)
    return memory._lessonBook
  }

  get store () { return this.memory ? this.memory.data.learning : this.local }

  save () { this.memory?.save() }

  pending () { return this.store.pending }
  learned () { return this.store.learned }

  pendingFor (task) {
    const k = key(task)
    if (!k) return this.pending()[0] || null
    return this.pending().find(l => l.key === k) || null
  }

  learnedFor (task) {
    const k = key(task)
    if (!k) return this.learned()[this.learned().length - 1] || null
    return this.learned().find(l => l.key === k) || null
  }

  // A lesson to practise (or one already learned, to use again).
  find (task) {
    return this.pendingFor(task) || this.learnedFor(task)
  }

  isLearned (task) { return !!this.learnedFor(task) }

  // A teacher's demonstration: what they did and what it produced. It is only a task to practise
  // until this bot does it itself.
  receiveDemo ({ from, task, item, steps, result = '', expect = 1 }) {
    const k = key(task)
    if (!k || this.isLearned(k)) return null
    const hut = k === 'build a starter hut' && item === 'home'
    const clean = hut ? require('./curriculum').JOBS[k].steps : cleanSteps(steps)
    if (item === 'home' && !hut) return null
    if (!clean.length) return null
    const existing = this.pendingFor(k)
    if (existing) {
      existing.from = from || existing.from
      existing.item = item || existing.item
      existing.steps = clean
      existing.result = String(result || '').slice(0, 120)
      existing.expect = Math.max(1, Math.round(Number(expect) || 1))
      existing.at = new Date().toISOString()
      this.save()
      return existing
    }
    const lesson = {
      key: k,
      task: String(task).slice(0, 60),
      item: String(item || '').slice(0, 40),
      expect: Math.max(1, Math.round(Number(expect) || 1)),
      steps: clean,
      result: String(result || '').slice(0, 120),
      from: String(from || '').slice(0, 16),
      at: new Date().toISOString(),
      attempts: 0
    }
    this.store.pending.push(lesson)
    if (this.store.pending.length > MAX_PENDING) this.store.pending.shift()
    this.save()
    return lesson
  }

  hasDemonstrated (student, task) {
    return !!this.store.demonstrated?.some(entry => entry.student === student.toLowerCase() && entry.task === task)
  }

  recordDemonstration (student, task) {
    if (!task || this.hasDemonstrated(student, task)) return
    this.store.demonstrated ??= []
    this.store.demonstrated.push({ student: student.toLowerCase(), task })
    if (this.store.demonstrated.length > 256) this.store.demonstrated.shift()
    this.save()
  }

  // The attempt did not show up in the inventory: keep it as feedback, do not write it down.
  attemptFailed (task, reason) {
    const lesson = this.pendingFor(task)
    if (!lesson) return null
    lesson.attempts = (lesson.attempts || 0) + 1
    lesson.lastError = String(reason || 'no gain in the inventory').slice(0, 140)
    lesson.lastTried = new Date().toISOString()
    this.save()
    return lesson
  }

  // The game confirmed it (inventory went up), so now it is something this bot knows.
  markLearned (task, { gained = 0 } = {}) {
    const lesson = this.pendingFor(task)
    if (!lesson) return null
    this.store.pending = this.store.pending.filter(l => l !== lesson)
    this.store.learned.push({ ...lesson, learnedAt: new Date().toISOString(), gained })
    if (this.store.learned.length > MAX_LEARNED) this.store.learned.shift()
    this.save()
    return lesson
  }

  // The prompt lines: what is still to practise, and what is already known.
  summaryLines () {
    const lines = []
    for (const l of this.pending()) {
      const tries = l.attempts ? `, tried ${l.attempts}x${l.lastError ? ` (${l.lastError})` : ''}` : ''
      lines.push(`Lesson to practise "${l.task}" (shown by ${l.from || 'a friend'}): ${describeSteps(l.steps)}${tries}`)
    }
    for (const l of this.learned().slice(-5)) {
      lines.push(`Lesson you know "${l.task}": ${describeSteps(l.steps)}${l.gained ? ` (did it yourself, +${l.gained} ${l.item || 'items'})` : ''}`)
    }
    return lines
  }

  knows (task) { return this.learned().some(l => l.key === key(task)) }
}

module.exports = { LessonBook, TEACHABLE, describeSteps, key }
