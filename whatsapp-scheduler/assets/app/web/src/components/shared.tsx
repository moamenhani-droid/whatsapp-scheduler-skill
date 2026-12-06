import type { ReactNode } from "react"
import { GlideGroup } from "@/components/glide"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { WaState } from "@/lib/api"
import { cn } from "@/lib/utils"

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-balance">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-pretty text-muted-foreground">{description}</p>}
      </div>
      {actions && <GlideGroup className="flex flex-wrap items-center gap-2">{actions}</GlideGroup>}
    </div>
  )
}

type Tone = "success" | "warning" | "danger" | "info" | "neutral"
const DOT: Record<Tone, string> = {
  success: "bg-success", warning: "bg-warning", danger: "bg-destructive", info: "bg-info", neutral: "bg-muted-foreground/60",
}
const TONE_TEXT: Record<Tone, string> = {
  success: "text-success border-success/25 bg-success/8",
  warning: "text-warning border-warning/30 bg-warning/8",
  danger: "text-destructive border-destructive/25 bg-destructive/8",
  info: "text-info border-info/25 bg-info/8",
  neutral: "text-muted-foreground",
}

/** شارة حالة بنقطة ملوّنة — نمط Origin UI. اللون ليس الدلالة الوحيدة: النص يصف الحالة دائماً. */
export function StatusBadge({ tone, children, pulse, className }: { tone: Tone; children: ReactNode; pulse?: boolean; className?: string }) {
  return (
    <Badge variant="outline" className={cn("h-6 gap-1.5 px-2 font-medium", TONE_TEXT[tone], className)}>
      <span aria-hidden className="relative flex size-1.5">
        {pulse && <span className={cn("absolute inline-flex size-full animate-ping rounded-full opacity-60", DOT[tone])} />}
        <span className={cn("relative inline-flex size-1.5 rounded-full", DOT[tone])} />
      </span>
      {children}
    </Badge>
  )
}

export const WA_STATE: Record<WaState, { label: string; tone: Tone }> = {
  ready: { label: "متصل", tone: "success" },
  qr: { label: "بانتظار مسح الرمز", tone: "danger" },
  error: { label: "خطأ في الاتصال", tone: "danger" },
  disconnected: { label: "انقطع — جارٍ إعادة الربط", tone: "danger" },
  loading: { label: "جارٍ التحميل…", tone: "warning" },
  authenticated: { label: "جارٍ التحميل…", tone: "warning" },
  starting: { label: "جارٍ الاتصال…", tone: "warning" },
}

export function ConnectionBadge({ state, className }: { state: WaState; className?: string }) {
  const s = WA_STATE[state] ?? WA_STATE.starting
  return <StatusBadge tone={s.tone} pulse={state === "ready"} className={className}>{s.label}</StatusBadge>
}

/** قائمة اختيار رقمية (ساعات/دقائق) */
export function NumberSelect({
  id, value, onChange, max, format, disabled,
}: {
  id?: string; value: number; onChange: (n: number) => void; max: number; format: (n: number) => string; disabled?: boolean
}) {
  return (
    <Select value={String(value)} onValueChange={(v) => onChange(Number(v))} disabled={disabled}>
      <SelectTrigger id={id} className="h-10 w-full"><SelectValue /></SelectTrigger>
      <SelectContent className="max-h-64">
        {Array.from({ length: max + 1 }, (_, i) => (
          <SelectItem key={i} value={String(i)}>{format(i)}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export const hourLabel = (i: number) => `${String(i).padStart(2, "0")}:00`

// نص مختلط (عربي + معرّفات/أخطاء إنجليزية): نعزل كل مقطع لاتيني باتجاه LTR حتى لا ينقلب ترتيبه
// داخل السطر العربي — مثلاً 120363…@g.us كانت تظهر g.us@120363…
const LTR_RUN = /[A-Za-z0-9](?:[\x20-\x7E\n]*[A-Za-z0-9)\]'"])?/g
export function BidiText({ text }: { text: string }) {
  const parts: React.ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(LTR_RUN)) {
    const i = m.index ?? 0
    if (i > last) parts.push(text.slice(last, i))
    parts.push(<bdi key={i} dir="ltr">{m[0]}</bdi>)
    last = i + m[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return <>{parts}</>
}
