import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { Button } from './button';
import { DatePicker } from './date-picker';
import { Input } from './input';
import { Select } from './select';

it('labels fields and keeps the account selector disabled until options load', () => {
  render(
    <>
      <Input label="Nominal" />
      <Select label="Rekening" value="" options={[]} onValueChange={() => {}} />
      <Button>Batal</Button>
    </>,
  );
  expect(screen.getByLabelText('Nominal')).toBeVisible();
  expect(screen.getByRole('combobox', { name: /Rekening/ })).toBeDisabled();
  expect(screen.getByText('Batal')).toHaveAttribute('type', 'button');
});

it('selects a local calendar day and dismisses the popover', async () => {
  function Example() {
    const [date, setDate] = useState('2026-12-19');
    return <DatePicker label="Tanggal" value={date} onChange={setDate} />;
  }
  const user = userEvent.setup();
  render(<Example />);
  await user.click(screen.getByText('19 Desember 2026'));
  await user.click(await screen.findByText('21'));
  expect(screen.getByText('21 Desember 2026')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
});
