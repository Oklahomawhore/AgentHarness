/** Browser client. Render peer text as text nodes and keep the invitation in this tab only. */
import { t } from './copy.js'

const $ = id => document.getElementById(id)
const el = (tag, text, name) => {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (name) node.className = name
  return node
}
const label = (node, value) => {
  node.setAttribute('aria-label', value)
  node.title = value
}
document.querySelectorAll('[data-t]').forEach(node => { node.textContent = t[node.dataset.t] })
document.querySelectorAll('[data-label]').forEach(node => label(node, t[node.dataset.label]))
document.querySelectorAll('[data-placeholder]').forEach(node => { node.placeholder = t[node.dataset.placeholder] })

const invitation = /^[\w-]{43}$/
const incoming = location.hash.slice(1)
history.replaceState(null, '', location.pathname + location.search)
const mobile = matchMedia('(max-width: 780px)')
let token = incoming || sessionStorage.getItem('live.token') || ''
let client = sessionStorage.getItem('live.client') || (mobile.matches ? t.nicknamePhone : t.nicknameDesktop)
const tab = incoming ? turnId() : sessionStorage.getItem('live.window') || turnId()
const pages = []
let tasks = []
let task = ''
let revision
let model
let delay
let timer
let generation = 0
let posting = false
let retry
let links = []
let qrUrl
const drafts = new Map()
const fmt = new Intl.DateTimeFormat(document.documentElement.lang, { hour: '2-digit', minute: '2-digit', hour12: false })
function time(iso) {
  const value = new Date(iso)
  const today = new Date().toDateString() === value.toDateString()
  const node = el('time', today ? fmt.format(value) : value.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))
  node.dateTime = iso
  node.title = value.toLocaleString()
  return node
}

// crypto.randomUUID is unavailable on many plain HTTP LAN origins.
function turnId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('')
}
const errors = { 400: t.badInput, 401: t.invalid, 409: t.conflict, 502: t.service, 504: t.service }
async function api(payload, url = '/api') {
  const result = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(payload), redirect: 'error', signal: AbortSignal.timeout(payload.op === 'ask' ? 210000 : 15000),
  })
  if (!result.ok) throw new Error(errors[result.status] || t.network)
  return result.json()
}
function notice(text = '', warning = false) {
  $('notice').classList.toggle('warning', warning)
  $('notice').textContent = text
}
function drawer(open) {
  $('sidebar').classList.toggle('open', open)
  $('backdrop').hidden = !open
  document.querySelector('main').inert = open && mobile.matches
  if (open) $('closeNav').focus()
}
$('openNav').onclick = () => drawer(true)
$('closeNav').onclick = $('backdrop').onclick = () => { drawer(false); $('openNav').focus() }
mobile.onchange = () => drawer(false)
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.isComposing || $('pairDialog').open) return
  if (!$('backdrop').hidden) $('closeNav').click()
  else if (!$('searchBar').hidden) $('clearSearch').click()
})
$('disconnect').onclick = () => {
  sessionStorage.removeItem('live.token')
  sessionStorage.removeItem('live.client')
  sessionStorage.removeItem('live.window')
  location.reload()
}

function topics() {
  const nodes = tasks.map(item => {
    const button = el('button')
    button.className = item.task === task ? 'active' : ''
    if (item.task === task) button.setAttribute('aria-current', 'page')
    button.title = item.task
    button.append(el('strong', item.task), time(item.time), el('small', item.client + ' · ' + item.preview))
    button.onclick = () => select(item.task)
    return button
  })
  $('topics').replaceChildren(...(nodes.length ? nodes : [el('p', $('filter').value.trim() ? t.noResults : t.empty)]))
}
function directory() {
  $('topics').replaceChildren()
  $('pages').hidden = true
  void refresh()
}
$('filter').oninput = () => { pages.length = 0; directory() }
$('prev').onclick = () => { pages.pop(); directory() }
$('next').onclick = () => { pages.push(tasks.at(-1).seq); directory() }

