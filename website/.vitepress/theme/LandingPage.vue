<script setup lang="ts">
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'

const props = defineProps<{ locale: 'zh' | 'en' }>()

const repository = 'https://github.com/Oklahomawhore/AgentHarness'
const devices = ['coffee', 'gaming', 'working', 'reading', 'music', 'resting']
const translations = {
  zh: {
    nav: [
      { label: '如何接续', href: '#zero' },
      { label: '团队协作', href: '#handoff' },
      { label: '找回任务', href: '#memory' },
    ],
    docs: '接入指南',
    eyebrow: 'AGENTHARNESS LIVE',
    titleStart: '同一个任务',
    titleAccent: '无感 handoff',
    titleEnd: '随时接手。',
    intro: '在 Codex 里定下试点范围，在 Antigravity 里复核。助手看到任务名，按需读取进度，普通对话留在原窗口。',
    primary: '连接工具和手机',
    example: '看协作示例',
    zero: {
      metricLabel: '条自动转发的对话',
      heading: '换个工具，\n进度还在。',
      body: '把结论和下一步写进任务。即使当前工具额度用完，另一端也能读到最近提交的进度。',
      caption: '钩子只列出任务名。模型选中任务后，结束前可补交进度或确认本轮无变化。',
    },
    manifestoTitle: '新同事也能接着做。',
    manifestoBody: '销售在手机上更新客户要求，工程师和营销同事在各自的工具里查同一个任务。',
    handoff: {
      heading: '三个人，\\n同一次验收。',
      body: '客户临时调整试点范围。FDE 在 Codex 查阅验收任务，复核数据后提交结果。营销同事在 Claude Code 里确认发布限制。',
      note: '销售 · FDE · 营销',
      panelTitle: '青禾家居 / 试点验收',
      activities: [
        { actor: '销售', avatar: '销', meta: '手机 · 09:41', text: '只看两家门店的物流工单。客户要求暂停宣传。' },
        { actor: 'FDE', avatar: '工', meta: 'Codex · 09:48', text: '核对过了，50 条建议采纳了 41 条，采纳率 82%。' },
        { actor: '营销', avatar: '营', meta: 'Claude Code · 09:52', text: '已核对销售原话，暂停发布客户案例。' },
      ],
    },
    memory: {
      heading: '记得任务名，\n就能找回进度。',
      body: '搜索「青禾」找到试点验收任务。一个窗口可以处理多个任务，已完成的任务仍可查阅。',
      note: '普通对话无需创建任务。',
      nodes: ['任务名', '最新进度', '范围', '结论', '下一步', '来源'],
      facts: ['查目录', '选任务', '读进度'],
    },
    loop: {
      heading: '从电脑开始，\\n带上手机。',
      body: '启动 Live，在可信局域网或 VPN 内扫码加入。电脑需要保持在线。共享服务本身无需模型密钥。',
      note: '默认仅本机可用。请妥善保管邀请链接。',
      steps: [
        { role: 'HOST', verb: '启动 Live', detail: '在源码根目录运行 pnpm start，服务会在后台常驻。' },
        { role: 'TOOLS', verb: '选择任务', detail: '本机工具自动接入。若工具提示信任钩子，请先确认。' },
        { role: 'PHONE', verb: '连接手机', detail: '开启局域网监听，在网页中选择「连接设备」并扫码。' },
        { role: 'TASK', verb: '更新进度', detail: '在手机上给任务补充要求，电脑上的助手按需读取。' },
      ],
    },
    vision: {
      title: '无感 handoff',
      body: '持有链接即可读写全部共享历史。Live 不采集私有推理、未发送的草稿、文件或工具日志。',
    },
  },
  en: {
    nav: [
      { label: 'How it works', href: '#zero' },
      { label: 'Team example', href: '#handoff' },
      { label: 'Find a task', href: '#memory' },
    ],
    docs: 'Setup guide',
    eyebrow: 'AGENTHARNESS LIVE',
    titleStart: 'Seamless',
    titleAccent: 'handoff',
    titleEnd: 'across tools.',
    intro: 'Set the pilot scope in Codex and review it in Antigravity. Assistants see task names and fetch progress as needed. Conversations stay in their original windows.',
    primary: 'Connect your tools',
    example: 'See an example',
    zero: {
      metricLabel: 'chats forwarded automatically',
      heading: 'Switch tools.\nKeep your progress.',
      body: 'Record decisions and next steps under a task name. If one tool runs out of quota, another can pick up from the latest saved update.',
      caption: 'Hooks list task names. After selecting a task, the agent can post progress or confirm that nothing changed.',
    },
    manifestoTitle: 'Bring a teammate up to speed.',
    manifestoBody: 'Sales posts a task update by phone. Engineering and marketing can check the same task in their own tools.',
    handoff: {
      heading: 'Three people.\\nOne pilot.',
      body: 'The customer changes the scope. The FDE opens the pilot task in Codex, checks the data and posts the result. Marketing checks the restriction in Claude Code.',
      note: 'Sales · FDE · Marketing',
      panelTitle: 'Qinghe / Pilot review',
      activities: [
        { actor: 'Sales', avatar: 'S', meta: 'Phone · 09:41', text: 'Only logistics tickets from two stores count. The customer paused publicity.' },
        { actor: 'FDE', avatar: 'F', meta: 'Codex · 09:48', text: 'Checked the data. Staff accepted 41 of 50 suggestions, or 82%.' },
        { actor: 'Marketing', avatar: 'M', meta: 'Claude Code · 09:52', text: 'I checked the original message and put the case study on hold.' },
      ],
    },
    memory: {
      heading: 'Find a task\nby name.',
      body: 'Search for “Qinghe” to find the pilot review. Follow several tasks in one window or look up a completed task.',
      note: 'Ordinary chats need no task.',
      nodes: ['Task name', 'Progress', 'Scope', 'Decisions', 'Next steps', 'Source'],
      facts: ['Browse', 'Select', 'Read'],
    },
    loop: {
      heading: 'Start on a computer.\\nBring your phone.',
      body: 'Start Live and scan the QR code on a trusted LAN or VPN. Keep the computer online. The sharing service needs no model key.',
      note: 'Local access only by default. Keep your invitation private.',
      steps: [
        { role: 'HOST', verb: 'Start Live', detail: 'Prepare a source checkout and run pnpm start at the repository root.' },
        { role: 'TOOLS', verb: 'Select a task', detail: 'Live connects local editors automatically. Review any trust prompts in your editor.' },
        { role: 'PHONE', verb: 'Pair a phone', detail: 'Enable LAN access, choose Connect device and scan the code.' },
        { role: 'TASK', verb: 'Update progress', detail: 'Post a task update from your phone and check it with your desktop assistant.' },
      ],
    },
    vision: {
      title: 'Seamless handoff',
      body: 'Anyone with the link can read and write the entire shared history. Live excludes private reasoning, unsent drafts, files and tool logs.',
    },
  },
} as const

