// @ts-check
/** Browser strings. The selected locale covers accessible names and visible controls together. */
const zh = {
  title: 'AgentHarness Live · 无感 handoff',
  join: '连接共享对话', consent: '连接后，所有成员和 AI 工具都能读写全部公开对话和笔记。仅连接你信任的电脑。',
  nickname: '在对话中显示为', nicknamePhone: '我的手机', nicknameDesktop: '我的电脑', invite: '邀请链接',
  paste: '粘贴电脑提供的邀请链接', connect: '连接并共享', connecting: '正在连接…',
  invalid: '邀请链接无效，请从电脑重新获取。', mismatch: '请直接打开这条邀请链接，连接到对应电脑。',
  network: '无法连接。请检查电脑服务和局域网或 VPN，稍后重试。', close: '关闭', save: '写笔记',
  search: '搜索任务名', recent: '任务笔记', empty: '还没有笔记。对话中选择「写笔记」即可保存。', noResults: '没有匹配的任务', disconnect: '断开连接',
  prev: '上一页', next: '下一页', find: '搜索对话和笔记', findTask: '搜索当前任务的笔记', unmatched: '没有匹配的消息',
  browse: '查看对话和笔记', pair: '连接设备', history: '共享对话', welcome: '换个窗口，接着做',
  autoGuide: '直接提问，AI 可以参考其他窗口的公开对话。你和 AI 都可以把重要内容记到某个任务下。',
  guide: '直接发消息，已连接的窗口会看到更新。想单独保留某条内容时，选择「写笔记」。',
  older: '加载更早的消息', latest: '查看新消息', taskName: '任务名', optional: '给笔记起个任务名，或填写已有名称',
  prompt: '写下问题或补充内容…', mode: '发送方式', ask: '请 AI 回复', post: '发消息',
  send: '发送', shared: '此处的对话对所有已连接的客户端可见', back: '返回共享对话', replying: '正在生成回复…',
  sending: '正在发送…', synced: '已连接', offline: '断线重连中',
  service: 'AI 暂时无法回复，原文已保留。可重试或切换其他客户端。', conflict: '这条消息已处理，请刷新后查看。',
  badInput: '请检查任务名和消息内容。', address: '电脑地址', qr: '设备配对二维码',
  pairLocal: '当前仅限本机。连接手机时，请在可信局域网或 VPN 内以 --host 0.0.0.0 启动。',
  pairLan: '手机连入同一可信局域网或 VPN 后扫码。多个地址时，请选择手机能访问的地址。',
  caution: '持有链接即可读写所有对话和笔记。请勿公开转发。', copyLink: '复制邀请链接', copied: '已复制', copy: '复制内容',
  manual: '请选中下方链接并复制', question: '提问', answer: 'AI 回复', noInterface: '未找到局域网地址，请检查网络。',
  message: '消息',
}

/** @type {Record<keyof typeof zh, string>} */
const en = {
  title: 'AgentHarness Live · Seamless handoff',
  join: 'Connect to shared conversations', consent: 'Everyone connected can read and write all shared messages and notes. Only join a computer you trust.',
  nickname: 'Display name', nicknamePhone: 'My phone', nicknameDesktop: 'My computer', invite: 'Invitation link',
  paste: 'Paste the invitation from your computer', connect: 'Connect and share', connecting: 'Connecting…',
  invalid: 'Invalid invitation. Get a fresh link from the host.', mismatch: 'Open this invitation directly to reach its host.',
  network: 'Cannot connect. Check the host and your local network or VPN and try again.', close: 'Close', save: 'Save note',
  search: 'Search task names', recent: 'Task notes', empty: 'No notes yet. Choose Save note in the conversation to keep one.', noResults: 'No matching tasks', disconnect: 'Disconnect',
  prev: 'Previous', next: 'Next', find: 'Search messages and notes', findTask: 'Search this task’s notes', unmatched: 'No matching messages',
  browse: 'Conversations and notes', pair: 'Connect device', history: 'Shared conversation', welcome: 'Pick up where you left off',
  autoGuide: 'Ask directly. AI can refer to the shared conversation. You and the AI can also save notes by task name.',
  guide: 'Send a message to connected clients. Choose Save note to keep something under a task name.',
  older: 'Load earlier messages', latest: 'See new messages', taskName: 'Task name', optional: 'Use a new or existing task name',
  prompt: 'Ask a question or share an update…', mode: 'Send mode', ask: 'Ask AI', post: 'Post message',
  send: 'Send', shared: 'All connected clients can read this conversation', back: 'Back to conversation', replying: 'Writing a reply…',
  sending: 'Sending…', synced: 'Connected', offline: 'Reconnecting',
  service: 'AI reply unavailable. Your text is preserved. Try again or switch clients.', conflict: 'Already processed. Refresh the conversation.',
  badInput: 'Check the task name and message.', address: 'Computer address', qr: 'Device pairing code',
  pairLocal: 'Local access only. Start with --host 0.0.0.0 on a trusted network or VPN to include your phone.',
  pairLan: 'Scan on the same trusted network or VPN. If multiple addresses appear, pick one reachable from your phone.',
  caution: 'Anyone with this link can read and write every message and note. Keep it private.', copyLink: 'Copy invitation', copied: 'Copied', copy: 'Copy text',
  manual: 'Select and copy the link below', question: 'Question', answer: 'AI reply', noInterface: 'No LAN address. Check your network.',
  message: 'Message',
}

/** Use the OS language with an explicit language override for shared devices. */
export const t = (new URLSearchParams(location.search).get('lang') || navigator.language).startsWith('en') ? en : zh
document.documentElement.lang = t === en ? 'en' : 'zh-CN'
