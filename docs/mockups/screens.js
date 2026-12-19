// Editable artboards. All names, values and dates are illustrative.
const screens = {}
let group, section
function add(id, title, body, back = '', mode = '', action = '') {
  screens[id] = { title, body, back, mode, action, group, section }
}
const icon = (id, size = 20) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[id]}</svg>`
const link = (id, body, cls = '') =>
  id ? `<a href="#${id}" class="${cls}">${body}</a>` : `<div class="${cls}">${body}</div>`
const btn = (id, label, i = '', cls = 'primary') => link(id, (i ? icon(i, 18) : '') + label, 'btn ' + cls)
const alt = (id, label, i) => btn(id, label, i, 'alt')
const danger = (id, label) => btn(id, label, '', 'danger')
const groupOf = (...items) => '<div class="group">' + items.join('') + '</div>'
const stack = (...items) => '<div class="stack">' + items.join('') + '</div>'
const grid = (a, b) => '<div class="grid">' + a + b + '</div>'
const head = (title, id, label = 'Lihat semua') =>
  `<div class="head"><h2>${title}</h2>${id ? link(id, label + icon('ChevronRight', 16), 'more') : ''}</div>`
const card = (title, body, id, label) => `<section>${title ? head(title, id, label) : ''}${body}</section>`
const note = (text, type = '', i = 'Info') =>
  `<div class="note ${type}">${icon(i, 18)}<span>${text}</span></div>`
const tip = (text) => '<p>' + text + '</p>'
const tag = (text, cls = '') => `<span class="tag ${cls}">${text}</span>`
const row = (i, name, sub = '', value = '', id = '', cls = '') =>
  link(
    id,
    `${i ? '<span class="tile">' + icon(i) + '</span>' : ''}<div class="grow"><b>${name}</b>${
      sub ? '<small>' + sub + '</small>' : ''
    }</div>${value ? '<b class="value ' + cls + '">' + value + '</b>' : ''}${
      id && !value ? icon('ChevronRight', 16) : ''
    }`,
    'row'
  )
const field = (name, value, kind = '', id = '') =>
  link(id, `<small>${name}</small><div class="input">${value}${kind ? icon(kind, 18) : ''}</div>`, 'field')
const pick = (title, value, id) => field(title, value, 'ChevronDown', id)
const pair = (a, b) => '<div class="pair">' + a + b + '</div>'
const date = (title = 'Tanggal', v = '19 Des 2026') => field(title, v, 'CalendarDays')
const amount = (v = '150.000', name = 'Nominal') => field(name, 'Rp' + v)
const toggle = (title, on = true, sub = '') =>
  row(
    '',
    title,
    sub,
    '<span class="toggle ' + (on ? 'on' : '') + '" aria-label="' + (on ? 'Aktif' : 'Nonaktif') + '"></span>'
  )
const tabs = (list, active = 0) =>
  '<div class="tabs">' +
  list.map(([name, id], i) => link(id, name, i === active ? 'active' : '')).join('') +
  '</div>'
const stat = (label, value, sub = '') =>
  `<div class="stat"><small>${label}</small><strong>${value}</strong>${sub ? tip(sub) : ''}</div>`
const bar = (n) => `<div class="bar"><i style="width:${n}%"></i></div>`
const progress = (i, name, sub, value, n, id) => link(id, row(i, name, sub, value) + bar(n), 'progress')
const face = (kind) => `<img class="mascot" src="../../public/mascot/${kind}-light.svg" alt="">`
const center = (i, title, desc, actions) =>
  `<div class="center">${i.startsWith('<') ? i : icon(i, 40)}<h2>${title}</h2>${tip(desc)}${actions}</div>`
const form = (...parts) => card('', stack(...parts))
const flow = (id, title, back, ...parts) => add(id, title, form(...parts), back, 'sheet')
const confirm = (id, title, back, copy, action, target) =>
  flow(id, title, back, note(copy, 'bad', 'TriangleAlert'), danger(target, action), alt(back, 'Batal'))
const calendar = alt('range', 'Desember 2026', 'CalendarDays')
const bank = pick('Rekening', 'Bank Utama', 'accounts')
const category = pick('Kategori', 'Belanja dapur', 'categories')
const envelope = pick('Budget', 'Belanja dapur', 'choose')
const memo = field('Catatan (opsional)', 'Belanja mingguan')
const who = 'Keluarga Raka'
const period = '1–31 Des 2026'
const save = btn('saved', 'Simpan', 'Check')
const txs =
  row('ShoppingBasket', 'Pasar Minggu', 'Belanja dapur · Hari ini', '−Rp150.000', 'transaction') +
  row('TrainFront', 'Kartu perjalanan', 'Transportasi · Kemarin', '−Rp80.000', 'transaction') +
  row('BriefcaseBusiness', 'Honor proyek', 'Pemasukan · 16 Des', '+Rp2.000.000', 'transaction', 'good') +
  row('ArrowRightLeft', 'Ke Dompet tunai', 'Transfer · 15 Des', 'Rp300.000', 'transfer-detail')
const budgets =
  progress('ShoppingBasket', 'Belanja dapur', 'Terpakai 65%', 'Sisa Rp700.000', 65, 'budget') +
  progress('BusFront', 'Transportasi', 'Terpakai 40%', 'Sisa Rp600.000', 40, 'budget') +
  progress('House', 'Rumah', 'Terpakai 80%', 'Sisa Rp300.000', 80, 'budget')
const bills =
  row('Wifi', 'Internet rumah', '22 Des · 3 hari lagi', 'Rp325.000', 'bill') +
  row('Zap', 'Listrik', '26 Des · 7 hari lagi', 'Rp450.000', 'bill')
const chart = `<figure class="trend"><svg viewBox="0 0 328 74" preserveAspectRatio="none" role="img" aria-label="Saldo naik turun dan berakhir di Rp12.450.000"><path d="M0 61H328 M0 33H328 M0 5H328" stroke="currentColor" opacity=".2" stroke-dasharray="3 4"/><path d="M0 56L20 50 36 54 54 39 72 44 90 39 108 47 126 33 144 36 162 21 180 27 198 23 216 37 234 31 252 35 270 18 288 23 306 9 323 13" stroke="currentColor" stroke-width="2.25" vector-effect="non-scaling-stroke" stroke-linejoin="round" fill="none"/><circle cx="323" cy="13" r="4" fill="currentColor"/></svg><figcaption><span>1 Des</span><span>7 Des</span><span>13 Des</span><span>19 Des</span></figcaption></figure>`
const hero = `<section class="hero"><div class="head"><span>Saldo rekening</span><button data-mask aria-label="Sembunyikan nominal">${icon(
  'Eye'
)}</button></div><strong>Rp12.450.000</strong>${chart}<div class="flows">${row(
  'ArrowDownLeft',
  'Pemasukan',
  'Rp8.000.000'
)}${row('ArrowUpRight', 'Pengeluaran', 'Rp3.100.000')}</div></section>`
const shortcuts =
  '<div class="shortcuts">' +
  [
    ['Wallet', 'Rekening', 'accounts'],
    ['HandCoins', 'Utang', 'debts'],
    ['PiggyBank', 'Tabungan', 'goals'],
    ['ReceiptText', 'Tagihan', 'bills'],
  ]
    .map(([i, t, id]) => link(id, icon(i, 22) + t))
    .join('') +
  '</div>'
section = 'home'
group = 'Ringkasan'
add(
  'home',
  'Beranda',
  grid(
    stack(hero, shortcuts, card('Transaksi terbaru', txs, 'transactions')),
    stack(card('Budget bulan ini', budgets, 'budgets'), card('Tagihan mendatang', bills, 'bills'))
  ),
  '',
  '',
  calendar
)
add(
  'private',
  'Beranda pribadi',
  stack(
    note('Hanya Anda yang dapat melihat rincian ini.', '', 'LockKeyhole'),
    card(
      'Dompet pribadi',
      stat('Saldo rekening', 'Rp1.500.000') +
        row('ArrowDownLeft', 'Dana dari keluarga', 'Transfer masuk', 'Rp1.500.000', 'received')
    ),
    alt('return', 'Kembalikan dana', 'Undo2')
  ),
  'spaces',
  'private'
)
flow(
  'saved',
  'Tersimpan',
  'home',
  center(
    'CircleCheck',
    'Perubahan tersimpan',
    'Data terbaru sudah tersedia di workspace ini.',
    btn('home', 'Ke beranda')
  )
)
group = 'Akses awal'
const email = field('Email', 'raka@example.test', 'Mail')
const pass = field('Kata sandi', '••••••••••', 'Eye')
const auth = (id, t, ...parts) => add(id, t, stack(...parts), '', 'auth')
auth(
  'login',
  'Selamat datang',
  alt('onboard', 'Lanjutkan dengan Google', 'LogIn'),
  '<small class="divider">atau masuk dengan email</small>',
  email,
  pass,
  link('reset', 'Lupa kata sandi?', 'more'),
  btn('home', 'Masuk'),
  alt('register', 'Buat akun')
)
auth(
  'login-error',
  'Periksa data masuk',
  email,
  pass,
  note('Email atau kata sandi tidak sesuai. Coba kembali.', 'bad', 'CircleAlert'),
  btn('login', 'Coba lagi'),
  alt('reset', 'Lupa kata sandi?')
)
auth(
  'register',
  'Buat akun',
  alt('onboard', 'Daftar dengan Google', 'LogIn'),
  field('Nama', 'Raka'),
  email,
  pass,
  btn('verify', 'Daftar dengan email'),
  alt('login', 'Sudah punya akun? Masuk')
)
auth(
  'reset',
  'Lupa kata sandi',
  tip('Kami akan mengirim tautan pemulihan ke email Anda.'),
  email,
  btn('new-pass', 'Kirim tautan'),
  alt('login', 'Kembali ke masuk')
)
auth(
  'new-pass',
  'Kata sandi baru',
  pass,
  field('Ulangi kata sandi', '••••••••••', 'Eye'),
  btn('login', 'Simpan dan masuk')
)
auth(
  'verify',
  'Periksa email',
  center(
    'MailCheck',
    'Verifikasi akun',
    'Buka tautan yang kami kirim ke raka@example.test.',
    stack(btn('onboard', 'Lanjut setelah verifikasi'), alt('verify', 'Kirim ulang'))
  )
)
auth(
  'onboard',
  'Mulai bersama berUang',
  face('onboarding'),
  tip('Pisahkan uang pribadi dan keluarga. Pilih tempat untuk mulai mencatat.'),
  btn('create', 'Buat workspace', 'Plus'),
  alt('join', 'Pakai kode undangan', 'Ticket')
)
flow(
  'first',
  'Rekening awal',
  'create',
  field('Nama rekening', 'Bank Utama'),
  pick('Jenis', 'Bank'),
  amount('7.550.000', 'Saldo awal'),
  tip('Saldo awal tidak dihitung sebagai penghasilan.'),
  btn('new-budget', 'Lanjut ke budget'),
  alt('home', 'Lewati budget')
)
group = 'Workspace'
const spaceName = field('Nama workspace', who)
add(
  'spaces',
  'Workspace',
  stack(
    card(
      'Milik saya',
      row('Users', who, 'Bersama · 3 anggota', tag('Aktif'), 'home') +
        row('LockKeyhole', 'Pribadi', 'Hanya saya', '', 'private')
    ),
    groupOf(btn('create', 'Buat baru', 'Plus'), alt('join', 'Gabung')),
    card(
      'Kelola keluarga',
      row('Users', 'Anggota dan undangan', '3 anggota', '', 'members') +
        row('Settings', 'Pengaturan workspace', '', '', 'space')
    )
  ),
  'home'
)
flow(
  'create',
  'Buat workspace',
  'spaces',
  tabs([
    ['Bersama', 'create'],
    ['Pribadi', 'create-private'],
  ]),
  spaceName,
  pick('Periode', 'Bulanan', 'period'),
  tip('Workspace pribadi terpisah dari akses anggota keluarga.'),
  btn('first', 'Buat dan lanjutkan')
)
flow(
  'create-private',
  'Buat workspace pribadi',
  'spaces',
  tabs(
    [
      ['Bersama', 'create'],
      ['Pribadi', 'create-private'],
    ],
    1
  ),
  field('Nama workspace', 'Pribadi'),
  pick('Periode', 'Bulanan'),
  note('Hanya Anda yang dapat mengakses workspace ini.', '', 'LockKeyhole'),
  btn('private', 'Buat workspace')
)
add(
  'space',
  'Pengaturan workspace',
  stack(
    form(spaceName, pick('Periode bersama', 'Bulanan', 'period'), pick('Zona waktu', 'Asia/Jakarta'), save),
    card(
      'Keanggotaan',
      row('Users', 'Anggota dan undangan', '', '', 'members') +
        row('Crown', 'Alihkan kepemilikan', '', '', 'owner') +
        row('LogOut', 'Keluar dari workspace', '', '', 'leave') +
        row('Archive', 'Arsipkan workspace', '', '', 'archive')
    )
  ),
  'spaces'
)
flow(
  'period',
  'Periode bersama',
  'space',
  tabs([['Bulanan'], ['Kustom']], 1),
  pair(date('Mulai', '1 Des 2026'), date('Akhir', '31 Des 2026')),
  note('Tanggal tidak boleh tumpang tindih dengan periode lain.'),
  save,
  alt('close', 'Tinjau penutupan periode')
)
flow(
  'close',
  'Tutup periode',
  'period',
  stat('Periode', period),
  row('', 'Belanja dapur', 'Bawa sisa', 'Rp700.000'),
  row('', 'Transportasi', 'Kembali ke dana bebas', 'Rp600.000'),
  tip('Tinjau hasil perhitungan sebelum menutup periode.'),
  btn('saved', 'Konfirmasi penutupan'),
  alt('period', 'Batal')
)
add(
  'members',
  'Anggota',
  stack(
    card(
      who,
      row('Crown', 'Raka · Anda', 'Pemilik') +
        row('UserRound', 'Sari', 'Anggota', '', 'remove') +
        row('UserRound', 'Adi', 'Anggota', '', 'remove-adi')
    ),
    btn('invite', 'Undang anggota', 'UserPlus'),
    card('Undangan aktif', row('Ticket', 'Kode sekali pakai', 'Berakhir 20 Des, 10.00', '', 'invite'))
  ),
  'spaces'
)
flow(
  'invite',
  'Undang anggota',
  'members',
  stat('Kode sekali pakai', 'DEMO 84'),
  tip('Berlaku 24 jam untuk bergabung ke Keluarga Raka.'),
  btn('invite', 'Salin tautan', 'Copy'),
  alt('invite', 'Salin kode'),
  alt('revoke', 'Cabut undangan')
)
flow(
  'join',
  'Gabung workspace',
  'onboard',
  field('Kode atau tautan', 'DEMO 84'),
  row('Users', who, 'Bersama · 3 anggota'),
  note('Anggota aktif dapat melihat dan mengubah transaksi bersama.'),
  btn('home', 'Konfirmasi gabung'),
  alt('onboard', 'Batal')
)
flow(
  'expired',
  'Undangan kedaluwarsa',
  'join',
  note('Minta kode baru kepada pemilik workspace.', 'bad'),
  alt('join', 'Masukkan kode lain')
)
flow(
  'owner',
  'Alihkan kepemilikan',
  'members',
  pick('Pemilik baru', 'Sari'),
  note('Sari akan dapat mengelola anggota dan menghapus workspace.'),
  btn('members', 'Konfirmasi pengalihan'),
  alt('members', 'Batal')
)
flow(
  'leave',
  'Keluar dari workspace',
  'space',
  note('Anda pemilik terakhir. Alihkan kepemilikan sebelum keluar.', 'bad'),
  btn('owner', 'Pilih pemilik baru'),
  alt('leave-member', 'Lihat sebagai anggota')
)
confirm(
  'leave-member',
  'Keluar sebagai anggota',
  'space',
  'Akses Anda akan dicabut. Riwayat transaksi tetap ada.',
  'Keluar',
  'spaces'
)
confirm(
  'remove',
  'Cabut akses Sari',
  'members',
  'Akses Sari berakhir. Riwayat tetap tersedia.',
  'Cabut akses',
  'members'
)
confirm(
  'remove-adi',
  'Cabut akses Adi',
  'members',
  'Akses Adi berakhir. Riwayat tetap tersedia.',
  'Cabut akses',
  'members'
)
confirm(
  'revoke',
  'Cabut undangan',
  'invite',
  'Kode dan tautan ini tidak bisa dipakai lagi.',
  'Cabut dan buat ulang',
  'invite'
)
confirm(
  'archive',
  'Arsipkan workspace',
  'space',
  'Arsipkan Keluarga Raka terlebih dahulu sebelum meminta penghapusan.',
  'Arsipkan',
  'delete'
)
flow(
  'delete',
  'Workspace diarsipkan',
  'spaces',
  note('Penghapusan permanen belum tersedia. Kebijakan retensi masih ditinjau.'),
  alt('spaces', 'Kembali ke daftar')
)
group = 'Rekening'
add(
  'accounts',
  'Rekening',
  stack(
    card(
      'Saldo aktual',
      stat('Total rekening', 'Rp12.450.000') +
        row('Landmark', 'Bank Utama', 'Bank · Raka', 'Rp10.000.000', 'account') +
        row('Wallet', 'Dompet tunai', 'Tunai', 'Rp1.250.000', 'account') +
        row('Smartphone', 'Dompet digital', 'E-wallet', 'Rp1.200.000', 'account')
    ),
    groupOf(btn('new-account', 'Tambah rekening', 'Plus'), alt('transfer', 'Transfer', 'ArrowRightLeft'))
  ),
  'home'
)
add(
  'account',
  'Bank Utama',
  grid(
    stack(
      card(
        '',
        stat('Saldo aktual', 'Rp10.000.000', 'Bank · Raka') +
          groupOf(btn('transfer', 'Transfer'), alt('reconcile', 'Rekonsiliasi'))
      ),
      card(
        'Pengaturan',
        row('Pencil', 'Edit rekening', '', '', 'edit-account') +
          row('Archive', 'Arsipkan rekening', '', '', 'archive-account')
      )
    ),
    card('Mutasi', txs, 'transactions')
  ),
  'accounts'
)
flow(
  'new-account',
  'Tambah rekening',
  'accounts',
  field('Nama rekening', 'Kartu keluarga'),
  pick('Jenis', 'Kredit'),
  amount('5.000.000', 'Limit kredit'),
  amount('0', 'Saldo awal'),
  field('Label pemilik', 'Raka'),
  tip('Label tidak membatasi akses anggota.'),
  save
)
flow(
  'edit-account',
  'Edit rekening',
  'account',
  field('Nama rekening', 'Bank Utama'),
  field('Label pemilik', 'Raka'),
  note('Gunakan rekonsiliasi untuk menyesuaikan saldo.'),
  save
)
confirm(
  'archive-account',
  'Arsipkan rekening',
  'account',
  'Bank Utama akan dipindahkan ke arsip.',
  'Arsipkan',
  'accounts'
)
flow(
  'transfer',
  'Transfer rekening',
  'accounts',
  pick('Dari', 'Bank Utama'),
  pick('Ke', 'Dompet tunai'),
  amount('300.000'),
  date(),
  row('', 'Saldo sumber setelah transfer', '', 'Rp9.700.000'),
  tip('Transfer internal tidak dihitung sebagai pengeluaran.'),
  btn('transfer-detail', 'Catat transfer')
)
flow(
  'reconcile',
  'Rekonsiliasi',
  'account',
  stat('Saldo tercatat', 'Rp10.000.000'),
  amount('9.990.000', 'Saldo aktual'),
  row('', 'Selisih', '', '−Rp10.000'),
  field('Alasan wajib', 'Biaya administrasi'),
  date(),
  note('Penyesuaian dan alasan masuk ke riwayat audit.'),
  btn('saved', 'Konfirmasi penyesuaian')
)
section = 'budgets'
group = 'Budget'
const free = stat('Belum dialokasikan', 'Rp4.450.000')
add(
  'budgets',
  'Budget',
  grid(
    stack(
      card(
        '',
        free + groupOf(btn('allocate', 'Alokasikan', 'Plus'), alt('move', 'Pindahkan', 'ArrowRightLeft'))
      ),
      card(
        'Atur dana',
        row('LockKeyhole', 'Dana pribadi', 'Transfer dari budget keluarga', '', 'fund') +
          row('ListOrdered', 'Aturan otomatis', '', '', 'rules') +
          row('CalendarDays', 'Periode bersama', period, '', 'period')
      )
    ),
    card(
      'Budget keluarga',
      budgets +
        progress('HandCoins', 'Jajan Baba', 'Terpakai 0%', 'Sisa Rp1.500.000', 0, 'fund') +
        alt('new-budget', 'Tambah budget', 'Plus')
    )
  ),
  '',
  '',
  calendar
)
add(
  'budget',
  'Belanja dapur',
  grid(
    stack(
      card(
        '',
        stat('Sisa budget', 'Rp700.000') +
          bar(65) +
          row('', 'Terpakai', 'Dari Rp2.000.000', 'Rp1.300.000') +
          groupOf(btn('allocate', 'Alokasikan'), alt('move', 'Pindahkan'))
      ),
      card(
        'Pengaturan',
        row('Repeat', 'Sisa akhir periode', 'Bawa ke periode berikut', '', 'edit-budget') +
          row('Pencil', 'Edit budget', '', '', 'edit-budget')
      )
    ),
    card(
      'Aktivitas',
      row('ShoppingBasket', 'Pasar Minggu', '19 Des', '−Rp150.000', 'transaction') +
        row('Plus', 'Alokasi', '1 Des', '+Rp2.000.000')
    )
  ),
  'budgets'
)
for (const [id, title] of [
  ['new-budget', 'Buat budget'],
  ['edit-budget', 'Edit budget'],
])
  flow(
    id,
    title,
    'budgets',
    field('Nama budget', 'Belanja dapur'),
    category,
    pick('Sisa akhir periode', 'Bawa ke periode berikut'),
    tip('Atau kembalikan sisa ke dana yang belum dialokasikan.'),
    pick('Alokasi', 'Manual', 'rules'),
    save
  )
flow(
  'allocate',
  'Alokasikan dana',
  'budgets',
  free,
  envelope,
  amount('250.000'),
  row('', 'Sisa dana bebas', '', 'Rp4.200.000'),
  row('', 'Sisa budget setelah alokasi', '', 'Rp950.000'),
  btn('saved', 'Konfirmasi alokasi')
)
flow(
  'move',
  'Pindahkan budget',
  'budgets',
  pick('Dari', 'Belanja dapur · Rp700.000'),
  pick('Ke', 'Transportasi'),
  amount('100.000'),
  row('', 'Belanja dapur setelahnya', '', 'Rp600.000'),
  row('', 'Transportasi setelahnya', '', 'Rp700.000'),
  btn('saved', 'Pindahkan dana')
)
flow(
  'rules',
  'Aturan otomatis',
  'budgets',
  tip('Diproses berurutan saat pemasukan dicatat.'),
  row('GripVertical', '1 · Belanja dapur', 'Nominal tetap', 'Rp500.000', 'rule'),
  row('GripVertical', '2 · Transportasi', 'Persentase', '10%', 'rule'),
  note('Alokasi dibatasi dana tersedia. Anda akan diberi tahu jika kurang.'),
  btn('rule', 'Tambah aturan', 'Plus')
)
flow(
  'rule',
  'Atur alokasi otomatis',
  'rules',
  envelope,
  tabs([['Nominal'], ['Persentase']], 1),
  field('Bagian dari pemasukan', '10%'),
  field('Urutan', '2'),
  save
)
flow(
  'deficit',
  'Defisit dana',
  'budgets',
  stat('Belum dialokasikan', '−Rp50.000'),
  note('Alokasi baru diblokir selama dana bebas negatif.', 'bad', 'TriangleAlert'),
  '<button disabled class="btn primary">Alokasikan dana</button>',
  alt('transactions', 'Periksa transaksi')
)
group = 'Dana privat'
flow(
  'fund',
  'Danai dompet pribadi',
  'budgets',
  pick('Budget keluarga', 'Jajan Baba'),
  pick('Rekening sumber', 'Bank Utama'),
  pick('Penerima', 'Sari'),
  amount('1.500.000'),
  note(
    'Keluarga melihat nominal transfer keluar. Saldo dan belanja pribadi tetap rahasia.',
    '',
    'LockKeyhole'
  ),
  btn('fund-preview', 'Tinjau transfer')
)
flow(
  'fund-preview',
  'Tinjau dana pribadi',
  'fund',
  stat('Untuk Sari', 'Rp1.500.000'),
  row('Wallet', 'Bank Utama', 'Dari Jajan Baba'),
  tip('Ini pencatatan internal. Uang tidak dikirim melalui bank. Sari perlu menyetujui pendanaan.'),
  btn('pending', 'Ajukan pendanaan'),
  alt('fund', 'Ubah')
)
flow(
  'pending',
  'Menunggu persetujuan',
  'budgets',
  center(
    'Clock3',
    'Menunggu Sari',
    'Pengajuan Rp1.500.000 dari Jajan Baba belum selesai.',
    alt('budgets', 'Kembali ke budget')
  )
)
flow(
  'funded',
  'Transfer keluarga selesai',
  'budgets',
  stat('Transfer keluar', 'Rp1.500.000'),
  row('CircleCheck', 'Jajan Baba', 'Transfer internal', tag('Selesai', 'good')),
  tip('Rincian dompet pribadi hanya tersedia bagi penerima.'),
  alt('budgets', 'Kembali ke budget')
)
const personal = (id, t, ...parts) => add(id, t, form(...parts), 'private', 'private')
personal(
  'consent',
  'Terima dana',
  stat('Dari Keluarga Raka', 'Rp1.500.000'),
  pick('Tujuan pribadi', 'Dompet pribadi'),
  note('Hanya Anda yang dapat melihat rekening tujuan.', '', 'LockKeyhole'),
  btn('received', 'Setujui dan catat'),
  alt('private', 'Nanti')
)
personal(
  'received',
  'Dana diterima',
  row('CircleCheck', 'Transfer masuk', 'Keluarga Raka', 'Rp1.500.000'),
  btn('private', 'Buka dompet pribadi'),
  alt('return', 'Kembalikan dana')
)
personal(
  'return',
  'Kembalikan dana',
  pick('Dari', 'Dompet pribadi'),
  row('Users', 'Ke Keluarga Raka'),
  amount('100.000'),
  note('Hanya pemilik dompet pribadi yang dapat memulai pengembalian.'),
  btn('private', 'Konfirmasi pengembalian'),
  alt('private', 'Batal')
)
section = 'quick'
group = 'Pencatatan'
const keys =
  '<div class="keys">' +
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', icon('Delete')]
    .map((k) => '<span>' + k + '</span>')
    .join('') +
  '</div>'
const types = (n) =>
  tabs(
    [
      ['Keluar', 'quick'],
      ['Masuk', 'income'],
      ['Transfer', 'transfer'],
      ['Lainnya', 'other'],
    ],
    n
  )
const entry = (n) => [
  types(n),
  stat('Nominal', n ? 'Rp2.000.000' : 'Rp150.000'),
  keys,
  pair(bank, n ? pick('Kategori', 'Honor') : category),
  pair(n ? pick('Alokasi', 'Otomatis', 'rules') : envelope, date()),
  memo,
  groupOf(alt('scan', 'Pindai', 'ScanLine'), alt('split', 'Bagi', 'Split')),
  btn('saved', 'Simpan transaksi', 'Check'),
]
flow('quick', 'Catat transaksi', 'home', ...entry(0))
flow('income', 'Catat pemasukan', 'home', ...entry(1))
flow(
  'other',
  'Jenis transaksi',
  'quick',
  types(3),
  row('Undo2', 'Pengembalian dana', '', '', 'refund'),
  row('Scale', 'Penyesuaian saldo', '', '', 'reconcile'),
  row('HandCoins', 'Utang atau piutang', '', '', 'new-debt')
)
flow(
  'refund',
  'Pengembalian dana',
  'other',
  pick('Transaksi asal', 'Pasar Minggu · Rp150.000'),
  amount('40.000'),
  bank,
  date(),
  memo,
  btn('saved', 'Catat pengembalian')
)
flow(
  'choose',
  'Pilih budget',
  'quick',
  row('Check', 'Belanja dapur', 'Sisa Rp700.000', '', 'quick'),
  row('CircleOff', 'Tanpa budget', 'Mengurangi dana belum dialokasikan', '', 'quick')
)
flow(
  'split',
  'Bagi transaksi',
  'quick',
  stat('Total transaksi', 'Rp150.000'),
  pair(category, amount('100.000')),
  envelope,
  pair(pick('Kategori', 'Rumah'), amount('50.000')),
  pick('Budget', 'Tanpa budget'),
  alt('split-error', 'Tambah bagian', 'Plus'),
  row('Check', 'Sisa pembagian', '', 'Rp0'),
  btn('quick', 'Gunakan pembagian')
)
flow(
  'split-error',
  'Pembagian belum sesuai',
  'split',
  stat('Total transaksi', 'Rp150.000'),
  row('', 'Sudah dibagi', '', 'Rp125.000'),
  note('Masih ada Rp25.000. Jumlah semua bagian harus sama dengan total.', 'bad'),
  btn('split', 'Perbaiki bagian')
)
flow(
  'over',
  'Melebihi budget',
  'quick',
  stat('Pengeluaran', 'Rp750.000'),
  note(
    'Belanja dapur akan melebihi budget sebesar Rp50.000. Saldo rekening mencukupi.',
    'bad',
    'TriangleAlert'
  ),
  btn('saved', 'Tetap catat'),
  alt('quick', 'Ubah nominal')
)
flow(
  'insufficient',
  'Saldo tidak cukup',
  'quick',
  note('Transaksi ini akan membuat saldo rekening negatif pada 12 Desember.', 'bad'),
  btn('quick', 'Ubah nominal atau tanggal')
)
flow(
  'credit-limit',
  'Limit terlampaui',
  'quick',
  stat('Sisa limit kredit', 'Rp200.000'),
  amount('300.000'),
  note('Nominal melebihi sisa limit Rp100.000.', 'bad', 'TriangleAlert'),
  btn('quick', 'Pilih rekening lain')
)
flow(
  'draft',
  'Draf offline',
  'quick',
  note('Belum tercatat di saldo. Periksa kembali setelah tersambung.', '', 'WifiOff'),
  row('FilePenLine', 'Belanja dapur', 'Draf · 19 Des', 'Rp150.000', 'quick'),
  alt('quick', 'Tinjau draf')
)
section = 'home'
add(
  'transactions',
  'Transaksi',
  stack(
    groupOf(calendar, alt('filter', 'Filter', 'SlidersHorizontal')),
    card(
      'Desember 2026',
      txs +
        row('ReceiptText', 'Internet rumah', 'Tagihan · 12 Des', '−Rp325.000', 'transaction') +
        row('Landmark', 'Saldo awal', '1 Des · Di luar pendapatan', 'Rp7.550.000')
    )
  ),
  'home'
)
flow(
  'filter',
  'Filter transaksi',
  'transactions',
  pair(date('Dari', '1 Des 2026'), date('Sampai')),
  pick('Anggota', 'Semua anggota'),
  pick('Kategori', 'Semua kategori'),
  pick('Rekening', 'Semua rekening'),
  btn('transactions', 'Terapkan'),
  alt('transactions', 'Reset filter')
)
add(
  'transaction',
  'Detail transaksi',
  grid(
    stack(
      card(
        '',
        stat('Pasar Minggu', '−Rp150.000', '19 Des 2026 · 09.12') +
          row('Landmark', 'Bank Utama', 'Rekening') +
          row('ShoppingBasket', 'Belanja dapur', 'Kategori dan budget') +
          row('ReceiptText', 'Struk', '2 barang', '', 'review') +
          tip('Belanja mingguan')
      ),
      groupOf(btn('edit', 'Edit', 'Pencil'), danger('reverse', 'Hapus'))
    ),
    card(
      'Riwayat audit',
      row('History', 'Diubah oleh Sari', '19 Des · 10.04 · Versi 2') +
        row('Plus', 'Dicatat oleh Raka', '19 Des · 09.12 · Versi 1')
    )
  ),
  'transactions'
)
flow(
  'transfer-detail',
  'Detail transfer',
  'transactions',
  stat('Transfer internal', 'Rp300.000'),
  row('Landmark', 'Bank Utama', 'Sumber'),
  row('Wallet', 'Dompet tunai', 'Tujuan'),
  tip('Tidak masuk pemasukan atau pengeluaran.'),
  alt('transactions', 'Kembali')
)
flow(
  'edit',
  'Edit transaksi',
  'transaction',
  amount(),
  bank,
  category,
  envelope,
  date(),
  memo,
  note('Perubahan membalik catatan awal dan membuat penggantinya. Tanggal lampau memicu perhitungan ulang.'),
  btn('transaction', 'Simpan perubahan'),
  alt('conflict', 'Tinjau versi terbaru')
)
flow(
  'conflict',
  'Perubahan bertabrakan',
  'edit',
  note('Sari baru saja mengubah transaksi ini. Perubahan Anda belum disimpan.', 'bad'),
  row('', 'Versi Anda', '', 'Rp145.000'),
  row('', 'Versi terbaru · 10.04', '', 'Rp150.000'),
  btn('transaction', 'Muat versi terbaru')
)
confirm(
  'reverse',
  'Hapus transaksi',
  'transaction',
  'Catatan Rp150.000 akan dibalik. Riwayat audit tetap ada.',
  'Konfirmasi pembalikan',
  'transactions'
)
section = 'quick'
group = 'Struk'
flow(
  'scan',
  'Pindai struk',
  'quick',
  '<div class="camera">' + icon('ScanLine', 64) + '<b>Posisikan seluruh struk di sini</b></div>',
  btn('scanning', 'Ambil foto', 'Camera'),
  alt('review', 'Pilih dari galeri', 'Image')
)
flow(
  'scanning',
  'Membaca struk',
  'scan',
  row('ScanLine', 'Mengenali barang', 'Memproses foto', '65%'),
  bar(65),
  alt('scan', 'Batal')
)
add(
  'review',
  'Periksa struk',
  grid(
    stack(
      card(
        'Foto struk',
        '<div class="receipt"><b>PASAR MINGGU</b><br>19 DES 2026<br>---------------------<br>BERAS 5 KG &nbsp; 100.000<br>BUAH &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; 50.000<br>---------------------<br>TOTAL &nbsp;&nbsp;&nbsp;&nbsp;&nbsp; 150.000</div>' +
          toggle('Simpan foto', false) +
          alt('remove-photo', 'Hapus foto', 'Trash2')
      )
    ),
    form(
      field('Toko', 'Pasar Minggu'),
      date(),
      pair(field('Barang 1', 'Beras 5 kg'), amount('100.000', 'Harga')),
      pair(field('Barang 2', 'Buah'), amount('50.000', 'Harga')),
      alt('mismatch', 'Tambah barang', 'Plus'),
      amount('150.000', 'Total struk'),
      note('Periksa semua hasil pemindaian. Koreksi jika perlu.'),
      btn('quick', 'Konfirmasi dan isi transaksi')
    )
  ),
  'scan'
)
flow(
  'mismatch',
  'Total struk berbeda',
  'review',
  row('', 'Jumlah barang', '', 'Rp175.000'),
  row('', 'Total struk', '', 'Rp150.000'),
  note('Selisih Rp25.000. Periksa harga barang dan total.', 'bad'),
  btn('review', 'Koreksi hasil')
)
confirm(
  'remove-photo',
  'Hapus foto struk',
  'review',
  'Foto akan dihapus dari draf. Periksa kembali rincian barang.',
  'Hapus foto',
  'quick'
)
section = 'home'
group = 'Utang dan piutang'
const debtTabs = (n) =>
  tabs(
    [
      ['Utang', 'debts'],
      ['Piutang', 'loans'],
    ],
    n
  )
add(
  'debts',
  'Utang dan piutang',
  stack(
    debtTabs(0),
    card(
      '',
      stat('Sisa kewajiban', 'Rp3.000.000') +
        row('HandCoins', 'Pinjaman Dimas', 'Jatuh tempo 27 Des', 'Rp2.500.000', 'debt') +
        row('CreditCard', 'Paylater', 'Jatuh tempo 30 Des', 'Rp500.000', 'paylater')
    ),
    btn('new-debt', 'Catat utang', 'Plus')
  ),
  'home'
)
add(
  'loans',
  'Daftar piutang',
  stack(
    debtTabs(1),
    card(
      '',
      stat('Belum diterima', 'Rp750.000') + row('UserRound', 'Ayu', 'Jatuh tempo 28 Des', 'Rp750.000', 'loan')
    ),
    btn('new-loan', 'Catat piutang', 'Plus')
  ),
  'home'
)
const debtForm = (id, title, type, contact, v, day) =>
  flow(
    id,
    title,
    'debts',
    pick('Jenis', type),
    field('Kontak', contact),
    amount(v, 'Pokok'),
    bank,
    date(),
    date('Jatuh tempo', day + ' Des 2026'),
    id === 'new-debt'
      ? alt('installments', 'Atur cicilan tetap', 'CalendarDays')
      : tip('Pokok piutang dicatat sebagai aset.'),
    save
  )
debtForm('new-debt', 'Catat utang', 'Pinjaman pribadi', 'Dimas', '3.000.000', '27')
debtForm('new-loan', 'Catat piutang', 'Piutang', 'Ayu', '750.000', '28')
flow(
  'debt',
  'Pinjaman Dimas',
  'debts',
  stat('Sisa utang', 'Rp2.500.000', 'Pokok awal Rp3.000.000'),
  bar(17),
  row('CalendarDays', 'Cicilan berikut', '27 Des 2026', 'Rp500.000', 'installments'),
  btn('pay', 'Catat pembayaran'),
  head('Riwayat'),
  row('Check', 'Pembayaran pokok', '27 Nov', 'Rp500.000')
)
flow(
  'loan',
  'Piutang Ayu',
  'loans',
  stat('Belum diterima', 'Rp750.000', 'Jatuh tempo 28 Des'),
  row('ArrowUpRight', 'Dana dipinjamkan', '28 Nov', 'Rp750.000'),
  btn('collect', 'Catat pelunasan')
)
flow(
  'paylater',
  'Paylater',
  'debts',
  stat('Kewajiban', 'Rp500.000', 'Jatuh tempo 30 Des'),
  row('ShoppingBag', 'Pembelian', '12 Des', 'Rp500.000'),
  note('Kewajiban mulai saat pembelian. Pengeluaran kas dicatat saat pembayaran.'),
  btn('pay', 'Catat pembayaran'),
  alt('new-paylater', 'Catat pembelian')
)
flow(
  'new-paylater',
  'Pembelian paylater',
  'paylater',
  field('Penyedia', 'Paylater'),
  amount('500.000'),
  category,
  date(),
  date('Jatuh tempo', '30 Des 2026'),
  save
)
flow(
  'installments',
  'Jadwal cicilan',
  'debt',
  amount('500.000', 'Cicilan tetap'),
  field('Jumlah cicilan', '6 kali'),
  date('Jatuh tempo pertama', '27 Nov 2026'),
  row('Check', '27 Nov', 'Lunas', 'Rp500.000'),
  row('CalendarDays', '27 Des', 'Berikutnya', 'Rp500.000'),
  save
)
for (const [id, t, back, v, left] of [
  ['pay', 'Bayar utang', 'debt', '500.000', '2.000.000'],
  ['collect', 'Terima pembayaran', 'loan', '250.000', '500.000'],
])
  flow(
    id,
    t,
    back,
    tabs([['Sebagian'], ['Penuh']]),
    amount(v, 'Pembayaran pokok'),
    bank,
    date(),
    row('', 'Sisa setelah pembayaran', '', 'Rp' + left),
    btn('saved', 'Konfirmasi pembayaran')
  )
group = 'Tabungan'
add(
  'goals',
  'Tabungan',
  stack(
    card(
      'Target saya',
      progress('Plane', 'Liburan keluarga', 'Rp3.000.000 dari Rp5.000.000', '60%', 60, 'goal') +
        progress('ShieldCheck', 'Dana darurat', 'Rp1.900.000 dari Rp10.000.000', '19%', 19, 'goal')
    ),
    btn('new-goal', 'Buat target', 'Plus')
  ),
  'home'
)
flow(
  'new-goal',
  'Target baru',
  'goals',
  field('Nama target', 'Liburan keluarga'),
  amount('5.000.000', 'Target'),
  date('Tanggal target (opsional)', '30 Jun 2027'),
  save
)
flow(
  'goal',
  'Liburan keluarga',
  'goals',
  stat('Terkumpul', 'Rp3.000.000', '60% dari Rp5.000.000 · 30 Jun 2027'),
  bar(60),
  groupOf(btn('deposit', 'Setor'), alt('withdraw', 'Tarik')),
  head('Riwayat'),
  row('ArrowDownLeft', 'Setoran', '18 Des', '+Rp250.000'),
  row('ArrowUpRight', 'Penarikan', '12 Des', '−Rp100.000')
)
for (const [id, t, v] of [
  ['deposit', 'Setor tabungan', '3.250.000'],
  ['withdraw', 'Tarik tabungan', '2.750.000'],
])
  flow(
    id,
    t,
    'goal',
    row('Plane', 'Liburan keluarga', 'Terkumpul', 'Rp3.000.000'),
    amount('250.000'),
    row('', 'Setelah perubahan', '', 'Rp' + v),
    note('Alokasi virtual ini tidak mengubah total aset.'),
    btn('goal', 'Konfirmasi')
  )
flow(
  'reached',
  'Target tercapai',
  'goals',
  center(
    face('success'),
    'Liburan keluarga',
    'Seluruh target Rp5.000.000 sudah terkumpul.',
    btn('goals', 'Kembali ke tabungan')
  )
)
group = 'Tagihan'
add('bills', 'Tagihan', stack(card('Bulan ini', bills), btn('new-bill', 'Tambah tagihan', 'Plus')), 'home')
flow(
  'bill',
  'Internet rumah',
  'bills',
  stat('Tagihan bulanan', 'Rp325.000', 'Setiap tanggal 22'),
  row('Bell', 'Pengingat aktif', '22 Desember'),
  tip('Periksa dan simpan transaksi sendiri saat sudah membayar.'),
  btn('prefilled', 'Buka transaksi'),
  alt('new-bill', 'Edit pengingat')
)
flow(
  'new-bill',
  'Atur tagihan',
  'bills',
  field('Nama', 'Internet rumah'),
  amount('325.000'),
  field('Tanggal setiap bulan', '22'),
  tip('Tanggal 29–31 mengikuti hari terakhir jika bulan lebih pendek.'),
  bank,
  category,
  toggle('Ingatkan setiap bulan'),
  save
)
flow(
  'prefilled',
  'Catat tagihan',
  'bill',
  field('Tagihan', 'Internet rumah'),
  amount('325.000'),
  bank,
  pick('Kategori', 'Rumah'),
  date('Tanggal', '22 Des 2026'),
  note('Belum dicatat. Pastikan pembayaran sudah dilakukan.'),
  btn('saved', 'Simpan transaksi')
)
section = 'reports'
group = 'Laporan'
const reportLinks = [
  ['Arus kas', 'reports'],
  ['Kekayaan bersih', 'worth'],
  ['Budget', 'report-budget'],
  ['Kategori', 'report-category'],
  ['Rekening', 'report-account'],
  ['Anggota', 'report-member'],
]
const report = (n, summary, items) =>
  add(
    reportLinks[n][1],
    n ? reportLinks[n][0] : 'Laporan',
    stack(
      tabs(reportLinks, n),
      grid(
        stack(
          card('', summary),
          groupOf(alt('range', 'Periode', 'CalendarDays'), btn('export', 'Ekspor', 'Download'))
        ),
        card('Rincian · Desember', items)
      )
    ),
    '',
    '',
    calendar
  )
const bars =
  '<div class="columns" role="img" aria-label="Perbandingan pemasukan dan pengeluaran per minggu">' +
  [
    [70, 32],
    [40, 15],
    [90, 31],
  ]
    .map(
      ([a, b], i) =>
        '<div><i style="height:' +
        a +
        '%"></i><i style="height:' +
        b +
        '%"></i><small>Pekan ' +
        (i + 1) +
        '</small></div>'
    )
    .join('') +
  '</div>'
report(
  0,
  stat('Arus kas bersih', '+Rp4.900.000') + bars,
  row('ArrowDownLeft', 'Pemasukan', 'Batang kiri', 'Rp8.000.000') +
    row('ArrowUpRight', 'Pengeluaran', 'Batang kanan', 'Rp3.100.000') +
    note('Transfer internal dan saldo awal dipisahkan dari penghasilan.') +
    row('Landmark', 'Saldo awal', '', 'Rp7.550.000')
)
report(
  1,
  stat('Kekayaan bersih', 'Rp10.200.000') + tip('Saldo rekening dan piutang dikurangi kewajiban.'),
  row('Wallet', 'Aset aktual', '', 'Rp12.450.000') +
    row('HandCoins', 'Piutang', '', 'Rp750.000') +
    row('CreditCard', 'Kewajiban', '', '−Rp3.000.000') +
    note('Budget dan tabungan sudah termasuk dalam saldo rekening.')
)
report(
  2,
  stat('Terpakai', 'Rp2.900.000', 'Dari alokasi Rp6.000.000') + bar(48),
  budgets + row('HandCoins', 'Jajan Baba', 'Belum terpakai', 'Rp1.500.000')
)
report(
  3,
  stat('Pengeluaran', 'Rp3.100.000'),
  ['Belanja dapur', 'Rumah', 'Transportasi', 'Lainnya']
    .map((n, i) =>
      progress(
        'Tag',
        n,
        '',
        ['Rp1.300.000', 'Rp1.200.000', 'Rp400.000', 'Rp200.000'][i],
        [42, 39, 13, 6][i],
        'transactions'
      )
    )
    .join('')
)
report(
  4,
  stat('Saldo akhir', 'Rp12.450.000'),
  row('Landmark', 'Bank Utama', '', 'Rp10.000.000') +
    row('Wallet', 'Dompet tunai', '', 'Rp1.250.000') +
    row('Smartphone', 'Dompet digital', '', 'Rp1.200.000')
)
report(
  5,
  stat('Pengeluaran bersama', 'Rp3.100.000'),
  row('UserRound', 'Raka', '', 'Rp1.500.000') +
    row('UserRound', 'Sari', '', 'Rp1.100.000') +
    row('UserRound', 'Adi', '', 'Rp500.000')
)
flow(
  'range',
  'Rentang laporan',
  'reports',
  tabs([['Hari'], ['Minggu'], ['Bulan'], ['Tahun'], ['Kustom']], 4),
  pair(date('Mulai', '1 Des 2026'), date('Akhir', '31 Des 2026')),
  pick('Workspace', who, 'report-scope'),
  tip(
    'Hanya workspace yang dapat Anda akses. Transfer antar-workspace dieliminasi bila kedua sisi terlihat.'
  ),
  btn('reports', 'Terapkan')
)
flow(
  'report-scope',
  'Cakupan laporan',
  'range',
  row('Check', who, 'Bersama'),
  row('LockKeyhole', 'Pribadi', 'Hanya saya'),
  note(
    'Laporan gabungan hanya tersedia untuk Anda. Transfer dihitung satu kali dan dieliminasi jika kedua sisi dapat diakses.'
  ),
  btn('range', 'Gunakan pilihan')
)
flow(
  'export',
  'Konfirmasi ekspor',
  'reports',
  row('FileText', 'Arus kas · Keluarga Raka', period),
  tabs([['PDF'], ['CSV']]),
  note(
    'File berisi nominal lengkap. Simpan di tempat aman dan jangan bagikan tanpa izin.',
    '',
    'LockKeyhole'
  ),
  btn('reports', 'Konfirmasi dan unduh', 'Download'),
  alt('reports', 'Batal')
)
section = 'settings'
group = 'Aktivitas dan akun'
add(
  'activity',
  'Notifikasi',
  stack(
    tabs([
      ['Semua', 'activity'],
      ['Belum dibaca', 'unread'],
      ['Aktivitas', 'audit'],
    ]),
    card(
      'Hari ini',
      row('Bell', 'Internet rumah', 'Jatuh tempo 22 Des', tag('Baru'), 'bill') +
        row('TriangleAlert', 'Budget Rumah menipis', 'Tersisa 20%', '', 'budgets') +
        row('ShoppingBasket', 'Sari mencatat pengeluaran', 'Belanja dapur', 'Rp150.000', 'transaction')
    ),
    alt('notifications', 'Preferensi notifikasi', 'Settings')
  ),
  'home'
)
add(
  'unread',
  'Belum dibaca',
  card(
    'Hari ini',
    row('Bell', 'Internet rumah', 'Jatuh tempo 22 Des', tag('Baru'), 'bill') +
      alt('activity', 'Tandai sudah dibaca', 'CheckCheck')
  ),
  'activity'
)
add(
  'audit',
  'Aktivitas bersama',
  card(
    who,
    row('History', 'Sari mengubah transaksi', 'Hari ini · 10.04', '', 'transaction') +
      row('Plus', 'Raka mencatat transaksi', 'Hari ini · 09.12', '', 'transaction')
  ),
  'activity'
)
add(
  'settings',
  'Akun',
  grid(
    stack(
      card(
        '',
        row('CircleUserRound', 'Raka', 'raka@example.test', '', 'profile') +
          row('Users', 'Workspace', who, '', 'spaces') +
          row('Tag', 'Kategori', '', '', 'categories')
      ),
      card(
        'Tampilan',
        row('Moon', 'Tema', 'Terang, gelap atau sistem', '', 'appearance') +
          row('Smartphone', 'Pasang berUang', '', '', 'install')
      )
    ),
    stack(
      card(
        'Preferensi',
        row('Bell', 'Notifikasi', '', '', 'notifications') +
          row('ShieldCheck', 'Keamanan', '', '', 'security') +
          row('Download', 'Ekspor laporan', '', '', 'export') +
          row('Archive', 'Cadangan dan pemulihan', '', '', 'backup')
      ),
      danger('logout', 'Keluar dari akun')
    )
  )
)
flow('profile', 'Profil', 'settings', field('Nama', 'Raka'), email, save)
flow(
  'appearance',
  'Tampilan',
  'settings',
  tabs([['Sistem'], ['Terang'], ['Gelap']]),
  toggle('Sembunyikan nominal', false),
  tip('Berlaku juga untuk grafik dan pratinjau.'),
  save
)
flow(
  'categories',
  'Kategori',
  'settings',
  row('ShoppingBasket', 'Belanja dapur', 'Pengeluaran', '', 'category'),
  row('BusFront', 'Transportasi', 'Pengeluaran', '', 'category'),
  row('BriefcaseBusiness', 'Honor', 'Pemasukan', '', 'category'),
  btn('category', 'Tambah kategori', 'Plus')
)
flow(
  'category',
  'Atur kategori',
  'categories',
  field('Nama', 'Belanja dapur'),
  tabs([['Pengeluaran'], ['Pemasukan']]),
  pick('Ikon', 'Keranjang'),
  save
)
flow(
  'notifications',
  'Preferensi notifikasi',
  'settings',
  pick('Workspace', who),
  toggle('Budget menipis'),
  toggle('Tagihan'),
  toggle('Transaksi pasangan'),
  pick('Jenis', 'Pengeluaran'),
  amount('100.000', 'Nominal minimum'),
  note('Layar terkunci hanya menampilkan pemberitahuan umum.'),
  save
)
flow(
  'security',
  'Keamanan',
  'settings',
  row('LockKeyhole', 'Atur PIN lokal', 'Kunci aplikasi di perangkat ini', '', 'pin'),
  row('Fingerprint', 'WebAuthn', 'Jika didukung perangkat', '', 'webauthn'),
  alt('locked', 'Kunci sekarang')
)
flow(
  'pin',
  'Buat PIN',
  'security',
  field('PIN baru', '••••••'),
  field('Ulangi PIN', '••••••'),
  tip('PIN hanya mengunci aplikasi di perangkat ini.'),
  save
)
flow(
  'webauthn',
  'Verifikasi perangkat',
  'security',
  center(
    'Fingerprint',
    'Gunakan WebAuthn',
    'Ikuti petunjuk verifikasi dari perangkat Anda.',
    stack(btn('security', 'Lanjutkan'), alt('pin', 'Gunakan PIN lokal'))
  )
)
auth(
  'locked',
  'Aplikasi terkunci',
  field('Masukkan PIN', '••••••', 'LockKeyhole'),
  keys,
  btn('home', 'Buka'),
  alt('webauthn', 'Verifikasi perangkat', 'Fingerprint')
)
flow(
  'backup',
  'Cadangan data',
  'settings',
  pick('Workspace', who),
  note('Simpan cadangan terenkripsi dan kuncinya secara terpisah.'),
  btn('backup-confirm', 'Buat cadangan', 'Download'),
  alt('restore', 'Pulihkan cadangan', 'Upload')
)
flow(
  'backup-confirm',
  'Konfirmasi cadangan',
  'backup',
  row('LockKeyhole', who, 'Cadangan terenkripsi'),
  field('Kunci cadangan', '••••••••'),
  btn('backup', 'Konfirmasi unduhan'),
  alt('backup', 'Batal')
)
flow(
  'restore',
  'Tinjau pemulihan',
  'backup',
  field('File cadangan', 'keluarga-demo', 'Upload'),
  field('Kunci cadangan', '••••••••'),
  note('Periksa hak akses dan isi cadangan sebelum melanjutkan.'),
  btn('backup', 'Periksa cadangan'),
  alt('backup', 'Batal')
)
flow(
  'install',
  'Pasang berUang',
  'settings',
  center(
    '<img width="76" height="76" alt="" src="../../public/icons/icon-192.png">',
    'Akses dari layar utama',
    'Buka menu browser lalu pilih Pasang aplikasi. Di Safari, pilih Bagikan lalu Tambah ke Layar Utama.',
    alt('settings', 'Mengerti')
  )
)
confirm(
  'logout',
  'Keluar dari akun',
  'settings',
  'Cache lokal akan dibersihkan. Periksa draf yang belum tersimpan sebelum keluar.',
  'Keluar',
  'login'
)
