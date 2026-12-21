export function humanizeTransactionError(cause: unknown): string {
  const errorObject =
    typeof cause === 'object' && cause !== null ? (cause as Record<string, unknown>) : null;
  const message = [
    cause instanceof Error ? cause.message : null,
    errorObject?.message,
    errorObject?.details,
    errorObject?.hint,
    errorObject?.code,
  ]
    .filter((value): value is string => typeof value === 'string')
    .join(' ');

  if (message.includes('INSUFFICIENT_FUNDS')) {
    return 'Saldo dompet tidak mencukupi. Kurangi nominal atau pilih dompet lain.';
  }
  if (message.includes('CREDIT_LIMIT_EXCEEDED')) {
    return 'Transaksi melebihi limit kredit yang tersedia.';
  }
  if (message.includes('DUPLICATE_SPLIT_CATEGORY')) {
    return 'Satu kategori hanya boleh dipakai sekali dalam transaksi.';
  }
  if (message.includes('INVALID_ITEM_NAME')) {
    return 'Nama barang maksimal 120 karakter.';
  }
  if (message.includes('INVALID_SPLIT')) {
    return 'Pembagian transaksi tidak valid. Pastikan budget/kategori dan total pembagian sudah sesuai.';
  }
  if (message.includes('INVALID_AMOUNT')) {
    return 'Nominal transaksi tidak valid atau melebihi batas yang diperbolehkan.';
  }
  if (message.includes('ACCOUNT_PERIOD_MISMATCH')) {
    return 'Pilih dompet yang tersedia pada periode tanggal transaksi.';
  }
  if (message.includes('FORBIDDEN')) {
    return 'Anda tidak memiliki izin untuk mencatat transaksi di workspace ini.';
  }
  if (message.includes('INVALID_REQUEST')) {
    return 'Data transaksi tidak valid atau dompet sudah tidak tersedia.';
  }
  if (message.includes('network') || message.includes('fetch')) {
    return 'Koneksi bermasalah. Periksa internet lalu coba lagi.';
  }
  return 'Transaksi gagal disimpan. Periksa isian lalu coba lagi.';
}

export function humanizeTransferError(cause: unknown): string {
  const errorObject =
    typeof cause === 'object' && cause !== null ? (cause as Record<string, unknown>) : null;
  const message = [
    cause instanceof Error ? cause.message : null,
    errorObject?.message,
    errorObject?.details,
    errorObject?.hint,
    errorObject?.code,
  ]
    .filter((value): value is string => typeof value === 'string')
    .join(' ');

  if (message.includes('INSUFFICIENT_FUNDS')) {
    return 'Saldo dompet sumber tidak mencukupi untuk transfer ini.';
  }
  if (message.includes('CREDIT_LIMIT_EXCEEDED')) {
    return 'Transfer melebihi limit kredit yang tersedia di dompet sumber.';
  }
  if (message.includes('FORBIDDEN')) {
    return 'Anda tidak memiliki izin untuk transfer di workspace ini.';
  }
  if (message.includes('ACCOUNT_PERIOD_MISMATCH')) {
    return 'Dompet sumber dan tujuan harus tersedia pada periode transfer.';
  }
  if (message.includes('INVALID_REQUEST')) {
    return 'Dompet sumber dan tujuan harus berbeda, aktif, dan berada di workspace yang sama.';
  }
  if (message.includes('INVALID_AMOUNT')) {
    return 'Nominal transfer tidak valid atau melebihi batas yang diperbolehkan.';
  }
  if (message.includes('network') || message.includes('fetch')) {
    return 'Koneksi bermasalah. Periksa internet lalu coba lagi.';
  }
  return 'Transfer gagal disimpan. Periksa isian lalu coba lagi.';
}
