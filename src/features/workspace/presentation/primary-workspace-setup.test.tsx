import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { JoinOnlyWorkspaceState, PrimaryWorkspaceSetup } from './primary-workspace-setup';

describe('PrimaryWorkspaceSetup', () => {
  it('submits a trimmed workspace name', async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn(async () => {});

    render(<PrimaryWorkspaceSetup onCreate={onCreate} onJoinOnly={vi.fn()} />);

    await user.type(screen.getByRole('textbox', { name: 'Nama workspace' }), '  Keuangan Keluarga  ');
    await user.click(screen.getByRole('button', { name: 'Lanjutkan' }));

    expect(onCreate).toHaveBeenCalledWith('Keuangan Keluarga');
  });

  it('shows a retry message when workspace creation fails', async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn(async () => { throw new Error('network'); });

    render(<PrimaryWorkspaceSetup onCreate={onCreate} onJoinOnly={vi.fn()} />);

    await user.type(screen.getByRole('textbox', { name: 'Nama workspace' }), 'Keuangan Saya');
    await user.click(screen.getByRole('button', { name: 'Lanjutkan' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Periksa koneksi lalu coba lagi/i);
  });

  it('offers a join-only path without creating a workspace', async () => {
    const user = userEvent.setup();
    const onJoinOnly = vi.fn();

    render(<PrimaryWorkspaceSetup onCreate={vi.fn(async () => {})} onJoinOnly={onJoinOnly} />);
    await user.click(screen.getByRole('button', { name: 'Saya akan bergabung ke workspace orang lain' }));

    expect(onJoinOnly).toHaveBeenCalledOnce();
  });

  it('lets join-only users check invitations or switch to creating a workspace', async () => {
    const user = userEvent.setup();
    const onRefresh = vi.fn(async () => {});
    const onCreateWorkspace = vi.fn();

    render(<JoinOnlyWorkspaceState onRefresh={onRefresh} onCreateWorkspace={onCreateWorkspace} />);
    await user.click(screen.getByRole('button', { name: 'Periksa undangan' }));
    await user.click(screen.getByRole('button', { name: 'Buat workspace sendiri' }));

    expect(onRefresh).toHaveBeenCalledOnce();
    expect(onCreateWorkspace).toHaveBeenCalledOnce();
  });
});