function search(open) {
  $('searchBar').hidden = !open
  $('find').setAttribute('aria-expanded', String(open))
  if (open) $('query').focus()
  else $('query').value = ''
}
function resetHistory() {
  $('intro').hidden = $('unmatched').hidden = $('older').hidden = $('latest').hidden = true
  $('entries').replaceChildren()
  revision = undefined
}
$('query').oninput = () => { resetHistory(); void refresh() }
$('find').onclick = () => {
  if ($('searchBar').hidden) search(true)
  else $('clearSearch').click()
}
$('clearSearch').onclick = () => {
  search(false)
  $('find').focus()
  resetHistory()
  void refresh()
}
function read(range) {
  return api({ op: 'read', task: task || undefined, query: $('query').value.trim() || undefined, ...range })
}
function mode() {
  const note = !task && $('mode').value === 'note'
  $('mode').hidden = Boolean(task)
  $('back').hidden = !task
  $('topic').hidden = !note
  $('topic').required = note
  $('topic').placeholder = t.optional
  $('guidance').textContent = model ? t.autoGuide : t.guide
  $('send').disabled = posting || !$('prompt').value.trim() || (note && !$('topic').value.trim())
}
function select(next) {
  drafts.set(task, { text: $('prompt').value, title: $('topic').value, mode: $('mode').value, retry })
  task = next
  const draft = drafts.get(task)
  retry = draft?.retry
  $('prompt').value = draft?.text || ''
  $('topic').value = draft?.title || ''
  $('mode').value = draft?.mode === 'note' || draft?.mode === 'send' ? draft.mode : model ? 'ask' : 'send'
  $('title').textContent = task || t.history
  $('title').title = task
  $('query').placeholder = task ? t.findTask : t.find
  label($('query'), $('query').placeholder)
  label($('find'), $('query').placeholder)
  if (task) $('all').removeAttribute('aria-current')
  else $('all').setAttribute('aria-current', 'page')
  search(false)
  resetHistory()
  drawer(false)
  notice()
  topics()
  autosize()
  void refresh()
}
$('all').onclick = $('back').onclick = () => {
  $('filter').value = ''
  pages.length = 0
  select('')
  if (!mobile.matches) $('prompt').focus()
}
$('mode').onchange = () => {
  mode()
  if (!$('topic').hidden) $('topic').focus()
}
$('topic').oninput = mode
function autosize() {
  $('prompt').style.height = 'auto'
  $('prompt').style.height = $('prompt').scrollHeight + 'px'
  mode()
}
$('prompt').oninput = autosize
$('prompt').onkeydown = event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !mobile.matches) {
    event.preventDefault()
    if (!$('send').disabled) $('composer').requestSubmit()
  }
}

