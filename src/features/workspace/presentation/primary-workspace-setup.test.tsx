import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PrimaryWorkspaceSetup } from './primary-workspace-setup';

describe('PrimaryWorkspaceSetup', () => {
  it('submits a trimmed workspace name', async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn(async () => {});

    render(<PrimaryWorkspaceSetup onCreate={onCreate} />);

    await user.type(screen.getByRole('textbox', { name: 'Nama workspace' }), '  Keuangan Keluarga  ');
    await user.click(screen.getByRole('button', { name: 'Lanjutkan' }));

    expect(onCreate).toHaveBeenCalledWith('Keuangan Keluarga');
  });

  it('shows a retry message when workspace creation fails', async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn(async () => { throw new Error('network'); });

    render(<PrimaryWorkspaceSetup onCreate={onCreate} />);

    await user.type(screen.getByRole('textbox', { name: 'Nama workspace' }), 'Keuangan Saya');
    await user.click(screen.getByRole('button', { name: 'Lanjutkan' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Periksa koneksi lalu coba lagi/i);
  });
});
