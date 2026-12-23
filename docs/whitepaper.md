# AgentHarness · Seamless handoff

English | [中文](whitepaper.zh.md)

**Ask the next question wherever you are.** A writer can switch assistants mid-draft. A teammate can pick up a customer request from a different device. Both need the last question, the relevant decisions and a way to check the original wording.

[Connect a client](../packages/collaboration/live-context/README.md) · [Run from source](../README.md#run-from-source)

## What crosses the connection

Live records the question when it is submitted and the public answer when it finishes. If a provider runs out of quota before replying, the question remains available. On the next prompt, a connected editor with hooks receives recent contributions from other windows. The host does not start idle agents or interrupt a running generation.

A phone can contribute through a browser on the same trusted network. The host can optionally run a model request for the phone. Other clients keep using their own providers, local files and tools.

## How a session finds work

Tasks are optional names on notes. A window can work on several tasks, and several windows can contribute to one name. Each contribution has a sequence number and stays available for review. A new session can find tasks in the directory, search prior messages and inspect a note in full.

Suppose sales reports that a customer now accepts only logistics tickets from two stores. An engineer verifies 41 accepted suggestions out of 50 and saves a note. Marketing finds the figure and checks the customer’s restrictions in the conversation. The acceptance rate is 82%. Whether the customer permits publication is a separate question.

Hints prioritize names mentioned in the prompt and updates to tasks the window has accessed. A bounded preview leaves room for public questions. The model decides whether to read more. The host does not infer which conclusion is true.

<a id="human-responsibility"></a>
## Who decides what to share

People choose which tools and projects to connect. An invitation grants read and write access to the entire shared history. Everyone in that group must be trusted with all of it. Display names identify the stated source. Use separate hosts for separate trust groups.

Keep credentials and private data out of public turns. The service excludes unsent drafts, tool logs and private reasoning. A connected model provider may receive the shared text in its input. Each participant retains control over their own workspace and actions.

## What counts as a successful handoff

Test a provider interruption, two windows working concurrently and a new teammate joining late. Check which public turns arrived, whether a correction can be traced to its source and how much text the model had to read. Verify the final business decision independently. Receiving a correction does not guarantee that a model applied it.

## Participate

Developers can contribute to the local foundation, context-sharing design, interoperability experiments, and reproducible evaluations. Designers and researchers can help test whether the system improves understanding while keeping participation legible and voluntary. Concrete scenarios and failure cases are useful contributions alongside code.

Use the [contribution guide](../CONTRIBUTING.md) and [development guide](development.md). Discuss proposals through the repository's [Issues](https://github.com/Oklahomawhore/AgentHarness/issues), using synthetic examples instead of private conversations or credentials.

AgentHarness is initiated and maintained by **Wangshu Zhu**. Its modifications retain that attribution alongside DeepSeek and third-party notices under the repository's [MIT license](../LICENSE). The aim is to help collaborators carry useful context between their tools and sessions while keeping collaboration scope and authority with the people responsible.
