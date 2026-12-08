'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { setTimeout: delay } = require('node:timers/promises')
const { Roster } = require('../src/manager/roster')

async function getModels (url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(4000) })
  if (!response.ok) throw new Error('Ollama returned HTTP ' + response.status)
  return (await response.json()).models.map(m => m.name)
}

async function main () {
  const roster = new Roster({ root: path.resolve(__dirname, '../session') })
  roster.load()
  const profile = roster.get('Alex') || roster.bots()[0]
  if (!profile) return
  const config = roster.buildConfig(profile)
  if (config.llm.provider !== 'ollama') return
  const settings = config.llm.providers.ollama
  const base = new URL(settings.baseUrl || 'http://127.0.0.1:11434')
  const url = new URL('/api/tags', base)
  let models
  try {
    models = await getModels(url)
  } catch (err) {
    if (err.cause?.code !== 'ECONNREFUSED' || base.protocol !== 'http:' ||
        !['127.0.0.1', 'localhost'].includes(base.hostname)) throw err
    const installed = path.join(process.env.USERPROFILE, 'AppData/Local/Programs/Ollama/ollama.exe')
    const child = spawn(fs.existsSync(installed) ? installed : 'ollama', ['serve'], {
      windowsHide: true, detached: true, stdio: 'ignore',
      env: { ...process.env, OLLAMA_HOST: '127.0.0.1:' + (base.port || '80'), OLLAMA_NUM_PARALLEL: '1' }
    })
    await new Promise((resolve, reject) => { child.once('error', reject); child.once('spawn', resolve) })
    child.unref()
    for (let attempt = 0; attempt < 20; attempt++) {
      await delay(500)
      try { models = await getModels(url); break } catch {}
    }
    if (!models) throw new Error('Ollama did not start at ' + base.origin + '. Open Ollama and run Play again.')
  }
  if (!models.includes(settings.model) && !models.includes(settings.model + ':latest')) {
    throw new Error('Model missing. Run ollama pull ' + settings.model + ' and open Play again.')
  }
  console.log('Ollama ready for ' + profile.name + ' at ' + base.origin + ' with ' + settings.model)
}

main().catch(err => { console.error(err.message); process.exitCode = 1 })
