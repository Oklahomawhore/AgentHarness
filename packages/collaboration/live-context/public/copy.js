// @ts-check
/** Browser strings. The selected locale covers accessible names and visible controls together. */
const zh = {
  title: 'AgentHarness Live · 无感 handoff',
  join: '连接任务列表', consent: '连接后可读写全部任务进度。仅连接你信任的电脑。',
  nickname: '显示名', nicknamePhone: '我的手机', nicknameDesktop: '我的电脑', invite: '邀请链接',
  paste: '粘贴电脑提供的邀请链接', connect: '连接并共享', connecting: '正在连接…',
  invalid: '邀请链接无效，请从电脑重新获取。', mismatch: '请直接打开这条邀请链接，连接到对应电脑。',
  network: '无法连接。请检查电脑服务和局域网或 VPN，稍后重试。', close: '关闭', done: '完成任务',
  search: '搜索任务名', recent: '任务进度', empty: '还没有任务。填写任务名和第一条进度即可创建。', noResults: '没有匹配的任务', disconnect: '断开连接',
  prev: '上一页', next: '下一页', find: '搜索任务进度', findTask: '搜索当前任务', unmatched: '没有匹配的消息',
  browse: '查看任务进度', pair: '连接设备', history: '全部任务', welcome: '记录第一条任务进度',
  autoGuide: '填写任务名和进度，也可选择由 AI 整理后发布。',
  guide: '填写任务名和进度。普通对话不会共享。',
  older: '加载更早的消息', latest: '查看新消息', taskName: '任务名', optional: '新建或填写已有任务名',
  prompt: '写下进展、决定或下一步…', mode: '发送方式', ask: 'AI 整理并发布', post: '更新进度',
  send: '发送', shared: '任务进度对所有已连接的客户端可见', back: '返回任务列表', replying: '正在整理进度…',
  sending: '正在发送…', synced: '已连接', offline: '断线重连中',
  service: '生成失败，输入仍在本机。', conflict: '这条消息已处理，请刷新后查看。',
  badInput: '请检查任务名和消息内容。', address: '电脑地址', qr: '设备配对二维码',
  pairLocal: '当前仅限本机。连接手机时，请在可信局域网或 VPN 内以 --host 0.0.0.0 启动。',
  pairLan: '手机连入同一可信局域网或 VPN 后扫码。多个地址时，请选择手机能访问的地址。',
  caution: '持有链接即可读写全部任务。请勿公开转发。', copyLink: '复制邀请链接', copied: '已复制', copy: '复制内容',
  manual: '请选中下方链接并复制', question: '提问', answer: 'AI 回复', noInterface: '未找到局域网地址，请检查网络。',
  message: '消息',
}

/** @type {Record<keyof typeof zh, string>} */
const en = {
  title: 'AgentHarness Live · Seamless handoff',
  join: 'Connect to shared tasks', consent: 'Everyone connected can read and update all tasks. Only join a computer you trust.',
  nickname: 'Display name', nicknamePhone: 'My phone', nicknameDesktop: 'My computer', invite: 'Invitation link',
  paste: 'Paste the invitation from your computer', connect: 'Connect and share', connecting: 'Connecting…',
  invalid: 'Invalid invitation. Get a fresh link from the host.', mismatch: 'Open this invitation directly to reach its host.',
  network: 'Cannot connect. Check the host and your local network or VPN and try again.', close: 'Close', done: 'Complete task',
  search: 'Search task names', recent: 'Task update', empty: 'Enter a task name and its first update to get started.', noResults: 'No matching tasks', disconnect: 'Disconnect',
  prev: 'Previous', next: 'Next', find: 'Search task updates', findTask: 'Search this task', unmatched: 'No matching messages',
  browse: 'Browse updates', pair: 'Connect device', history: 'All tasks', welcome: 'Post the first update',
  autoGuide: 'Name the task and write an update, or ask AI to compose and post it.',
  guide: 'Post an update under a task name. Chats stay in their original apps.',
  older: 'Load earlier messages', latest: 'See new messages', taskName: 'Task name', optional: 'New or existing task name',
  prompt: 'Progress, decisions or next steps…', mode: 'Send mode', ask: 'Compose and post with AI', post: 'Update task',
  send: 'Send', shared: 'Everyone connected can read these task updates', back: 'Back to tasks', replying: 'Composing update…',
  sending: 'Sending…', synced: 'Connected', offline: 'Reconnecting',
  service: 'Generation failed. Your draft is still here.', conflict: 'Already processed. Refresh the conversation.',
  badInput: 'Check the task name and message.', address: 'Computer address', qr: 'Device pairing code',
  pairLocal: 'Local access only. Start with --host 0.0.0.0 on a trusted network or VPN to include your phone.',
  pairLan: 'Scan on the same trusted network or VPN. If multiple addresses appear, pick one reachable from your phone.',
  caution: 'Anyone with this link can read and update all tasks. Keep it private.', copyLink: 'Copy invitation', copied: 'Copied', copy: 'Copy text',
  manual: 'Select and copy the link below', question: 'Question', answer: 'AI reply', noInterface: 'No LAN address. Check your network.',
  message: 'Message',
}

/** Use the OS language with an explicit language override for shared devices. */
export const t = (new URLSearchParams(location.search).get('lang') || navigator.language).startsWith('en') ? en : zh
document.documentElement.lang = t === en ? 'en' : 'zh-CN'
