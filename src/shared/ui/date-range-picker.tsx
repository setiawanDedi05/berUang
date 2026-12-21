'use client';

import * as Popover from '@radix-ui/react-popover';
import { format, isValid, parseISO } from 'date-fns';
import { id } from 'date-fns/locale';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useState } from 'react';
import { DayPicker } from 'react-day-picker';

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
  const [selecting, setSelecting] = useState<'start' | 'end'>('start');
  const [draftStart, setDraftStart] = useState<Date | undefined>();
  const [draftEnd, setDraftEnd] = useState<Date | undefined>();
  const trigger = useId();
  const from = parseISO(startDate);
  const to = parseISO(endDate);
  const validFrom = startDate && isValid(from) ? from : undefined;
  const validTo = endDate && isValid(to) ? to : undefined;
  const displayedStart = open && selecting === 'end' ? draftStart ?? validFrom : validFrom;
  const displayedEnd = open && selecting === 'end' ? draftEnd : validTo;
  const selected = selecting === 'start' ? validFrom : draftEnd ?? draftStart;

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium" htmlFor={trigger}>
        {label}
      </label>
      <p className="text-xs text-muted-foreground">Tentukan tanggal mulai, lalu tanggal selesai.</p>
      <Popover.Root
        open={open}
        onOpenChange={setOpen}
      >
        <div className="grid grid-cols-2 gap-2">
          <Popover.Trigger asChild>
            <button
              id={trigger}
              type="button"
              onClick={() => { setSelecting('start'); setDraftStart(undefined); setDraftEnd(undefined); }}
              className="flex min-h-14 flex-col items-start justify-center rounded-lg border bg-background px-3 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="text-xs text-muted-foreground">Tanggal mulai</span>
              <span className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-medium">
                <CalendarDays aria-hidden="true" className="size-4 text-muted-foreground" />
                {displayedStart ? format(displayedStart, 'd MMM yyyy', { locale: id }) : 'Pilih tanggal'}
              </span>
            </button>
          </Popover.Trigger>
          <Popover.Trigger asChild>
            <button
              type="button"
              disabled={!validFrom}
              onClick={() => { setSelecting('end'); setDraftStart(validFrom); setDraftEnd(validTo); }}
              className="flex min-h-14 flex-col items-start justify-center rounded-lg border bg-background px-3 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="text-xs text-muted-foreground">Tanggal selesai</span>
              <span className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-medium">
                <CalendarDays aria-hidden="true" className="size-4 text-muted-foreground" />
                {displayedEnd ? format(displayedEnd, 'd MMM yyyy', { locale: id }) : 'Pilih tanggal'}
              </span>
            </button>
          </Popover.Trigger>
        </div>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={5}
            collisionPadding={8}
            aria-label={label}
            className="z-[70] w-[min(22rem,calc(100vw_-_1rem))] max-h-[var(--radix-popover-content-available-height)] overflow-auto rounded-xl border bg-popover p-3 text-popover-foreground shadow-md"
          >
            <p className="mb-2 text-sm font-medium" aria-live="polite">
              {selecting === 'start'
                ? 'Pilih tanggal mulai'
                : displayedStart
                  ? `Tanggal mulai: ${format(displayedStart, 'd MMMM yyyy', { locale: id })}. Pilih tanggal selesai.`
                  : 'Pilih tanggal mulai terlebih dahulu.'}
            </p>
            <DayPicker
              mode="single"
              autoFocus
              locale={id}
              selected={selected}
              defaultMonth={selecting === 'end' ? displayedStart ?? new Date() : validFrom ?? new Date()}
              disabled={selecting === 'end' && displayedStart ? { before: displayedStart } : undefined}
              onSelect={(range) => {
                if (!range) return;
                if (selecting === 'start') {
                  setDraftStart(range);
                  setDraftEnd(undefined);
                  setSelecting('end');
                  return;
                }
                const nextStart = draftStart ?? validFrom;
                if (!nextStart || range < nextStart) return;
                onChange({ startDate: format(nextStart, 'yyyy-MM-dd'), endDate: format(range, 'yyyy-MM-dd') });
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
