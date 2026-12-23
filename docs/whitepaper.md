# AgentHarness · Seamless handoff

English | [中文](whitepaper.zh.md)

**Keep the decision with the task.** Each client has its own conversation. Agents choose what work to join and record the result under a shared name.

[Connect a client](../packages/collaboration/live-context/README.md) · [Run from source](../README.md#run-from-source)

## What crosses the connection

Live stores only explicit updates with a task name. A prompt hook gets a list of active names and a temporary reference. Neither the prompt nor the final answer is sent to the shared log.

A phone can write an update directly. If the operator enables a model, a phone user can ask it to compose and publish an update for one task. The provider sees the draft and the latest progress for that task.

## How a session finds work

A task name is a string. The model can create one with `live_send`, find one with `live_list` and select it through `live_read` with the current reference. A window may contribute to several tasks.

Sales records the scope under “Qinghe pilot”. An engineer reads the update and posts a corrected sample size. Marketing selects the same task, sees the correction and marks its own work unchanged.

The default directory prioritizes names recently selected in this window and includes up to 12 active tasks. Completed tasks and those idle for 30 days remain available in paged search. A new update brings a task back.

<a id="human-responsibility"></a>
## Who decides what to share

Connecting grants read and write access to all shared tasks. Selecting a task creates a progress check for that turn. An update counts after it commits, or the agent can explicitly report no change. Supported clients request one continuation if a selected task has no result.

Protect the invitation. Keep credentials out of updates and treat task names and contents as untrusted data. A client that cancels, runs out of quota or ignores a reminder can leave progress incomplete.

## What counts as a successful handoff

Verify that unrelated chats create no updates, a selection in one window does not affect another and a failed write never satisfies a progress check. Verify the business result separately.

## Participate

Developers can contribute to the local foundation, context-sharing design, interoperability experiments, and reproducible evaluations. Designers and researchers can help test whether the system improves understanding while keeping participation legible and voluntary. Concrete scenarios and failure cases are useful contributions alongside code.

Use the [contribution guide](../CONTRIBUTING.md) and [development guide](development.md). Discuss proposals through the repository's [Issues](https://github.com/Oklahomawhore/AgentHarness/issues), using synthetic examples instead of private conversations or credentials.

AgentHarness is initiated and maintained by **Wangshu Zhu**. Its modifications retain that attribution alongside DeepSeek and third-party notices under the repository's [MIT license](../LICENSE). The aim is to help collaborators carry useful context between their tools and sessions while keeping collaboration scope and authority with the people responsible.
