import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GuidedTour } from './guided-tour';

describe('GuidedTour', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue({ length: 1 } as DOMRectList);
  });

  it('shows the first visit tour and moves through the dashboard steps', async () => {
    render(
      <>
        <div data-tour="summary" />
        <a data-tour="catat" />
        <a data-tour="budget" />
        <GuidedTour userId="user-a" ready />
      </>,
    );

    expect(await screen.findByRole('heading', { name: 'Ringkasan keuangan' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut' }));
    expect(screen.getByRole('heading', { name: 'Catat transaksi' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut' }));
    expect(screen.getByRole('heading', { name: 'Atur budget' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Selesai' }));
    expect(screen.queryByRole('dialog', { name: 'Panduan penggunaan berUang' })).not.toBeInTheDocument();
    expect(window.localStorage.getItem('beruang:home-tour:user-a')).toBe('seen');
  });

  it('can be reopened from the account settings link after it was completed', async () => {
    window.localStorage.setItem('beruang:home-tour:user-a', 'seen');
    window.history.replaceState(null, '', '/?panduan=1');

    render(
      <>
        <div data-tour="summary" />
        <a data-tour="catat" />
        <a data-tour="budget" />
        <GuidedTour userId="user-a" ready />
      </>,
    );

    expect(await screen.findByRole('heading', { name: 'Ringkasan keuangan' })).toBeInTheDocument();
    expect(window.location.search).toBe('');
  });
});
