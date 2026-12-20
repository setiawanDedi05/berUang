'use client';

import { useEffect, useMemo, useState } from 'react';
import { getSupabaseBrowserClient } from '@/core';
import { type Account } from '@/features/account';
import { Button, DatePicker, Dialog, Input, Select, Toast } from '@/shared';
import { createTransactionService } from '../transaction-service';
import { humanizeTransferError } from '../transaction-errors';

function cleanAmount(value: string): string {
  const digits = value.replace(/[^0-9]/g, '');
  return digits || '0';
}

function formatAmount(value: string): string {
  try {
    return `Rp ${BigInt(value || '0').toLocaleString('id-ID')}`;
  } catch {
    return 'Rp 0';
  }
}

export function TransferDialog({
  open,
  workspaceId,
  accounts,
  onClose,
  onSuccess,
}: {
  open: boolean;
  workspaceId: string;
  accounts: Account[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const activeAccounts = useMemo(
    () => accounts.filter((account) => !account.archivedAt),
    [accounts],
  );
  const [sourceAccountId, setSourceAccountId] = useState('');
  const [destinationAccountId, setDestinationAccountId] = useState('');
  const [amount, setAmount] = useState('0');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSourceAccountId('');
    setDestinationAccountId('');
    setAmount('0');
    setDate(new Date().toISOString().slice(0, 10));
    setNote('');
    setErrorToast(null);
  }, [open]);

  const canSubmit = Boolean(
    sourceAccountId &&
      destinationAccountId &&
      sourceAccountId !== destinationAccountId &&
      BigInt(amount || '0') > 0n &&
      !saving,
  );

  function submit() {
    if (!canSubmit) {
      setErrorToast('Pilih rekening sumber, tujuan, dan nominal transfer yang valid.');
      return;
    }
    setSaving(true);
    setErrorToast(null);
    void createTransactionService(getSupabaseBrowserClient)
      .transfer(workspaceId, {
        sourceAccountId,
        destinationAccountId,
        amount,
        date,
        key: crypto.randomUUID(),
        note,
      })
      .then(() => {
        onSuccess();
        onClose();
      })
      .catch((cause) => setErrorToast(humanizeTransferError(cause)))
      .finally(() => setSaving(false));
  }

  useEffect(() => {
    if (!errorToast) return;
    const timeout = window.setTimeout(() => setErrorToast(null), 3500);
    return () => window.clearTimeout(timeout);
  }, [errorToast]);

  return (
    <>
      <Dialog open={open} onClose={onClose} title="Transfer antar rekening">
        <div className="flex flex-col gap-4">
        {activeAccounts.length < 2 ? (
          <p className="rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">
            Minimal dua rekening aktif diperlukan untuk melakukan transfer.
          </p>
        ) : null}
        <Select
          label="Rekening sumber"
          value={sourceAccountId}
          onValueChange={setSourceAccountId}
          placeholder="Pilih rekening sumber"
          options={activeAccounts.map((account) => ({ value: account.id, label: account.name }))}
        />
        <Select
          label="Rekening tujuan"
          value={destinationAccountId}
          onValueChange={setDestinationAccountId}
          placeholder="Pilih rekening tujuan"
          options={activeAccounts
            .filter((account) => account.id !== sourceAccountId)
            .map((account) => ({ value: account.id, label: account.name }))}
        />
        <Input
          label="Nominal transfer"
          inputMode="numeric"
          value={formatAmount(amount)}
          onChange={(event) => setAmount(cleanAmount(event.target.value))}
        />
        <DatePicker label="Tanggal transfer" value={date} onChange={setDate} />
        <Input
          label="Catatan (opsional)"
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Contoh: pindah dana ke tabungan"
        />
        <Button disabled={!canSubmit} onClick={submit}>
          {saving ? 'Menyimpan...' : 'Simpan transfer'}
        </Button>
        </div>
      </Dialog>
      {errorToast ? <Toast message={errorToast} /> : null}
    </>
  );
}
