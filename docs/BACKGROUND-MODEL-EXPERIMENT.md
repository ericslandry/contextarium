# Contextarium background model experiment

## Preflight findings

GitHub Copilot Desktop 1.5.0 ships SDK protocol 4. The installed `workflow.d.ts` and `extension.js` expose and forward `model`, `reasoningEffort` and `contextTier` from `ctx.agent()` to `session.workflow.agent`. Context tiers are `default` and `long_context`. The override is sent with the child agent call. The foreground session has a separate `session.model` API. Workflow details report requested and resolved model, requested and resolved effort, and requested and effective context tier separately.

The signed-in Desktop picker offered Copilot Fusion Standard and no direct model choices. The authenticated standalone SDK session returned an empty `session.model.list().list`. It returned price-category metadata for `mai-code-2-flash` and `claude-haiku-4.5`. The installed runtime binary also contains `gemini-3.8-flash`. Those observations verify catalog identifiers and do not demonstrate that the current session can select them. GitHub lists the three models publicly and says Free and Student users use automatic selection. The preflight did not establish the account's plan or test the child agent's actual routing. [GitHub's supported model list](https://docs.github.com/en/copilot/reference/ai-models/supported-models)

The local plugin was discovered by the standalone SDK, but its launch was denied because there was no existing extension approval rule and that host could not ask the user. Live preflight needs a host/session that can launch the local checkout under Copilot's normal approval rules and exposes at least one explicit candidate. The runner halts before launching a composition if either condition fails.

## Configure the background agent

- `list_background_models` reads the native session catalog. It returns selectable model IDs and supported reasoning efforts and context tiers. Price-category entries are informational.
- `set_background_model` accepts `{ "model": "<id>", "reasoningEffort": "minimal", "contextTier": "default" }`. Effort and tier are optional. Pass `{ "mode": "fast" }` to restore automatic fast selection, or `{ "model": null }` to explicitly use inherited routing for a baseline run. Configuration is session-local and applies to the next composition. The action leaves the conversation model untouched and queues no work.
- `inspect_workspace` exposes the request configuration, requested and resolved child settings when available, and timing for queueing, admission, execution and publication. `modelMatch` is `null` if the SDK cannot establish either side. `false` identifies a different resolved ID and the runner stops scheduling that profile.

## Benchmark protocol

The [workload definitions](../dev/background-model-plan.mjs) contain the exact text and correctness criteria for a simple queue explanation, a medium-complexity relay diagram and an interactive buffer simulation. Use one fresh empty session per case, automatic composition paused, identical authoring guidance and a single explicit Canvas request. The benchmark browser omits presentation reports so random renderer identifiers and camera state never enter the prompt. The runner checks the foreground model settings before and after the case. It rotates profile order between workloads.

The inherited run uses no overrides. For each explicit model, the runner requests `minimal` if advertised, otherwise `low` if advertised, otherwise the model's default effort. Context tier follows the SDK default in every profile. This is a comparison of fast configurations. Any effort differences should be recorded when interpreting a model comparison.

| Metric | Evidence |
| --- | --- |
| Initialization and queueing | Contextarium queue time, SDK admission RPC, host creation-to-execution time, and host start-to-child start. The RPC can overlap the host queue and should not be summed with it. The last interval combines workflow setup and agent queueing. |
| Agent execution | SDK child active time and child wall time. These include work done by the child session and do not isolate provider inference. |
| Publication and render | Request to authoritative revision, then to the first rendered composition in Edge. For a composition that passes review, use that first rendered timestamp as first useful visual. |
| Routing and cost | Requested and resolved model, effort and context tier. Report run and direct-agent usage in nano-AIU when the SDK supplies it. |
| Visual quality and correctness | Save the workspace and screenshots at 1280 × 800 and 430 × 660. Review the visuals with the model name hidden for readability, hierarchy and factual correctness. The interactive test also checks the backlog sequence `0, 3, 6, 0, 0`, reset arrivals, and an observable SVG change. |

Treat a candidate as promising if it achieves a median improvement of at least 30% in paired time-to-useful-visual across the three workloads, while all three outputs meet the same quality and correctness criteria as the baseline. One sample per cell is a screening run. Use the recorded timings to decide whether a repeated comparison is worth a separate budget. The 0.5.2 production default follows candidate availability and preference order pending benchmarks.

## Run commands and approval

```sh
node dev/background-model-benchmark.mjs
node dev/background-model-benchmark.mjs --preflight
```

The first command prints the fixed plan. The second reads metadata and extension status without starting models. Windows defaults use the installed Desktop SDK and standalone Copilot CLI. Use `--sdk` and `--cli` for an alternative approved host installation. The deterministic suite covers model-option forwarding, detection of substitution, fixed workloads, timing arithmetic, actual renderer paint and simulation behavior.

The proposed budget is **up to 12 background workflow-agent invocations and zero foreground model prompts**, with one per eligible profile per workload. The driver requires `--live --budget <approved count>` and refuses to start if the eligible matrix exceeds that count. Contextarium makes no automatic retries of failed calls. The SDK's internal structured-output processing may use additional provider inference within an invocation, so this is an invocation budget rather than an exact provider-turn or credit cap. The preflight and deterministic checks have made zero model calls.
