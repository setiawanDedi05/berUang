'use client';

import * as Popover from '@radix-ui/react-popover';
import { format, isValid, parseISO } from 'date-fns';
import { id } from 'date-fns/locale';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import { Button } from './button';

export function DatePicker({
  label,
  value,
  onChange,
  minDate,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  minDate?: string;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useId();
  const parsedValue = value ? parseISO(value) : undefined;
  const selected = parsedValue && isValid(parsedValue) ? parsedValue : undefined;
  const parsedMinDate = minDate ? parseISO(minDate) : undefined;
  const validMinDate = parsedMinDate && isValid(parsedMinDate) ? parsedMinDate : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium" htmlFor={trigger}>
        {label}
      </label>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <Button
            id={trigger}
            variant="secondary"
            className="min-h-11 justify-start px-3 font-normal"
          >
            <CalendarDays aria-hidden="true" className="text-muted-foreground" />
            {selected ? format(selected, 'd MMMM yyyy', { locale: id }) : 'Pilih tanggal'}
          </Button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={5}
            collisionPadding={8}
            aria-label={label}
            className="z-[70] w-[min(22rem,calc(100vw_-_1rem))] max-h-[var(--radix-popover-content-available-height)] overflow-auto rounded-xl border bg-popover p-3 text-popover-foreground shadow-md"
          >
            <DayPicker
              mode="single"
              required
              autoFocus
              locale={id}
              selected={selected}
              defaultMonth={selected ?? new Date()}
              disabled={validMinDate ? { before: validMinDate } : undefined}
              onSelect={(day) => {
                if (!day) return;
                onChange(format(day, 'yyyy-MM-dd'));
                setOpen(false);
              }}
              components={{
                Chevron: ({ orientation }) =>
                  orientation === 'left' ? (
                    <ChevronLeft className="size-4" />
                  ) : (
                    <ChevronRight className="size-4" />
                  ),
              }}
              classNames={{
                months: 'relative',
                nav: 'absolute inset-x-0 flex justify-between',
                button_previous: 'grid size-11 place-items-center rounded-lg hover:bg-accent',
                button_next: 'grid size-11 place-items-center rounded-lg hover:bg-accent',
                month_caption: 'flex h-11 items-center justify-center text-sm font-semibold',
                month_grid: 'w-full table-fixed text-center text-sm',
                weekday: 'h-8 text-xs font-normal text-muted-foreground',
                day: 'p-0',
                day_button: 'h-11 w-full rounded-lg hover:bg-accent',
                disabled: 'cursor-not-allowed text-muted-foreground opacity-40 [&>button]:pointer-events-none',
                selected: '[&>button]:bg-primary [&>button]:text-primary-foreground',
                today: 'font-bold underline underline-offset-4',
              }}
            />
            <Button
              variant="ghost"
              fullWidth
              size="sm"
              onClick={() => {
                onChange(format(new Date(), 'yyyy-MM-dd'));
                setOpen(false);
              }}
            >
              Hari ini
            </Button>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
