# Minecraft Companions

Rayan and a remote collaborator are building local AI teammates for Minecraft Java Edition. This file is the handoff for OpenCode, Codex and both developers. Open the repository root that contains this file, `Play.cmd`, `session`, and `src`. At the end of a session, record what changed, the command or observation that verified it, and the next unfinished test. Keep the single working copy in `Documents\Rayyan\Minecraft-Companions` after installation.

## Current setup

| Component | Setting |
| --- | --- |
| Game | Minecraft Java 1.21.6, host player's single-player world opened to LAN |
| Last observed connection | 127.0.0.1 port 55916. Read the new port from Minecraft chat each time the world is reopened. |
| Companion | Alex, offline login for this private world, host player name `lol` |
| Planner | Local Ollama at `http://127.0.0.1:11434`, model `qwen3:4b`, thinking off |
| Request budget | 16,384 context tokens, up to 384 generated tokens, six history entries, 180-second timeout |
| Play style | One bot, addressed by name, autonomy, autopilot and lookahead off. Self-defense stays on. Building and mining start at tier 2. |
| Host | Windows, i5-12500H, 32 GB RAM, RTX 4050 Laptop with 6 GB VRAM |
| Second laptop | Windows, Core Ultra 7 155U, 32 GB RAM, no dedicated GPU |
| Software baseline | Advancemintz/mc-ai-companion 0.14.1, commit `08cc5155eade4a1c20f74359e201536f85a449fb`, npm dependencies locked |

We chose mc-ai-companion because a player can give a bot orders while both are in an ordinary Java LAN world. STEVE-1 remains an option for learning from Minecraft demonstrations in its MineRL environment. A Qwen-driven companion executes game skills in JavaScript. This is a working platform for collecting demonstrations. A student's learned gameplay policy will require a dataset, model and training loop of its own.

## Launch on the host

1. Start Ollama. In PowerShell, `ollama list` should include `qwen3:4b`. On a fresh machine use `ollama pull qwen3:4b` once.
2. Start Minecraft Java 1.21.6 and open the world to LAN. Note the port. Keep the world open.
3. Double-click `Play.cmd` in this directory. It uses the existing portable Node 22 on Rayan's laptop if available and installs locked dependencies when needed. The setup page normally opens at `http://127.0.0.1:3012`. If occupied, the launcher prints the actual address. Use the dashboard for this folder.
4. In **Change world and AI**, update the port if it changed. Keep one bot named Alex, global provider Ollama and the model above. Leave the bot card's provider and model override blank. Start only Alex.
5. After Alex joins, say `Alex, tell me what you can see nearby.` Then stand near a reachable tree and say `Alex, collect one log and give it to lol.` Check that a log reaches the player's inventory. Asking again before the previous action ends can introduce conflicting goals.
6. Open Alex's **Log** tab for the model response, plan, action and result. The manager's canned greeting proves the join only. `!come` typed by `lol` is an operator movement check that bypasses the model. Use the **Stop** button to log Alex off. Stop the test instance before opening a second dashboard controlling the same bot name.

## Files that matter

- `session/config.json` seeds the shared project settings. On first launch the dashboard creates `session/bots/roster.json`. Later the dashboard reads that roster and generates `session/bots/Alex.json`. Change an existing roster through the dashboard. Edits to the seed alone apply to fresh installations. The root `config.json`, `setup.bat` and `start.bat` are upstream examples.
- `session/memory/` stores gameplay history. Generated roster and memory are local to each computer. The project profile and lockfile belong in Git. Keep keys, game saves, private addresses and transcripts out of public commits.
- `src/llm/providers.js` passes Ollama options to `/api/chat`. `src/brain/prompt.js` builds the requested JSON action list. `src/brain/parse.js` reads it. `src/body/actions.js` implements gathering and item transfers. The upstream collection counter can advance after the collection plugin returns. Confirm actual inventory gain when grading a demonstration.
- `test/` contains unit tests. `sim/` contains simulated gameplay tests. Run `npm ci` and `npm run test:all` from the repository root. Run Minecraft separately to validate the live server and local model.

## Known issues and decisions

- The previous dashboard ran out of `mc-ai-companion-main` on port 3000 with five bot cards. All five joined the world. The manager logs showed HTTP 400 because prompts of 9,026–9,275 tokens exceeded the 8,192-token context. Check context and model separately from Minecraft connectivity.
- A live test with Andy Micro at 16,384 tokens accepted the request but produced malformed JSON and Mindcraft-style command text. This is why this profile uses a small instruction model. Andy 4.2 Air and Mindcraft CE remain available as baselines.
- No custom shell execution or generated JavaScript is needed for this setup. No hosted model key is used.
- Starting beside the player, resuming a specific job after combat, handing over resources and constructing a complete house each need independent live checks. A successful game join, greeting or simulation run does not establish those outcomes.

## Remote collaborator and training milestones

1. Establish a baseline in Survival with Alex alone. Record the exact prompt, nearby resources, elapsed time, selected actions, inventory before and after, interruptions and result. Repeat on different starting positions.
2. Use the existing Tailscale network. The friend runs their own clone, Ollama and one uniquely named bot such as Sam. On the friend's dashboard, set the **Minecraft** host to Rayan's Tailscale IP and the active LAN port. Keep the **Ollama** address on the friend's own loopback. Check connectivity from their laptop with `Test-NetConnection <host-tailnet-IP> -Port <LAN-port>`. Keep dashboards local. Benchmark one local model on their CPU before adding another. Two laptops can each drive a bot. Test inter-bot communication explicitly because the manager's internal coordination channel connects its own child processes.
3. For the first lesson, log paired observations and actions from successful gathering runs. Include teacher version, available action list and inventory deltas. Keep failed attempts labeled and reserve different worlds for evaluation.
4. Train a small randomly initialized student offline to choose the next action from the same observations. Record its action interface and any built-in skills in the experiment report. Compare its success on unseen worlds to the teachers before introducing crafting, combat recovery and shelters.
5. The eventual shared GitHub repository belongs to the collaborators. No publishing or invitation has been performed. The upstream link below is the source project.

