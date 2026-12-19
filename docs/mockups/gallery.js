const $ = (id) => document.getElementById(id)
const ids = Object.keys(screens)
let opt
ids.forEach((id, i) => {
  const s = screens[id]
  if (opt?.label !== s.group) {
    opt = document.createElement('optgroup')
    opt.label = s.group
    $('pages').append(opt)
  }
  opt.append(new Option(String(i + 1).padStart(2, '0') + ' · ' + s.title, id))
})
const nav = [
  ['home', 'Beranda', 'House'],
  ['budgets', 'Budget', 'ChartPie'],
  ['quick', 'Catat', 'Plus'],
  ['reports', 'Laporan', 'ChartNoAxesColumn'],
  ['settings', 'Akun', 'CircleUserRound'],
]
const shortcutsNav = [
  ['accounts', 'Rekening', 'Wallet'],
  ['transactions', 'Transaksi', 'ArrowRightLeft'],
  ['debts', 'Utang & piutang', 'HandCoins'],
  ['goals', 'Tabungan', 'PiggyBank'],
  ['bills', 'Tagihan', 'ReceiptText'],
]
const params = new URLSearchParams(location.search)
let dark = params.has('dark'),
  masked = params.has('mask')
$('state').value = params.get('state') || ''
$('size').value = params.get('size') || 'auto'
document.body.classList.toggle('full', params.has('full'))
const current = () => (ids.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home')
function render(reset = false) {
  const id = current(),
    s = screens[id],
    state = $('state').value
  const palette = dark ? 'dark' : 'light'
  const logo =
    '<div class="logo"><img width="36" height="36" alt="" src="../../public/brand/logo-' +
    palette +
    '.svg">berUang</div>'
  $('theme').textContent = dark ? 'Terang' : 'Gelap'
  $('mask').textContent = masked ? 'Tampilkan' : 'Samarkan'
  $('pages').value = id
  $('frame').className = palette + (masked ? ' masked' : '')
  $('frame').style.width = $('size').value === 'auto' ? '100%' : $('size').value + 'px'
  const priv = s.mode === 'private'
  const navItems = (list) =>
    list
      .map(([key, t, i]) =>
        link(
          key,
          icon(i) + t,
          (key === (list === nav ? s.section : shortcutsNav.some(([k]) => k === id) ? id : s.section)
            ? 'active '
            : '') + key
        )
      )
      .join('')
  const rail =
    '<aside>' +
    logo +
    btn('quick', 'Catat transaksi', 'Plus') +
    navItems(nav.slice(0, 2).concat(nav.slice(3, 4))) +
    '<small>KELOLA</small>' +
    navItems(shortcutsNav) +
    '<div class="spacer"></div>' +
    navItems(nav.slice(4)) +
    '</aside>'
  const top =
    '<header class="top">' +
    link(
      'spaces',
      icon(priv ? 'LockKeyhole' : 'Users', 18) + (priv ? 'Pribadi' : who) + icon('ChevronDown', 16),
      'space'
    ) +
    '<div class="spacer"></div><button data-mask aria-label="Tampilkan atau sembunyikan nominal">' +
    icon(masked ? 'EyeOff' : 'Eye') +
    '</button>' +
    (!priv ? link('activity', icon('Bell') + '<span class="sr">Notifikasi</span>', 'bell') : '') +
    link('settings', priv ? 'S' : 'R', 'avatar') +
    '</header>'
  const heading = state === 'forbidden' ? 'Workspace' : s.title
  const title =
    '<div class="title">' +
    (s.back && state !== 'forbidden'
      ? link(
          s.back,
          icon(s.mode === 'sheet' ? 'X' : 'ArrowLeft') +
            '<span class="sr">' +
            (s.mode === 'sheet' ? 'Tutup' : 'Kembali') +
            '</span>',
          'back'
        )
      : '') +
    '<h1>' +
    heading +
    '</h1>' +
    (state === 'forbidden' ? '' : s.action) +
    '</div>'
  let body = s.body
  if (state === 'loading') body = card('', '<div class="skeleton"><i></i><i></i><i></i><i></i></div>')
  if (state === 'empty')
    body = card(
      '',
      center(
        face('empty'),
        'Belum ada data',
        'Mulai dari ' + s.title.toLowerCase() + '.',
        '<button class="btn primary" data-reset>Mulai</button>'
      )
    )
  if (state === 'failed')
    body = card(
      '',
      center(
        'CircleAlert',
        'Gagal memuat',
        'Periksa koneksi lalu coba lagi.',
        '<button class="btn primary" data-reset>Coba lagi</button>'
      )
    )
  if (state === 'forbidden')
    body = card(
      '',
      center(
        'LockKeyhole',
        'Akses tidak tersedia',
        'Periksa akun atau pilih workspace lain.',
        alt('spaces', 'Pilih workspace')
      )
    )
  if (state === 'offline')
    body = stack(
      note('Offline · Hanya baca. Transaksi belum terkirim.', '', 'WifiOff'),
      ['quick', 'edit', 'income'].includes(id) ? alt('draft', 'Simpan sebagai draf', 'FilePenLine') : '',
      '<div inert class="readonly">' + body + '</div>'
    )
  if (state === 'done') body = stack(note('Berhasil. Data sudah diperbarui.', 'good', 'CircleCheck'), body)
  const main =
    '<main class="' +
    (!body.includes('class="grid"') && id !== 'home' ? 'narrow' : '') +
    '">' +
    title +
    body +
    '</main>'
  let art =
    s.mode === 'auth'
      ? '<div class="access"><section>' + logo + '<h1>' + heading + '</h1>' + body + '</section></div>'
      : '<div class="shell ' +
        s.mode +
        '">' +
        (priv || state === 'forbidden' ? '' : rail) +
        '<div class="page">' +
        (state === 'forbidden' ? '' : top) +
        main +
        '</div>' +
        (priv || state === 'forbidden' ? '' : '<nav>' + navItems(nav) + '</nav>') +
        '</div>'
  art = art.replaceAll('-light.svg', '-' + palette + '.svg')
  if (masked)
    art = art.replace(/[+−]?Rp[\d.]+|\b\d{1,3}(?:\.\d{3})+|\b\d+%/g, (match, index, str) =>
      str.slice(index - 8, index).includes('width:') || str.slice(index - 8, index).includes('height:')
        ? match
        : '••••'
    )
  $('art').dataset.screen = id
  $('art').innerHTML = art
  if (reset) $('frame').scrollTop = 0
  $('art')
    .querySelectorAll('a.back')
    .forEach((el) => (el.title = 'Kembali'))
  document.title = heading + ' · berUang'
}
window.addEventListener('hashchange', () => {
  $('state').value = ''
  render(true)
})
$('pages').onchange = () => (location.hash = $('pages').value)
for (const [id, d] of [
  ['prev', -1],
  ['next', 1],
])
  $(id).onclick = () => (location.hash = ids[(ids.indexOf(current()) + d + ids.length) % ids.length])
$('size').onchange = $('state').onchange = () => render(true)
$('theme').onclick = () => {
  dark = !dark
  render()
}
$('mask').onclick = () => {
  masked = !masked
  render()
}
$('art').onclick = (e) => {
  if (e.target.closest('[data-mask]')) $('mask').click()
  if (e.target.closest('[data-reset]')) {
    $('state').value = ''
    render(true)
  }
}
$('focus').onclick = () => document.body.classList.toggle('full')
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.body.classList.remove('full')
})
render()
