'use client';

import * as Popover from '@radix-ui/react-popover';
import { format, isValid, parseISO } from 'date-fns';
import { id } from 'date-fns/locale';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useState } from 'react';
import { DayPicker, type DateRange } from 'react-day-picker';
import { Button } from './button';

export function DateRangePicker({
  label,
  startDate,
  endDate,
  onChange,
}: {
  label: string;
  startDate: string;
  endDate: string;
  onChange: (range: { startDate: string; endDate: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draftRange, setDraftRange] = useState<DateRange | undefined>();
  const trigger = useId();
  const from = parseISO(startDate);
  const to = parseISO(endDate);
  const validFrom = startDate && isValid(from) ? from : undefined;
  const validTo = endDate && isValid(to) ? to : undefined;
  const selected: DateRange | undefined = draftRange ?? (validFrom
    ? { from: validFrom, to: validTo }
    : undefined);

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium" htmlFor={trigger}>
        {label}
      </label>
      <Popover.Root
        open={open}
        onOpenChange={(nextOpen) => {
          if (nextOpen) {
            setDraftRange(validFrom ? { from: validFrom, to: validTo } : undefined);
          }
          setOpen(nextOpen);
        }}
      >
        <Popover.Trigger asChild>
          <Button
            id={trigger}
            variant="secondary"
            className="min-h-11 justify-start px-3 font-normal"
          >
            <CalendarDays aria-hidden="true" className="text-muted-foreground" />
            {validFrom && validTo
              ? `${format(validFrom, 'd MMM yyyy', { locale: id })} – ${format(validTo, 'd MMM yyyy', { locale: id })}`
              : 'Pilih rentang tanggal'}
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
              mode="range"
              min={1}
              autoFocus
              locale={id}
              selected={selected}
              defaultMonth={validFrom ?? new Date()}
              onSelect={(range) => {
                if (!range?.from) return;
                const completeRange =
                  range.to && range.to.getTime() > range.from.getTime()
                    ? { from: range.from, to: range.to }
                    : { from: range.from, to: undefined };
                setDraftRange(completeRange);
                onChange({
                  startDate: format(range.from, 'yyyy-MM-dd'),
                  endDate: completeRange.to ? format(completeRange.to, 'yyyy-MM-dd') : '',
                });
                if (completeRange.to) setOpen(false);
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
                range_start: '[&>button]:rounded-l-lg [&>button]:bg-primary [&>button]:text-primary-foreground',
                range_middle: '[&>button]:bg-primary/15',
                range_end: '[&>button]:rounded-r-lg [&>button]:bg-primary [&>button]:text-primary-foreground',
                selected: '[&>button]:bg-primary [&>button]:text-primary-foreground',
                today: 'font-bold underline underline-offset-4',
              }}
            />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
