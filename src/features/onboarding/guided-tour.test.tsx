import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GUIDE_TOURS, GuidedTour } from './guided-tour';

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

  function renderExpenseTour() {
    const targets = GUIDE_TOURS.expense.map((step) => <div key={step.target} data-tour={step.target} />);
    return render(
      <>
        {targets}
        <GuidedTour page="expense" userId="user-a" ready />
      </>,
    );
  }

  it('shows the first visit tour and moves through the page-specific steps', async () => {
    renderExpenseTour();

    expect(await screen.findByRole('heading', { name: 'Pilih dompet' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Langkah 1 dari 4' })).toHaveAttribute('aria-valuenow', '1');
    expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' });
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut' }));
    expect(screen.getByRole('heading', { name: 'Masukkan nominal' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Langkah 2 dari 4' })).toHaveAttribute('aria-valuenow', '2');
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut' }));
    expect(screen.getByRole('heading', { name: 'Bagi ke budget' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut' }));
    expect(screen.getByRole('heading', { name: 'Simpan transaksi' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Selesai' }));
    expect(screen.queryByRole('dialog', { name: 'Panduan penggunaan berUang' })).not.toBeInTheDocument();
    expect(window.localStorage.getItem('beruang:guide-tour:user-a:expense')).toBe('seen');
  });

  it('uses smooth target scrolling when reduced motion is not requested', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    renderExpenseTour();

    expect(await screen.findByRole('heading', { name: 'Pilih dompet' })).toBeInTheDocument();
    expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
  });

  it('reopens a completed page tour from the account settings link', async () => {
    window.localStorage.setItem('beruang:guide-tour:user-a:budget', 'seen');
    window.history.replaceState(null, '', '/budget/?panduan=budget');

    const targets = GUIDE_TOURS.budget.map((step) => <div key={step.target} data-tour={step.target} />);
    render(
      <>
        {targets}
        <GuidedTour page="budget" userId="user-a" ready />
      </>,
    );

    expect(await screen.findByRole('heading', { name: 'Pilih periode' })).toBeInTheDocument();
    expect(window.location.search).toBe('');
  });
});
