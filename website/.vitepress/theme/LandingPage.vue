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
    titleStart: '换个窗口',
    titleAccent: '无感 handoff',
    titleEnd: '接着做。',
    intro: '在 Claude 里问第一句，到 Codex 里直接问下一句。启用钩子后，下一次提问会带入其他窗口新增的公开问答。',
    primary: '连接工具和手机',
    example: '看协作示例',
    zero: {
      metricLabel: '次手动复制',
      heading: '额度用完，\\n问题还在。',
      body: 'Live 在你提交问题时保存原文。即使还没收到回答，也可以到另一个已连接的窗口继续。两个窗口可以同时开着。',
      caption: '钩子自动分享公开提问和最终回答。仅支持 MCP 的客户端可主动读写。',
    },
    manifestoTitle: '新同事也能接着做。',
    manifestoBody: '销售在手机上发来客户的新要求，工程师和营销同事在各自的工具里就能找到原话。',
    handoff: {
      heading: '三个人，\\n同一次验收。',
      body: '客户临时调整试点范围。FDE 下次在 Codex 提问时看到更新，复核数据后写下笔记。营销同事在 Claude Code 里查回销售发来的限制。',
      note: '销售 · FDE · 营销',
      panelTitle: '青禾家居 / 试点验收',
      activities: [
        { actor: '销售', avatar: '销', meta: '手机 · 09:41', text: '只看两家门店的物流工单。客户要求暂停宣传。' },
        { actor: 'FDE', avatar: '工', meta: 'Codex · 09:48', text: '核对过了，50 条建议采纳了 41 条，采纳率 82%。' },
        { actor: '营销', avatar: '营', meta: 'Claude Code · 09:52', text: '已核对销售原话，暂停发布客户案例。' },
      ],
    },
    memory: {
      heading: '记得一句话，\\n就能找回原文。',
      body: '搜索「暂停宣传」查看当时的对话。想留下结论时，你或模型可以给笔记取个名字。新会话能按名称找到它，一个窗口也能查多个任务。',
      note: '直接开始对话，无需先建任务。',
      nodes: ['提问', '最终回答', '共享消息', '任务名', '笔记', '来源'],
      facts: ['查目录', '搜原文', '读笔记'],
    },
    loop: {
      heading: '从电脑开始，\\n带上手机。',
      body: '启动 Live，在可信局域网或 VPN 内扫码加入。电脑需要保持在线。共享服务本身无需模型密钥。',
      note: '默认仅本机可用。请妥善保管邀请链接。',
      steps: [
        { role: 'HOST', verb: '启动 Live', detail: '在源码根目录运行 pnpm start，服务会在后台常驻。' },
        { role: 'TOOLS', verb: '直接提问', detail: '本机工具自动接入。若工具提示信任钩子，请先确认。' },
        { role: 'PHONE', verb: '连接手机', detail: '开启局域网监听，在网页中选择「连接设备」并扫码。' },
        { role: 'CHAT', verb: '继续提问', detail: '在手机上补充要求，再回到电脑上的助手提问。' },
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
    intro: 'Ask the first question in Claude and the next one in Codex. With hooks enabled, your next prompt brings in recent public exchanges from other windows.',
    primary: 'Connect your tools',
    example: 'See an example',
    zero: {
      metricLabel: 'manual copy-pastes',
      heading: 'Out of quota?\\nKeep your question.',
      body: 'Live saves your prompt as you submit it. Even if the first tool stops before answering, you can continue in another connected window. Keep both open.',
      caption: 'Hooks share public prompts and final answers automatically. MCP-only clients can read and post explicitly.',
    },
    manifestoTitle: 'Bring a teammate up to speed.',
    manifestoBody: 'Sales shares an update by phone. Engineering and marketing can find the original message in their own tools.',
    handoff: {
      heading: 'Three people.\\nOne pilot.',
      body: 'The customer changes the scope. The FDE sees the update on the next prompt in Codex, checks the data and saves a note. Marketing looks up the restriction in Claude Code.',
      note: 'Sales · FDE · Marketing',
      panelTitle: 'Qinghe / Pilot review',
      activities: [
        { actor: 'Sales', avatar: 'S', meta: 'Phone · 09:41', text: 'Only logistics tickets from two stores count. The customer paused publicity.' },
        { actor: 'FDE', avatar: 'F', meta: 'Codex · 09:48', text: 'Checked the data. Staff accepted 41 of 50 suggestions, or 82%.' },
        { actor: 'Marketing', avatar: 'M', meta: 'Claude Code · 09:52', text: 'I checked the original message and put the case study on hold.' },
      ],
    },
    memory: {
      heading: 'Find the original\\nby a phrase.',
      body: 'Search for “paused publicity” to find what sales said. You or the model can save a decision under a task name. Look it up in a new session or follow several tasks in one window.',
      note: 'Start talking without creating a task.',
      nodes: ['Prompts', 'Answers', 'Messages', 'Task names', 'Notes', 'Sources'],
      facts: ['Browse', 'Search', 'Read'],
    },
    loop: {
      heading: 'Start on a computer.\\nBring your phone.',
      body: 'Start Live and scan the QR code on a trusted LAN or VPN. Keep the computer online. The sharing service needs no model key.',
      note: 'Local access only by default. Keep your invitation private.',
      steps: [
        { role: 'HOST', verb: 'Start Live', detail: 'Prepare a source checkout and run pnpm start at the repository root.' },
        { role: 'TOOLS', verb: 'Ask a question', detail: 'Live connects local editors automatically. Review any trust prompts in your editor.' },
        { role: 'PHONE', verb: 'Pair a phone', detail: 'Enable LAN access, choose Connect device and scan the code.' },
        { role: 'CHAT', verb: 'Continue', detail: 'Send an update from your phone, then ask your desktop assistant.' },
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
              <small>SHARED HISTORY</small>
            </div>
          </div>
          <div class="agentharness-zero-console-foot">
            <span v-for="rail in ['PUBLIC TURNS', 'NOTES', 'ONE HISTORY']" :key="rail"><i />{{ rail }}</span>
          </div>
        </div>
        <p class="agentharness-zero-caption"><span>00</span>{{ copy.zero.caption }}</p>
      </section>

      <section class="agentharness-manifesto">
        <p class="agentharness-section-label">SHARED HISTORY</p>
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
          <div class="agentharness-frame-foot"><span>PUBLIC MESSAGES</span><span>03 CLIENTS</span></div>
        </div>
      </section>

      <section id="memory" class="agentharness-feature agentharness-feature-memory">
        <div class="agentharness-memory-map" aria-hidden="true">
          <div class="agentharness-memory-halo agentharness-memory-halo-a" />
          <div class="agentharness-memory-halo agentharness-memory-halo-b" />
          <div class="agentharness-memory-center"><span>LIVE</span><i /></div>
          <span v-for="(node, index) in copy.memory.nodes" :key="node" :class="`agentharness-memory-node agentharness-memory-node-${index}`"><i />{{ node }}</span>
          <div class="agentharness-memory-facts">
            <strong>HISTORY</strong>
            <span v-for="fact in copy.memory.facts" :key="fact">{{ fact }}</span>
          </div>
        </div>
        <div class="agentharness-feature-copy">
          <div class="agentharness-feature-index"><span>02</span><i /></div>
          <p class="agentharness-overline">SEARCH AND NOTES</p>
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
