# Blockmates

Blockmates runs AI companions in Minecraft Java Edition using a local model through Ollama. Companions pursue Survival goals, give addressed player requests priority, and can teach each other repeatable tasks. Learners save skills after confirming their own inventory gain in the game.

## Run locally

1. Open Minecraft Java 1.21.6 to LAN and note the port.
2. Start Ollama and run `ollama pull qwen3:4b` if the model is missing.
3. On Windows, launch `Play.cmd`. In the dashboard, configure the Minecraft host and port. Use a Node.js version supported by the project.
4. Enable autonomy for Alex and address him by name in chat. To try teaching, add Sam and enable **Teaching and learning with other bots** on both cards. Set Sam as Alex’s student and Alex as Sam’s teacher.
5. With both bots connected, use the dashboard operator command `!teach Sam gather a log` on Alex. Check Sam’s `!lessons` and inventory after practice and again after restarting Sam.

See [AGENTS.md](AGENTS.md) for the Windows setup, collaboration notes, and live verification status. Run `npm ci` and `npm test` to check the code.

## Credits and design references

Blockmates builds on [MC AI Companion](https://github.com/Advancemintz/mc-ai-companion). The original license and documentation are included.

- [Hermescraft](https://github.com/bigph00t/hermescraft) for per-character memory and companions sharing a world.
- [MC-Planner](https://github.com/CraftJarvis/MC-Planner) for separating high-level planning from action selection.
- [JARVIS-1](https://github.com/CraftJarvis/JARVIS-1) for recalling previous experience during planning.
- [VillagerAgent](https://github.com/cnsdqd-dyb/VillagerAgent-Minecraft-multiagent-framework) for agent coordination and decomposing shared tasks.

For the upstream feature and configuration reference, see [upstream documentation](UPSTREAM.md).

## Survival lessons

Alex can demonstrate 34 Survival jobs when the resources are available. Sam practises the demonstrations and verifies the result before recording a lesson. The curriculum covers gathering, crafting, smelting, farming, and shelter.

The bucket, shears, iron equipment, copper, bamboo, and scaffolding lessons were adapted from [Voyager’s trial 1 skills](https://github.com/MineDojo/Voyager/tree/55e45a880755d0c8c66ca7fb5fe7962ac8974f89/skill_library/trial1/skill/code).