const copy = computed(() => translations[props.locale])
const guideLink = computed(() => repository + '/blob/main/packages/collaboration/live-context/README' + (props.locale === 'zh' ? '.zh' : '') + '.md')
const homeLink = computed(() => withBase(props.locale === 'zh' ? '/' : '/en/'))
const alternateLink = computed(() => withBase(props.locale === 'zh' ? '/en/' : '/'))
const activeLoopStep = ref(0)
const hero = ref<HTMLElement | null>(null)

function moveAtmosphere(event: PointerEvent): void {
  if (hero.value === null || event.pointerType === 'touch') return
  const bounds = hero.value.getBoundingClientRect()
  hero.value.style.setProperty('--agentharness-x', `${((event.clientX - bounds.left) / bounds.width - 0.5) * 18}px`)
  hero.value.style.setProperty('--agentharness-y', `${((event.clientY - bounds.top) / bounds.height - 0.5) * 18}px`)
}
</script>

<template>
  <div class="agentharness-site">
    <header class="agentharness-nav">
      <a class="agentharness-brand" :href="homeLink" aria-label="AgentHarness home">
        <span class="agentharness-brand-mark">AH</span>
        <span class="agentharness-brand-name">AgentHarness</span>
      </a>
      <nav class="agentharness-nav-links" :aria-label="locale === 'zh' ? '主页导航' : 'Home navigation'">
        <a v-for="item in copy.nav" :key="item.href" :href="item.href">{{ item.label }}</a>
      </nav>
      <div class="agentharness-nav-end">
        <a class="agentharness-language" :href="alternateLink">{{ locale === 'zh' ? 'EN' : '中文' }}</a>
        <a class="agentharness-nav-action" :href="guideLink">{{ copy.docs }} <span aria-hidden="true">↗</span></a>
      </div>
    </header>

    <main>
      <section ref="hero" class="agentharness-hero" @pointermove="moveAtmosphere">
        <div class="agentharness-hero-copy">
          <p class="agentharness-eyebrow"><span />{{ copy.eyebrow }}</p>
          <h1>{{ copy.titleStart }}<em>{{ copy.titleAccent }}</em>{{ copy.titleEnd }}</h1>
          <p class="agentharness-intro">{{ copy.intro }}</p>
          <div class="agentharness-actions">
            <a class="agentharness-button agentharness-button-primary" :href="guideLink">{{ copy.primary }} <span aria-hidden="true">↗</span></a>
            <a class="agentharness-button agentharness-button-quiet" href="#handoff">{{ copy.example }} <span aria-hidden="true">↓</span></a>
          </div>
        </div>
        <div class="agentharness-hero-object">
          <img :src="withBase('/agentharness-hero.png')" :alt="locale === 'zh' ? '人和多个 Agent 围绕共享任务协作' : 'People and agents collaborating around a shared task'">
        </div>
        <p class="agentharness-status">DESKTOP / PHONE / LAN / VPN</p>
      </section>

      <section id="zero" class="agentharness-zero">
        <div class="agentharness-zero-copy">
          <p class="agentharness-section-label">HANDOFF / 00</p>
          <div class="agentharness-zero-metric"><strong>0</strong><span>{{ copy.zero.metricLabel }}</span></div>
          <h2>{{ copy.zero.heading }}</h2>
          <p>{{ copy.zero.body }}</p>
        </div>
        <div class="agentharness-zero-console">
          <div class="agentharness-zero-console-head">
            <span>CONNECTED CLIENTS</span>
            <strong><i />EXAMPLE</strong>
          </div>
          <div class="agentharness-zero-network" aria-hidden="true">
            <div class="agentharness-zero-grid" />
            <div v-for="(scene, index) in devices" :key="`spoke-${scene}`" :class="['agentharness-star-spoke', `agentharness-star-spoke-${index}`]">
              <i class="agentharness-star-signal agentharness-star-signal-out" />
              <i class="agentharness-star-signal agentharness-star-signal-in" />
              <span class="agentharness-star-agent"><i /><b>A0{{ index + 1 }}</b></span>
            </div>
            <div v-for="(scene, index) in devices" :key="scene" :class="['agentharness-human-node', `agentharness-human-node-${index}`]">
              <div class="agentharness-person-scene">
                <div :class="['agentharness-person-model', `agentharness-person-${scene}`]">
                  <i class="agentharness-person-shadow" />
                  <span class="agentharness-person-head"><i /><b /></span>
                  <span class="agentharness-person-neck" />
                  <span class="agentharness-person-torso" />
                  <span class="agentharness-person-arm agentharness-person-arm-left"><i /></span>
                  <span class="agentharness-person-arm agentharness-person-arm-right"><i /></span>
                  <span class="agentharness-person-leg agentharness-person-leg-left"><i /></span>
                  <span class="agentharness-person-leg agentharness-person-leg-right"><i /></span>
                  <span class="agentharness-person-prop"><i /><b /><em /></span>
                </div>
              </div>
              <div class="agentharness-human-label"><strong>CLIENT 0{{ index + 1 }}</strong></div>
            </div>
            <div class="agentharness-star-harness">
              <i class="agentharness-star-ring agentharness-star-ring-a" />
              <i class="agentharness-star-ring agentharness-star-ring-b" />
              <span>AgentHarness</span>
              <strong>LIVE</strong>
              <small>SHARED TASKS</small>
            </div>
          </div>
          <div class="agentharness-zero-console-foot">
            <span v-for="rail in ['TASK NAMES', 'PROGRESS', 'NEXT STEPS']" :key="rail"><i />{{ rail }}</span>
          </div>
        </div>
        <p class="agentharness-zero-caption"><span>00</span>{{ copy.zero.caption }}</p>
      </section>

      <section class="agentharness-manifesto">
        <p class="agentharness-section-label">SHARED TASKS</p>
        <h2>{{ copy.manifestoTitle }}</h2>
        <p>{{ copy.manifestoBody }}</p>
      </section>

      <section id="handoff" class="agentharness-feature agentharness-feature-handoff">
        <div class="agentharness-feature-copy">
          <div class="agentharness-feature-index"><span>01</span><i /></div>
          <p class="agentharness-overline">TEAM HANDOFF</p>
          <h2>{{ copy.handoff.heading }}</h2>
          <p class="agentharness-feature-body">{{ copy.handoff.body }}</p>
          <p class="agentharness-feature-note"><span />{{ copy.handoff.note }}</p>
        </div>
        <div class="agentharness-handoff-frame">
          <div class="agentharness-frame-top">
            <div><i /><i /><i /></div>
            <span>{{ copy.handoff.panelTitle }}</span>
            <strong><i /> EXAMPLE</strong>
          </div>
          <div class="agentharness-handoff-main">
            <aside class="agentharness-member-rail" aria-hidden="true">
              <span v-for="(member, index) in copy.handoff.activities" :key="member.actor" :class="`agentharness-avatar agentharness-avatar-${index}`">{{ member.avatar }}</span>
              <i />
              <small>03</small>
            </aside>
            <div class="agentharness-handoff-stream">
              <div v-for="(activity, index) in copy.handoff.activities" :key="activity.actor" class="agentharness-message">
                <span :class="`agentharness-avatar agentharness-avatar-${index}`">{{ activity.avatar }}</span>
                <div>
                  <p><strong>{{ activity.actor }}</strong><small>{{ activity.meta }}</small></p>
                  <span>{{ activity.text }}</span>
                </div>
              </div>
            </div>
          </div>
          <div class="agentharness-frame-foot"><span>TASK UPDATES</span><span>03 CLIENTS</span></div>
        </div>
      </section>

      <section id="memory" class="agentharness-feature agentharness-feature-memory">
        <div class="agentharness-memory-map" aria-hidden="true">
          <div class="agentharness-memory-halo agentharness-memory-halo-a" />
          <div class="agentharness-memory-halo agentharness-memory-halo-b" />
          <div class="agentharness-memory-center"><span>LIVE</span><i /></div>
          <span v-for="(node, index) in copy.memory.nodes" :key="node" :class="`agentharness-memory-node agentharness-memory-node-${index}`"><i />{{ node }}</span>
          <div class="agentharness-memory-facts">
            <strong>TASKS</strong>
            <span v-for="fact in copy.memory.facts" :key="fact">{{ fact }}</span>
          </div>
        </div>
        <div class="agentharness-feature-copy">
          <div class="agentharness-feature-index"><span>02</span><i /></div>
          <p class="agentharness-overline">TASK DIRECTORY</p>
          <h2>{{ copy.memory.heading }}</h2>
          <p class="agentharness-feature-body">{{ copy.memory.body }}</p>
          <p class="agentharness-feature-note"><span />{{ copy.memory.note }}</p>
        </div>
      </section>

      <section id="loop" class="agentharness-feature agentharness-feature-loop">
        <div class="agentharness-feature-copy">
          <div class="agentharness-feature-index"><span>03</span><i /></div>
          <p class="agentharness-overline">SETUP</p>
          <h2>{{ copy.loop.heading }}</h2>
          <p class="agentharness-feature-body">{{ copy.loop.body }}</p>
          <p class="agentharness-feature-note"><span />{{ copy.loop.note }}</p>
        </div>
        <div class="agentharness-loop-panel">
          <div class="agentharness-loop-orbit" aria-hidden="true"><i /><i /><span>GET STARTED</span></div>
          <button
            v-for="(step, index) in copy.loop.steps"
            :key="step.role"
            type="button"
            :class="['agentharness-loop-step', `agentharness-loop-step-${index}`, { active: activeLoopStep === index }]"
            @mouseenter="activeLoopStep = index"
            @focus="activeLoopStep = index"
            @click="activeLoopStep = index"
          >
            <span>0{{ index + 1 }}</span>
            <small>{{ step.role }}</small>
            <strong>{{ step.verb }}</strong>
          </button>
          <div class="agentharness-loop-detail" aria-live="polite">
            <span>0{{ activeLoopStep + 1 }}</span>
            <p>{{ copy.loop.steps[activeLoopStep].detail }}</p>
          </div>
        </div>
      </section>

      <section class="agentharness-vision">
        <div class="agentharness-vision-wash" aria-hidden="true"><i /><i /><i /></div>
        <p class="agentharness-section-label">AGENTHARNESS LIVE</p>

        <h2>{{ copy.vision.title }}</h2>
        <p class="agentharness-vision-body">{{ copy.vision.body }}</p>
        <a class="agentharness-vision-cta" :href="guideLink"><span>{{ copy.primary }}</span><i aria-hidden="true">↗</i></a>

      </section>
    </main>

    <footer class="agentharness-footer">
      <a class="agentharness-brand" :href="homeLink"><span class="agentharness-brand-mark">AH</span><span class="agentharness-brand-name">AgentHarness</span></a>
      <p>© {{ new Date().getFullYear() }} AgentHarness</p>
      <div><a :href="guideLink">{{ copy.docs }}</a><a :href="repository">GitHub ↗</a></div>
    </footer>
  </div>
</template>