## References

- [mc-ai-companion upstream](https://github.com/Advancemintz/mc-ai-companion)
- [STEVE-1 research implementation](https://github.com/Shalev-Lifshitz/STEVE-1)

## Session record

### 7 December 2026, host laptop

- Installed the upstream project with its locked dependencies and ran the unit suite (114 passed). Minecraft and Ollama both answered on their local ports. Alex joined the live 1.21.6 Overworld through mc-ai-companion. The earlier Andy Micro trial exposed malformed action JSON after fixing the context limit.
- Alex was in Survival in the host world. The saved inventory immediately after the Andy test held one arrow and three kelp, with zero logs. Use a measured change or a handover when validating gathering. The initial join position came from Minecraft's saved player data. In this private test world, a host with command permission can use `/tp Alex lol` once to bring Alex alongside the player.
- Project planner switched to Qwen 3 4B. On the first run Ollama must finish the model download before the game can use it. The old dashboard on port 3000 belongs to a different copy. Its cards and default model do not configure this project.
- Resume by checking the project dashboard's Alex log, confirming a live model response and verifying a log in inventory. After the first successful lesson, test a handover and a combat interruption before adding Sam.

### 8 December 2026, Ollama connection

- The shared roster contained six bots using Qwen. The previous server log included HTTP 500 responses after requests lasting around three minutes and client disconnects. At the next check the dashboard was reachable but nothing was listening on Ollama port 11434. Starting Ollama restored the model list, including `qwen3:4b`. These observations describe two different times.
- `Play.cmd` now checks the configured planner before opening the dashboard. It starts a missing local Ollama service for Alex and reports a missing model by name. An already open dashboard can recover by starting Ollama from the Windows Start menu.
- The host profile uses a compact prompt with the available action names and arguments, a short description and game state. This reduces the fixed input for a log-gathering test from 31,716 to 7,613 characters. Keep only Alex running for the first verified request. Add a second bot only after measuring the response time with one.

### 8 December 2026, in-game retest and recovery

- OpenCode and Codex should open the same folder, `%USERPROFILE%\OneDrive\Documents\Rayyan\Minecraft-Companions`. The local development branch is `rayyan/local-companions`. The host has a second checkout for staged fixes. To apply those fixes to the game folder, run the following in PowerShell, then restart Alex from the dashboard.

  ```powershell
  git -C "$env:USERPROFILE\OneDrive\Documents\Rayyan\Minecraft-Companions" pull --ff-only codex-stage rayyan/local-companions
  ```

- The live gathering run put one mangrove log in Alex's saved Survival inventory. At 06:30 IST his dashboard reported a refused connection to 127.0.0.1:11434 immediately after the player's handover request. The test service had exited. Open Ollama from Windows Start for normal play. The recovery patch lets the Windows bot start its configured local Ollama on a refused connection and retry the same request once. The unit suite passed 115 tests, including a regression test for the retry.
- After Ollama returned, Alex reached player `lol` and repeated the approach. The live bot card still had a randomly generated fighter personality. We applied the cooperative personality from the project profile to Alex's dashboard card and restarted him. Check the action result and actual inventory transfer when scoring the handover.
- At 06:34:53 IST the original handover completed after an explicit give-action prompt. The dashboard logged `gave 1 mangrove_log to lol` and Alex's saved inventory was empty afterward. The host save inspected at the time predated the toss, so recipient pickup was still unverified. The next experiment should use a fresh log and an ordinary player-chat request with the cooperative profile. Count player inventory gain and time to completion.

### Blockmates integration

- Continued the autonomy, request priority, combat recovery and teaching changes from the local working copy. Sam is created through the dashboard with Alex as his teacher. Lessons persist in the bot memory and are confirmed by inventory gains.
- The unit suite covers queue interruption, teaching, practice, and reloading learned lessons. The live two-bot teach, practice and restart sequence still needs verification in a running world.

- Live retest on the Minecraft Java 1.21.6 LAN world in Peaceful. Alex gathered a log and the corrected team message reached Sam. Sam initially reported collection without receiving a log, so the journal kept the lesson pending. On retry Sam verified 38 to 39 logs and saved Alex's lesson. After a process restart, Sam used the saved lesson and verified 39 to 40 logs without a new demonstration. The test used the staging dashboard on port 3013 with a separate memory directory and operator practice commands. Autonomous practice was outside this verification. All 128 unit tests passed.

- Autonomous spectating test on the same LAN world. Enabled eager idle activity for the project profile. Alex demonstrated log gathering without a player command, then started routine Survival tasks. Sam automatically practised a lesson and verified an inventory gain. The first run exposed repeated practice when a known lesson arrived again. The learner now ignores demonstrations of known lessons and skips any matching older pending entries. The regular dashboard uses a separate checkout and memory directory.

- Continuous autonomous play retest. Sam's first route stopped under cover. With the route check in place, he tried a different path, crafted planks, and started a starter hut without chat commands. Verified that the stop command pauses the autonomous scheduler and resume starts work again. Brief idle status can appear between actions on the dashboard.