async function copyText(text) {
  if (navigator.clipboard) {
    try { await navigator.clipboard.writeText(text); return true } catch { /* Try selected text on browsers without clipboard permission. */ }
  }
  const temp = el('textarea')
  temp.value = text
  temp.readOnly = true
  ;($('pairDialog').open ? $('pairDialog') : document.body).append(temp)
  temp.select()
  try { return document.execCommand('copy') } finally { temp.remove() }
}
function avatar(name) {
  const letters = name.split(/[ ·]/)[0].slice(0, 2).toUpperCase()
  const node = el('span', letters, 'avatar')
  node.dataset.color = String([...name].reduce((value, c) => value + c.codePointAt(0), 0) % 5)
  node.setAttribute('aria-hidden', 'true')
  return node
}
function row(item) {
  const article = el('article')
  article.dataset.seq = item.seq
  const by = el('div', undefined, 'by')
  const copy = el('button', undefined, 'icon')
  label(copy, t.copy)
  copy.innerHTML = '<svg aria-hidden="true"><use href="#copyIcon"/></svg>'
  const kind = item.role === 'assistant' ? t.answer : item.role === 'user' ? t.question : t.message
  by.append(el('b', item.client), el('span', item.task ? t.recent : kind), time(item.time), copy)
  const content = el('p', item.text)
  copy.onclick = async () => {
    if (await copyText(item.text)) notice(t.copied)
    else window.getSelection()?.selectAllChildren(content)
  }
  article.append(avatar(item.client), by)
  if (item.task && !task) {
    const tag = el('button', item.task, 'note-tag')
    tag.title = item.task
    tag.onclick = () => select(item.task)
    article.append(tag)
  }
  article.append(content)
  return article
}
function bottom() {
  $('scroll').scrollTop = $('scroll').scrollHeight
  $('latest').hidden = true
}
$('latest').onclick = bottom
const nearEnd = () => $('scroll').scrollHeight - $('scroll').clientHeight - $('scroll').scrollTop < 72
$('scroll').onscroll = () => { if (nearEnd()) $('latest').hidden = true }
$('older').onclick = async () => {
  const current = task
  const first = $('entries').firstElementChild
  if (!first) return
  $('older').disabled = true
  try {
    const page = await read({ before: Number(first.dataset.seq) })
    if (current !== task || !first.isConnected) return
    const y = first.getBoundingClientRect().top
    $('entries').prepend(...page.messages.map(row))
    $('older').hidden = !page.more
    $('scroll').scrollTop += first.getBoundingClientRect().top - y
  } catch { notice(t.network, true) } finally { $('older').disabled = false }
}

function schedule() {
  clearTimeout(timer)
  if (!document.hidden) timer = setTimeout(refresh, delay)
}
function updateModel(enabled) {
  if (enabled !== model) {
    model = enabled
    $('ask').disabled = $('ask').hidden = !model
    if ($('mode').value !== 'note') $('mode').value = model ? 'ask' : 'send'
    mode()
  }
}
async function refresh() {
  const current = ++generation
  clearTimeout(timer)
  try {
    const data = await api({ op: 'list', query: $('filter').value.trim() || undefined, before: pages.at(-1) })
    if (current !== generation) return
    delay = data.refreshMs
    updateModel(data.model)
    if (!$('topics').childElementCount || revision !== data.latest) {
      tasks = data.tasks
      topics()
      $('pages').hidden = !data.more && !pages.length
      $('prev').disabled = !pages.length
      $('next').disabled = !data.more
    }
    if (revision !== data.latest) {
      const after = Number($('entries').lastElementChild?.dataset.seq || 0)
      const page = await read({ after })
      if (current !== generation) return
      $('intro').hidden = Boolean(data.latest || $('query').value.trim())
      $('history').hidden = !$('intro').hidden
      $('unmatched').hidden = Boolean(after || page.messages.length)
      const stick = nearEnd() || !after
      const nodes = page.messages.map(row)
      if (!after || page.more) {
        $('entries').replaceChildren(...nodes)
        $('older').hidden = !page.more
      } else $('entries').append(...nodes)
      revision = data.latest
      if (stick) bottom()
      else if (nodes.length) $('latest').hidden = false
    }
    $('status').textContent = t.synced
    $('status').classList.remove('offline')
  } catch (error) {
    if (current !== generation) return
    $('status').textContent = error.message === t.invalid ? t.invalid : t.offline
    $('status').classList.add('offline')
  } finally { if (current === generation) schedule() }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearTimeout(timer)
  else if (!$('workspace').hidden) void refresh()
})
window.addEventListener('online', () => { if (!$('workspace').hidden) void refresh() })

