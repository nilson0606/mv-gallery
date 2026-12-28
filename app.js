'use strict'
const $ = id => document.getElementById(id)
const frame = $('playerFrame')
const mkBtn = (title, fn) => {
  const b = document.createElement('button')
  b.textContent = title
  b.onclick = fn
  return b
}

let catalog = null, items = [], shown = [], picked = new Set(), playlist = [], index = 0, timer, busy = false, initialDeepLinked = false, preferInline = false

const isPhone = () => window.matchMedia('(max-width: 620px), (max-height: 520px) and (pointer: coarse)').matches

const clock = s => Math.floor(Math.round(s) / 60) + ':' + String(Math.round(s) % 60).padStart(2, '0')
const date = n => new Date(n).toLocaleDateString('sv-SE').replaceAll('-', '.')
const size = n => (n / 1048576).toFixed(1) + ' MB'
const drivePreview = id => `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`
const driveView = id => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`

function flash(text) {
  clearTimeout(timer)
  $('toast').querySelector('span').textContent = text
  $('toast').hidden = false
  timer = setTimeout(() => $('toast').hidden = true, 4800)
}

function counts() {
  const n = picked.size
  $('selected').textContent = '已選 ' + n + ' 首'
  $('selected').classList.toggle('active', n > 0)
  $('play').disabled = !n || busy
  $('all').checked = n > 0 && n === shown.length
  $('all').indeterminate = n > 0 && n < shown.length
  $('all').disabled = busy || !shown.length
  $('refresh').disabled = busy
}

function paint() {
  const q = $('search').value.trim().normalize('NFKC').toLowerCase()
  shown = items.filter(x => x.title.normalize('NFKC').toLowerCase().includes(q))
  const sort = $('sort').value
  if (sort === 'title') shown.sort((a, b) => a.title.localeCompare(b.title, 'zh-Hant'))
  else if (sort === 'old') shown.sort((a, b) => a.modified - b.modified)
  else if (sort === 'time') shown.sort((a, b) => b.duration - a.duration)
  else shown.sort((a, b) => b.modified - a.modified)
  picked = new Set(shown.filter(x => picked.has(x.id)).map(x => x.id))
  $('count').textContent = shown.length + ' 首'
  const frag = document.createDocumentFragment()
  for (const [i, item] of shown.entries()) {
    const card = $('card').content.firstElementChild.cloneNode(true)
    const cb = card.querySelector('input'), img = card.querySelector('img')
    cb.checked = picked.has(item.id)
    cb.setAttribute('aria-label', '選取 ' + item.title)
    cb.onchange = () => { if (cb.checked) picked.add(item.id); else picked.delete(item.id); counts() }
    if (i < 12) img.loading = 'eager'
    img.onerror = () => { img.hidden = true }
    img.src = item.cover
    card.querySelector('time').textContent = clock(item.duration)
    card.querySelector('h2').textContent = item.title
    card.querySelector('.source').textContent = item.driveId ? 'Google Drive' : '上傳中'
    card.querySelector('.date').textContent = date(item.modified)
    card.title = item.title + ' · ' + size(item.size)
    for (const a of card.querySelectorAll('a.poster, a.one')) {
      a.title = item.driveId ? '播放 ' + item.title : '此影片尚未上傳至 Google Drive'
      a.setAttribute('aria-label', a.title)
      a.href = item.driveId ? driveView(item.driveId) : '#'
      a.onclick = e => {
        if (!item.driveId) {
          e.preventDefault()
          flash('這部影片還在背景上傳至 Google Drive，請稍後重新整理')
          return
        }
        if (isPhone() || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
        e.preventDefault()
        start(shown, item.id)
      }
    }
    frag.append(card)
  }
  $('grid').replaceChildren(frag)
  $('empty').hidden = !!shown.length
  $('message').textContent = q ? '找不到符合的歌曲' : '尚未有已上傳的 MV'
  counts()
}

async function reload(announce = false) {
  busy = true
  counts()
  $('refresh').classList.add('spinning')
  try {
    const res = await fetch('./catalog.json?t=' + Date.now(), { cache: 'no-store' })
    if (!res.ok) throw Error('HTTP ' + res.status)
    catalog = await res.json()
    items = Array.isArray(catalog.items) ? catalog.items : []
    const fl = $('driveFolderLink')
    if (catalog.folderUrl) {
      fl.href = catalog.folderUrl
      if (isPhone()) fl.removeAttribute('target')
      else fl.target = '_blank'
      fl.hidden = false
    } else fl.hidden = true
    paint()
    if (!initialDeepLinked) {
      initialDeepLinked = true
      const want = new URLSearchParams(location.search).get('song')
      if (want) {
        const hit = items.find(x => x.id === want)
        if (hit && hit.driveId) start(items, hit.id)
      }
    }
    if (announce) flash('片庫已更新，共 ' + items.length + ' 首')
  } catch (e) {
    if (!items.length) {
      $('empty').hidden = false
      $('message').textContent = location.protocol === 'file:'
        ? '請雙擊「預覽雲端片庫.cmd」，或開啟 GitHub Pages 網址以檢視片庫。'
        : '無法讀取 catalog.json，請確認檔案是否存在後重新整理。'
    }
    flash('讀取失敗，請稍後再試')
  } finally {
    $('refresh').classList.remove('spinning')
    busy = false
    counts()
  }
}

function start(list, focusId = null) {
  if (focusId) {
    const clicked = list.find(x => x.id === focusId)
    if (!clicked || !clicked.driveId) {
      flash('這部影片還在背景上傳至 Google Drive，請稍後重新整理')
      return
    }
  }
  const playable = list.filter(x => x.driveId)
  if (!playable.length) {
    flash('選取的影片尚未上傳至 Google Drive，請稍後重新整理')
    return
  }
  preferInline = false
  playlist = playable
  $('player').showModal()
  $('queue').replaceChildren(...playlist.map((x, i) => mkBtn((i + 1) + '　' + x.title, () => jump(i))))
  const multi = playlist.length > 1
  $('queue').hidden = !multi
  $('queueHint').hidden = !multi
  document.querySelector('.transport').hidden = !multi
  const startIdx = focusId ? Math.max(0, playable.findIndex(x => x.id === focusId)) : 0
  jump(startIdx)
}

function syncStage(x) {
  const od = $('openDrive')
  if (isPhone()) od.removeAttribute('target')
  else od.target = '_blank'
  const phoneMode = isPhone() && !preferInline
  $('player').classList.toggle('stage-mode', phoneMode)
  if (phoneMode) {
    $('mobileStage').hidden = false
    $('stagePoster').src = x.cover
    $('stagePosterLink').href = driveView(x.driveId)
    $('stageLaunch').href = driveView(x.driveId)
    $('stageDuration').textContent = clock(x.duration)
    frame.hidden = true
    frame.src = 'about:blank'
    $('inlineSwitchBar').hidden = true
    $('queueHint').textContent = '點上方按鈕進 Google Drive 乾淨觀看，看完返回點「下一首」或下方歌單切換'
  } else {
    $('mobileStage').hidden = true
    frame.hidden = false
    const target = drivePreview(x.driveId)
    if (frame.src !== target) frame.src = target
    $('inlineSwitchBar').hidden = !isPhone()
    $('inlineOpenDrive').href = driveView(x.driveId)
    $('queueHint').textContent = 'Google Drive 內嵌播放不支援自動跳首，播完請按「下一首」或點下方歌單切換'
  }
}

function jump(i) {
  if (!playlist[i]) return
  index = i
  const x = playlist[i]
  $('playing').textContent = x.title
  $('playingInfo').textContent = 'Google Drive　·　' + x.file + '　·　' + size(x.size)
  $('openDrive').href = driveView(x.driveId)
  $('position').textContent = (i + 1) + ' / ' + playlist.length
  $('prev').disabled = !i
  $('next').disabled = i === playlist.length - 1
  const list = $('queue')
  Array.from(list.children).forEach((el, j) => el.classList.toggle('now', i === j))
  if (!list.hidden && list.children[i]) {
    list.scrollTop = list.children[i].offsetTop - list.children[0].offsetTop
  }
  syncStage(x)
}

async function copyShareLink() {
  const x = playlist[index]
  if (!x) return
  const url = new URL(location.href)
  url.search = '?song=' + encodeURIComponent(x.id)
  url.hash = ''
  const text = url.toString()
  try {
    await navigator.clipboard.writeText(text)
    flash('已複製《' + x.title + '》的分享連結')
  } catch {
    const tmp = document.createElement('textarea')
    tmp.value = text
    tmp.style.position = 'fixed'
    tmp.style.opacity = '0'
    document.body.append(tmp)
    tmp.select()
    const ok = document.execCommand('copy')
    tmp.remove()
    flash(ok ? '已複製《' + x.title + '》的分享連結' : text)
  }
}

function chosen() { return shown.filter(x => picked.has(x.id)) }

function init() {
  $('search').oninput = paint
  $('sort').onchange = paint
  $('all').onchange = () => {
    picked = $('all').checked ? new Set(shown.map(x => x.id)) : new Set()
    for (const c of $('grid').querySelectorAll('input')) c.checked = $('all').checked
    counts()
  }
  $('play').onclick = () => start(chosen())
  $('next').onclick = () => jump(index + 1)
  $('prev').onclick = () => jump(index - 1)
  $('shareSong').onclick = copyShareLink
  $('stageInline').onclick = () => { preferInline = true; if (playlist[index]) syncStage(playlist[index]) }
  $('stageBack').onclick = () => { preferInline = false; if (playlist[index]) syncStage(playlist[index]) }
  $('player').onclose = () => {
    playlist = []
    preferInline = false
    $('mobileStage').hidden = true
    $('inlineSwitchBar').hidden = true
    frame.hidden = false
    frame.src = 'about:blank'
    $('player').classList.remove('stage-mode')
  }
  $('refresh').onclick = () => reload(true)
  $('dismiss').onclick = () => $('toast').hidden = true
  for (const b of document.querySelectorAll('.close')) b.onclick = () => b.closest('dialog').close()
  for (const d of document.querySelectorAll('dialog')) d.onclick = e => {
    const r = d.getBoundingClientRect()
    if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) d.close()
  }
  document.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]')) return
    if (e.key === '/' && e.target !== $('search')) { e.preventDefault(); $('search').focus() }
  })
  window.addEventListener('pageshow', e => { if (e.persisted && !items.length) reload() })
  reload()
}

if (location.protocol === 'file:') {
  $('message').textContent = '請雙擊「預覽雲端片庫.cmd」，或開啟 GitHub Pages 網址以檢視片庫。'
  $('refresh').onclick = () => location.reload()
} else init()
