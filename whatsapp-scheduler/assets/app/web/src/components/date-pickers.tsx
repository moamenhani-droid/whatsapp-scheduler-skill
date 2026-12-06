// منتقيا التاريخ والتاريخ+الوقت — على نمط Origin UI (تقويم React DayPicker + حقل وقت).
// القيم نصوص «كما اختارها المستخدم» بتوقيت بغداد: YYYY-MM-DD و HH:mm، بلا تحويل منطقة زمنية.
import { useState } from "react"
import { CalendarIcon, ClockIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { MONTHS_AR, dateToYmd, time12, todayBaghdad, ymdLabel, ymdToDate } from "@/lib/format"
import { cn } from "@/lib/utils"

// حرف واحد لكل يوم (الأحد…السبت) — الأسماء الكاملة لا تسعها خانة التقويم
const WEEKDAY_SHORT = ["ح", "ن", "ث", "ر", "خ", "ج", "س"]

function ArabicCalendar({ value, onSelect, minYmd }: { value: string; onSelect: (ymd: string) => void; minYmd?: string }) {
  return (
    <Calendar
      mode="single"
      dir="rtl"
      weekStartsOn={6}
      selected={value ? ymdToDate(value) : undefined}
      defaultMonth={value ? ymdToDate(value) : undefined}
      onSelect={(d) => { if (d) onSelect(dateToYmd(d)) }}
      disabled={minYmd ? { before: ymdToDate(minYmd) } : undefined}
      formatters={{
        formatCaption: (d) => `${MONTHS_AR[d.getMonth()]} ${d.getFullYear()}`,
        formatWeekdayName: (d) => WEEKDAY_SHORT[d.getDay()],
      }}
      className="p-2"
    />
  )
}

const triggerClass = (filled: boolean) =>
  cn("h-10 w-full justify-start gap-2.5 px-3 font-normal", !filled && "text-muted-foreground")

export function DatePicker({
  value, onChange, placeholder = "اختر التاريخ…", minYmd, id, allowPast = false,
}: {
  value: string; onChange: (ymd: string) => void; placeholder?: string; minYmd?: string; id?: string; allowPast?: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" className={triggerClass(!!value)}>
          <CalendarIcon className="text-muted-foreground" aria-hidden />
          {value ? ymdLabel(value) : placeholder}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <ArabicCalendar value={value} minYmd={allowPast ? undefined : (minYmd ?? todayBaghdad())}
          onSelect={(ymd) => { onChange(ymd); setOpen(false) }} />
      </PopoverContent>
    </Popover>
  )
}

export function DateTimePicker({
  date, time, onChange, placeholder = "اختر التاريخ والوقت…", id,
}: {
  date: string; time: string; onChange: (date: string, time: string) => void; placeholder?: string; id?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" className={triggerClass(!!date)}>
          <CalendarIcon className="text-muted-foreground" aria-hidden />
          {date ? `${ymdLabel(date)} — ${time12(time)}` : placeholder}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <ArabicCalendar value={date} minYmd={todayBaghdad()} onSelect={(ymd) => onChange(ymd, time)} />
        <div className="flex items-center gap-3 border-t p-3">
          <Label htmlFor={`${id}-time`} className="text-xs">الوقت</Label>
          <TimeInput id={`${id}-time`} value={time} onChange={(t) => onChange(date || todayBaghdad(), t)} className="grow" />
          <Button type="button" size="lg" onClick={() => setOpen(false)}>تم</Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

export function TimeInput({ value, onChange, id, className }: { value: string; onChange: (hhmm: string) => void; id?: string; className?: string }) {
  return (
    <div dir="ltr" className={cn("relative", className)}>
      <Input
        id={id}
        type="time"
        dir="ltr"
        value={value}
        onChange={(e) => { if (e.target.value) onChange(e.target.value) }}
        className="peer h-10 appearance-none ps-9 [&::-webkit-calendar-picker-indicator]:hidden"
      />
      <div className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3 text-muted-foreground peer-disabled:opacity-50">
        <ClockIcon className="size-4" aria-hidden />
      </div>
    </div>
  )
}
