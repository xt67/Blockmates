'use strict'

const step = (name, args) => ({ name, args })
const job = (item, name, args) => ({ item, expect: 1, steps: [step(name, args)] })
const gather = (block, item = block) => job(item, 'collect_block', { block, count: 1 })
const craft = item => job(item, 'craft', { item, count: 1 })
const smelt = (input, item) => job(item, 'smelt', { item: input, count: 1 })
const JOBS = {
  'gather a log': gather('log'),
  'make planks': craft('planks'),
  'make sticks': craft('stick'),
  'make a crafting table': craft('crafting_table'),
  'make a wooden pickaxe': craft('wooden_pickaxe'),
  'gather stone': gather('stone', 'cobblestone'),
  'make a stone pickaxe': craft('stone_pickaxe'),
  'make a stone axe': craft('stone_axe'),
  'make a stone sword': craft('stone_sword'),
  'make a stone hoe': craft('stone_hoe'),
  'make a furnace': craft('furnace'),
  'make charcoal': smelt('log', 'charcoal'),
  'make torches': craft('torch'),
  'make a chest': craft('chest'),
  'make a bed': craft('white_bed'),
  'build a starter hut': job('home', 'build', { structure: 'hut', size: 2, variant: 'box' }),
  'gather sand': gather('sand'),
  'make glass': smelt('sand', 'glass'),
  'mine iron ore': gather('iron_ore', 'raw_iron'),
  'smelt iron': smelt('raw_iron', 'iron_ingot'),
  'make an iron pickaxe': craft('iron_pickaxe'),
  // These jobs were adapted from Voyager's trial 1 skill library.
  'make an iron axe': craft('iron_axe'),
  'make an iron sword': craft('iron_sword'),
  'make iron armor': craft('iron_chestplate'),
  'make a bucket': craft('bucket'),
  'make shears': craft('shears'),
  'mine copper ore': gather('copper_ore', 'raw_copper'),
  'smelt copper': smelt('raw_copper', 'copper_ingot'),
  'collect bamboo': gather('bamboo'),
  'make scaffolding': craft('scaffolding'),
  'cook beef': smelt('beef', 'cooked_beef'),
  'harvest wheat': job('wheat', 'farm', { crop: 'wheat' }),
  'make bread': craft('bread'),
  'make a shield': craft('shield')
}

const W = require('../body/world')

function canDemonstrate (bot, task) {
  const { name, args } = JOBS[task].steps[0]
  if (name === 'collect_block') {
    const ids = W.resolveBlockNames(bot.registry, args.block).map(block => bot.registry.blocksByName[block].id)
    return ids.length > 0 && !!bot.findBlock({ matching: ids, maxDistance: 32 })
  }
  if (name === 'craft') {
    const item = bot.registry.itemsByName[W.resolveCraftTarget(bot, args.item)]
    return item && bot.recipesFor(item.id, null, 1, true).length > 0
  }
  if (name === 'smelt') {
    const furnace = bot.registry.blocksByName.furnace?.id
    return W.findInventoryItem(bot, args.item) &&
      (W.countItem(bot, 'furnace') || (furnace !== undefined && bot.findBlock({ matching: furnace, maxDistance: 24 })))
  }
  if (name === 'farm') return bot.inventory.items().some(item => item.name.endsWith('_hoe'))
  return bot.inventory.items().filter(item => /^(cobblestone|cobbled_deepslate|stone|dirt|.*_planks)$/.test(item.name))
    .reduce((count, item) => count + item.count, 0) >= 50
}

function prepareLesson (bot, task) {
  const action = JOBS[task]?.steps[0]
  if (action?.name !== 'craft') return null
  const output = bot.registry.itemsByName[W.resolveCraftTarget(bot, action.args.item)]
  const recipe = output && bot.recipesAll(output.id, null, true)[0]
  const missing = recipe?.delta.find(part => part.count < 0 && bot.inventory.count(part.id) < -part.count)
  const material = missing && bot.registry.items[missing.id]?.name
  if (!material) return null
  if (material.endsWith('_log')) return step('collect_block', { block: 'log', count: 3 })
  if (material.endsWith('_planks')) {
    return bot.inventory.items().some(item => /_(log|stem)$/.test(item.name))
      ? step('craft', { item: 'planks', count: 4 })
      : step('collect_block', { block: 'log', count: 3 })
  }
  if (material === 'stick') return prepareLesson(bot, 'make sticks') || step('craft', { item: 'stick', count: 4 })
  if (material === 'cobblestone') return step('collect_block', { block: 'stone', count: -missing.count })
  if (material === 'iron_ingot') {
    const needed = -missing.count - bot.inventory.count(missing.id)
    if (canDemonstrate(bot, 'smelt iron')) return step('smelt', { item: 'raw_iron', count: Math.min(needed, W.countItem(bot, 'raw_iron')) })
    if (!W.countItem(bot, 'raw_iron') && require('./drives').bestTier(bot, '_pickaxe') >= 2 && canDemonstrate(bot, 'mine iron ore')) {
      return step('collect_block', { block: 'iron_ore', count: needed })
    }
  }
  return null
}

module.exports = { JOBS, canDemonstrate, prepareLesson }