$('composer').onsubmit = async event => {
  event.preventDefault()
  if (posting || $('send').disabled) return
  const original = task
  const op = !task && $('mode').value === 'ask' ? 'ask' : 'send'
  const name = task || ($('mode').value === 'note' ? $('topic').value.trim() : undefined)
  const text = $('prompt').value.trim()
  const fields = op === 'ask' ? { op, client, window: tab, prompt: text } : { op, client, task: name, text }
  const key = JSON.stringify(fields)
  retry = retry?.key === key ? retry : { key, turn: turnId() }
  posting = true
  $('prompt').readOnly = $('topic').readOnly = $('mode').disabled = true
  mode()
  notice(op === 'ask' ? t.replying : t.sending)
  try {
    await api({ ...fields, turn: retry.turn })
    drafts.delete(original)
    if (original === task) {
      retry = undefined
      $('prompt').value = $('topic').value = ''
      if (!task && name) $('mode').value = model ? 'ask' : 'send'
      notice()
      if (!$('searchBar').hidden) { search(false); resetHistory() }
      await refresh()
      bottom()
    }
  } catch (error) {
    if (original === task) notice(Object.values(errors).includes(error.message) ? error.message : t.network, true)
  } finally {
    posting = false
    $('prompt').readOnly = $('topic').readOnly = $('mode').disabled = false
    autosize()
  }
}

function showLink() {
  const current = links[Number($('address').value)]
  if (qrUrl) URL.revokeObjectURL(qrUrl)
  qrUrl = URL.createObjectURL(new Blob([current.qr], { type: 'image/svg+xml' }))
  $('qrImage').src = qrUrl
  $('manualLink').hidden = true
  $('copy').lastElementChild.textContent = t.copyLink
}
$('pair').onclick = async () => {
  try {
    ;({ links } = await api({}, '/pair'))
    if (!links.length) return notice(t.noInterface, true)
    const local = new URL(links[0].link).hostname === '127.0.0.1'
    $('pairGuide').textContent = local ? t.pairLocal : t.pairLan
    $('address').replaceChildren(...links.map((entry, index) => new Option(new URL(entry.link).host, String(index))))
    $('address').hidden = links.length <= 1
    $('qrImage').hidden = local
    showLink()
    $('pairDialog').showModal()
  } catch { notice(t.network, true) }
}
$('address').onchange = showLink
$('closePair').onclick = () => $('pairDialog').close()
$('pairDialog').onclose = () => {
  URL.revokeObjectURL(qrUrl)
  $('manualLink').value = ''
  links = []
}
$('copy').onclick = async () => {
  const value = links[Number($('address').value)].link
  const copied = await copyText(value)
  $('copy').lastElementChild.textContent = copied ? t.copied : t.manual
  if (!copied) {
    $('manualLink').hidden = false
    $('manualLink').value = value
    $('manualLink').select()
  }
}

async function connect() {
  const button = $('join').querySelector('button')
  button.disabled = true
  button.textContent = t.connecting
  try {
    const data = await api({ op: 'list' })
    sessionStorage.setItem('live.token', token)
    sessionStorage.setItem('live.client', client)
    sessionStorage.setItem('live.window', tab)
    delay = data.refreshMs
    tasks = data.tasks
    updateModel(data.model)
    $('welcome').hidden = true
    $('workspace').hidden = false
    $('me').textContent = client
    $('badge').replaceWith(avatar(client))
    $('status').textContent = t.synced
    select('')
  } catch (error) {
    $('joinError').textContent = error.message === t.invalid ? t.invalid : t.network
    $('welcome').hidden = false
    $('keyField').hidden = false
  } finally {
    button.disabled = false
    button.textContent = t.connect
  }
}
$('join').onsubmit = event => {
  event.preventDefault()
  const value = $('key').value.trim()
  if (value) {
    try {
      const url = new URL(value)
      if (url.origin !== location.origin) return void ($('joinError').textContent = t.mismatch)
      token = url.hash.slice(1)
    } catch { token = value }
  }
  client = $('nickname').value.trim()
  if (!client || !invitation.test(token)) return void ($('joinError').textContent = t.invalid)
  void connect()
}
$('nickname').value = client
$('destination').textContent = location.host
$('keyField').hidden = invitation.test(token)
if (token && (!incoming || location.hostname === '127.0.0.1')) void connect()
else $('welcome').hidden = false
