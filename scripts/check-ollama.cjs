'use strict'

const path = require('node:path')
const { Roster } = require('../src/manager/roster')
const { ensureModel } = require('../src/llm/local-service')

async function main () {
  const roster = new Roster({ root: path.resolve(__dirname, '../session') })
  roster.load()
  const profile = roster.get('Alex') || roster.bots()[0]
  if (!profile) return
  const config = roster.buildConfig(profile)
  if (config.llm.provider !== 'ollama') return
  const settings = config.llm.providers.ollama
  await ensureModel(settings)
  console.log('Ollama ready for ' + profile.name + ' at ' + settings.baseUrl + ' with ' + settings.model)
}

main().catch(err => { console.error(err.message); process.exitCode = 1 })
