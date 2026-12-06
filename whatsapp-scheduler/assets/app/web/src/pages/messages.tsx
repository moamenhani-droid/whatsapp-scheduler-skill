import { useEffect, useMemo, useRef, useState } from "react"
import {
  BanIcon, ClockIcon, CopyIcon, FileIcon, ImageIcon, InboxIcon, PaperclipIcon, PencilIcon, RefreshCwIcon,
  SearchIcon, SendIcon, TagIcon, Trash2Icon, TypeIcon, UserIcon, XIcon,
} from "lucide-react"
import { toast } from "sonner"
import { GlideGroup } from "@/components/glide"
import { useConfirm } from "@/components/confirm"
import { DatePicker, DateTimePicker, TimeInput } from "@/components/date-pickers"
import { FileDropzone } from "@/components/file-dropzone"
import { RecipientField } from "@/components/recipient-field"
import { BidiText, PageHeader, StatusBadge } from "@/components/shared"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { api, errMsg, type Message, type MsgStatus, type MsgType, type Recipient, type ScheduleType } from "@/lib/api"
import { useAppData } from "@/lib/app-data"
import {
  DATE_ANCHORED, RECURRING, SCHEDULE_TYPES, STATUS_AR, WEEKDAYS, firstSendHint, todayBaghdad, utcToBaghdad,
} from "@/lib/format"
import { cn } from "@/lib/utils"

const NO_SECTION = "__none__"

type Draft = {
  msgType: MsgType
  recipients: Recipient[]
  section: string
  text: string
  scheduleType: ScheduleType
  date: string       // «مرة واحدة»: التاريخ
  time: string       // «مرة واحدة»: الوقت
  dow: number
  dom: number
  intervalDays: number
  firstSend: string  // تاريخ أول إرسال للأنواع المرتبطة بتاريخ
  excludeDows: number[]
  sendTime: string   // ساعة الإرسال للرسائل المتكررة
}

const emptyDraft = (): Draft => ({
  msgType: "text", recipients: [], section: "", text: "", scheduleType: "once", date: "", time: "12:00",
  dow: 6, dom: 1, intervalDays: 7, firstSend: "", excludeDows: [], sendTime: "09:00",
})

function draftFromMessage(m: Message, keepRecipients: boolean): Draft {
  const at = m.scheduled_utc ? utcToBaghdad(m.scheduled_utc) : null
  return {
    msgType: m.msg_type,
    recipients: keepRecipients ? (m.recipients || []).map((r) => ({ type: r.type, id: r.id, label: r.label })) : [],
    section: m.section || "",
    text: m.text || "",
    scheduleType: m.schedule_type,
    date: m.schedule_type === "once" && at ? at.date : "",
    time: m.schedule_type === "once" && at ? at.time : "12:00",
    dow: m.rule_dow ?? 6,
    dom: m.rule_dom ?? 1,
    intervalDays: m.rule_interval_days || 7,
    firstSend: DATE_ANCHORED.includes(m.schedule_type) && at ? at.date : "",
    excludeDows: (m.exclude_dows || []).map(Number),
    sendTime: m.times?.[0] || "09:00",
  }
}

type LoadRequest = { message: Message; mode: "edit" | "copy"; nonce: number }

// ───────────────────────── نموذج الرسالة ─────────────────────────
function Composer({ request, onSaved }: { request: LoadRequest | null; onSaved: () => void }) {
  const { sections, templates } = useAppData()
  const [d, setD] = useState<Draft>(emptyDraft)
  const [file, setFile] = useState<File | null>(null)
  const [fileKey, setFileKey] = useState(0)
  const [editing, setEditing] = useState<{ id: number; fileName?: string; allowPast: boolean } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [errors, setErrors] = useState<Partial<Record<"recipients" | "text" | "date" | "firstSend" | "file", string>>>({})
  const [busy, setBusy] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }))

  // تحميل رسالة للتعديل أو النسخ
  useEffect(() => {
    if (!request) return
    const { message: m, mode } = request
    setD(draftFromMessage(m, mode === "edit"))
    setFile(null); setFileKey((k) => k + 1); setErrors({})
    if (mode === "edit") {
      const firstInPast = !!m.scheduled_utc && utcToBaghdad(m.scheduled_utc).date < todayBaghdad()
      setEditing({ id: m.id, fileName: m.msg_type !== "text" ? m.file_name : undefined, allowPast: firstInPast })
      const inactive = m.status !== "pending" && m.status !== "active"
      setNotice(!inactive ? null : m.schedule_type === "once"
        ? "تعديل رسالة غير نشطة — اختر وقتاً جديداً في المستقبل ليُعاد تفعيلها."
        : "تعديل رسالة غير نشطة — حفظ التعديلات يعيد تفعيلها.")
    } else {
      setEditing(null)
      setNotice("نُسخ نص الرسالة وجدولتها — اختر المستلمين ثم احفظها كرسالة جديدة.")
    }
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [request])

  const reset = () => {
    setD(emptyDraft()); setFile(null); setFileKey((k) => k + 1); setEditing(null); setNotice(null); setErrors({})
  }

  const t = d.scheduleType
  const submitLabel = editing ? "حفظ التعديلات" : (SCHEDULE_TYPES.find((s) => s.value === t)?.submit ?? "جدولة الإرسال")
  const hint = firstSendHint(t, d.firstSend, d.intervalDays)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const errs: typeof errors = {}
    if (!d.recipients.length) errs.recipients = "اختر مستلماً واحداً على الأقل"
    if (d.msgType === "text" && !d.text.trim()) errs.text = "اكتب نص الرسالة"
    if (d.msgType !== "text" && !file && !editing?.fileName) errs.file = d.msgType === "image" ? "ارفع صورة" : "ارفع ملفاً"
    if (t === "once" && !d.date) errs.date = "اختر تاريخ ووقت الإرسال"
    if (DATE_ANCHORED.includes(t) && !d.firstSend) errs.firstSend = "اختر تاريخ أول إرسال"
    setErrors(errs)
    if (Object.keys(errs).length) return

    const fd = new FormData()
    fd.append("recipients", JSON.stringify(d.recipients))
    fd.append("section", d.section)
    fd.append("msgType", d.msgType)
    fd.append("text", d.text)
    fd.append("scheduleType", t)
    fd.append("scheduledAt", d.date ? `${d.date} ${d.time}` : "")
    fd.append("times", JSON.stringify([d.sendTime]))
    fd.append("dow", String(d.dow))
    fd.append("dom", String(d.dom))
    fd.append("firstSendAt", d.firstSend)
    fd.append("intervalDays", String(d.intervalDays))
    fd.append("excludeDows", JSON.stringify(d.excludeDows))
    if (d.msgType !== "text" && file) fd.append("file", file)

    setBusy(true)
    try {
      if (editing) await api.form(`/api/messages/${editing.id}`, "PUT", fd)
      else await api.form("/api/schedule", "POST", fd)
      toast.success(editing ? "تم حفظ التعديلات" : t === "now" ? "أُرسلت الرسالة" : "تمت الجدولة بنجاح")
      reset()
      onSaved()
    } catch (err) {
      toast.error(errMsg(err))
    } finally { setBusy(false) }
  }

  return (
    <Card ref={cardRef} className="scroll-mt-20">
      <CardHeader>
        <CardTitle>{editing ? "تعديل الرسالة" : "رسالة جديدة"}</CardTitle>
        <CardDescription>اكتب الرسالة، اختر المستلمين، وحدّد وقت الإرسال بتوقيت بغداد.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate>
          <FieldGroup>
            {notice && (
              <Alert>
                <AlertDescription>{notice}</AlertDescription>
              </Alert>
            )}

            <Field>
              <FieldLabel>نوع المحتوى</FieldLabel>
              <ToggleGroup
                type="single" variant="outline" spacing={0} className="w-full"
                value={d.msgType}
                onValueChange={(v) => { if (v) { set("msgType", v as MsgType); setFile(null); setFileKey((k) => k + 1) } }}
              >
                <ToggleGroupItem value="text" className="h-10 flex-1"><TypeIcon aria-hidden /> نص</ToggleGroupItem>
                <ToggleGroupItem value="image" className="h-10 flex-1"><ImageIcon aria-hidden /> صورة</ToggleGroupItem>
                <ToggleGroupItem value="file" className="h-10 flex-1"><PaperclipIcon aria-hidden /> ملف</ToggleGroupItem>
              </ToggleGroup>
            </Field>

            <Field data-invalid={!!errors.recipients}>
              <FieldLabel htmlFor="msg-recipients">المستلمون</FieldLabel>
              <RecipientField
                id="msg-recipients" allowManual placeholder="اختر مستلماً أو أكثر…"
                value={d.recipients}
                onChange={(v) => { set("recipients", v); setErrors((p) => ({ ...p, recipients: undefined })) }}
              />
              {errors.recipients && <FieldError>{errors.recipients}</FieldError>}
            </Field>

            <Field>
              <FieldLabel htmlFor="msg-section">القسم</FieldLabel>
              <Select
                value={d.section || NO_SECTION}
                onValueChange={(v) => {
                  const name = v === NO_SECTION ? "" : v
                  const sec = sections.find((s) => s.name === name)
                  setD((p) => ({
                    ...p, section: name,
                    recipients: sec?.members?.length ? sec.members.map((m) => ({ type: m.type, id: m.id, label: m.label })) : p.recipients,
                  }))
                }}
              >
                <SelectTrigger id="msg-section" className="h-10 w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_SECTION}>بدون قسم</SelectItem>
                  {d.section && !sections.some((s) => s.name === d.section) && <SelectItem value={d.section}>{d.section}</SelectItem>}
                  {sections.map((s) => (
                    <SelectItem key={s.id} value={s.name}>{s.name}{s.members?.length ? ` (${s.members.length})` : ""}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>اختيار قسم يحدّد جهاته تلقائياً، ويمكنك إزالة أي جهة بعدها.</FieldDescription>
            </Field>

            <Field data-invalid={!!errors.text}>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="msg-text">{d.msgType === "text" ? "نص الرسالة" : "نص مرافق (اختياري)"}</FieldLabel>
                {templates.length > 0 && (
                  <Select value="" onValueChange={(v) => { const tpl = templates.find((x) => String(x.id) === v); if (tpl) set("text", tpl.content) }}>
                    <SelectTrigger size="sm" className="w-auto gap-1.5" aria-label="إدراج قالب"><SelectValue placeholder="إدراج قالب" /></SelectTrigger>
                    <SelectContent align="end">
                      {templates.map((tpl) => <SelectItem key={tpl.id} value={String(tpl.id)}>{tpl.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              </div>
              <Textarea
                id="msg-text" dir="auto" rows={5} placeholder="اكتب رسالتك هنا…" className="min-h-28"
                value={d.text} aria-invalid={!!errors.text}
                onChange={(e) => { set("text", e.target.value); setErrors((p) => ({ ...p, text: undefined })) }}
              />
              {errors.text && <FieldError>{errors.text}</FieldError>}
            </Field>

            {d.msgType !== "text" && (
              <Field data-invalid={!!errors.file}>
                <FieldLabel>{d.msgType === "image" ? "الصورة" : "الملف"}</FieldLabel>
                <FileDropzone
                  key={`${d.msgType}-${fileKey}`} image={d.msgType === "image"} currentName={editing?.fileName}
                  onChange={(f) => { setFile(f); setErrors((p) => ({ ...p, file: undefined })) }}
                />
                {errors.file && <FieldError>{errors.file}</FieldError>}
              </Field>
            )}

            <Field>
              <FieldLabel htmlFor="msg-schedule">وقت الإرسال (توقيت بغداد)</FieldLabel>
              <Select value={t} onValueChange={(v) => set("scheduleType", v as ScheduleType)}>
                <SelectTrigger id="msg-schedule" className="h-10 w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SCHEDULE_TYPES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>

            {t === "once" && (
              <Field data-invalid={!!errors.date}>
                <FieldLabel htmlFor="msg-once">التاريخ والوقت</FieldLabel>
                <DateTimePicker id="msg-once" date={d.date} time={d.time}
                  onChange={(date, time) => { setD((p) => ({ ...p, date, time })); setErrors((p) => ({ ...p, date: undefined })) }} />
                {errors.date && <FieldError>{errors.date}</FieldError>}
              </Field>
            )}

            {t === "weekly" && (
              <Field>
                <FieldLabel htmlFor="msg-dow">يوم الأسبوع</FieldLabel>
                <Select value={String(d.dow)} onValueChange={(v) => set("dow", Number(v))}>
                  <SelectTrigger id="msg-dow" className="h-10 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{WEEKDAYS.map((w) => <SelectItem key={w.value} value={String(w.value)}>{w.label}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
            )}

            {t === "monthly" && (
              <Field>
                <FieldLabel htmlFor="msg-dom">يوم الشهر</FieldLabel>
                <Select value={String(d.dom)} onValueChange={(v) => set("dom", Number(v))}>
                  <SelectTrigger id="msg-dom" className="h-10 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent className="max-h-64">
                    {Array.from({ length: 31 }, (_, i) => <SelectItem key={i + 1} value={String(i + 1)}>{i + 1}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            )}

            {t === "every_n_days" && (
              <Field>
                <FieldLabel htmlFor="msg-interval">كل كم يوم؟</FieldLabel>
                <Input id="msg-interval" type="number" inputMode="numeric" min={1} max={365} step={1} className="h-10"
                  value={d.intervalDays}
                  onChange={(e) => set("intervalDays", Math.max(1, Math.min(365, Number(e.target.value) || 1)))} />
              </Field>
            )}

            {DATE_ANCHORED.includes(t) && (
              <Field data-invalid={!!errors.firstSend}>
                <FieldLabel htmlFor="msg-first">تاريخ أول إرسال</FieldLabel>
                <DatePicker id="msg-first" value={d.firstSend} placeholder="اختر تاريخ أول رسالة…" allowPast={!!editing?.allowPast}
                  onChange={(v) => { set("firstSend", v); setErrors((p) => ({ ...p, firstSend: undefined })) }} />
                {errors.firstSend ? <FieldError>{errors.firstSend}</FieldError> : hint && <FieldDescription>{hint}</FieldDescription>}
              </Field>
            )}

            {t === "daily" && (
              <Field>
                <FieldLabel>استثناء أيام (لا يُرسَل فيها)</FieldLabel>
                <ToggleGroup type="multiple" variant="outline" size="sm" className="flex-wrap"
                  value={d.excludeDows.map(String)} onValueChange={(v) => set("excludeDows", v.map(Number))}>
                  {WEEKDAYS.map((w) => (
                    <ToggleGroupItem key={w.value} value={String(w.value)}
                      className="h-8 rounded-full px-3 data-[state=on]:border-destructive/40 data-[state=on]:bg-destructive/10 data-[state=on]:text-destructive">
                      {w.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </Field>
            )}

            {RECURRING.includes(t) && (
              <Field>
                <FieldLabel htmlFor="msg-time">ساعة الإرسال</FieldLabel>
                <TimeInput id="msg-time" value={d.sendTime} onChange={(v) => set("sendTime", v)} />
              </Field>
            )}

            <div className="flex flex-col gap-2">
              <Button type="submit" size="lg" className="h-11 w-full text-base" disabled={busy}>
                {busy ? <Spinner /> : <SendIcon className="rtl:-scale-x-100" aria-hidden />} {submitLabel}
              </Button>
              {(editing || notice) && (
                <Button type="button" variant="ghost" size="lg" className="w-full" onClick={reset} disabled={busy}>
                  <XIcon aria-hidden /> {editing ? "إلغاء التعديل" : "تفريغ النموذج"}
                </Button>
              )}
            </div>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}

// ───────────────────────── قائمة الرسائل ─────────────────────────
const STATUS_TONE: Record<MsgStatus, "success" | "warning" | "danger" | "info" | "neutral"> = {
  pending: "warning", active: "info", sent: "success", failed: "danger", cancelled: "neutral",
}
const TYPE_ICON = { text: TypeIcon, image: ImageIcon, file: FileIcon }

function IconAction({ label, onClick, children, danger }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} onClick={onClick}
          className={cn("text-muted-foreground", danger && "hover:bg-destructive/10 hover:text-destructive")}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

function MessageRow({ m, onEdit, onCopy, onCancel, onDelete }: {
  m: Message; onEdit: () => void; onCopy: () => void; onCancel: () => void; onDelete: () => void
}) {
  const TypeIc = TYPE_ICON[m.msg_type]
  const recips = (m.recipients || []).map((r) => r.label).join("، ") || m.recipient_label || ""
  const live = m.status === "pending" || m.status === "active"
  return (
    <li className="rounded-xl border bg-card p-3.5 transition-shadow hover:shadow-sm">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="line-clamp-3 text-sm leading-relaxed font-medium whitespace-pre-line" dir="auto">
            {m.msg_type !== "text" && (
              <span className="me-1.5 inline-flex items-center gap-1 align-middle text-muted-foreground">
                <TypeIc className="size-3.5" aria-hidden /><span dir="auto">{m.file_name}</span>{m.text ? " —" : ""}
              </span>
            )}
            {m.text}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex min-w-0 items-center gap-1"><UserIcon className="size-3.5 shrink-0" aria-hidden /><span className="truncate">{recips}</span></span>
            <span className="inline-flex items-center gap-1"><ClockIcon className="size-3.5 shrink-0" aria-hidden />{m.scheduled_display}{m.run_count > 0 ? ` · أُرسلت ${m.run_count}×` : ""}</span>
            {m.section && <Badge variant="secondary" className="h-5 gap-1 px-1.5 text-[0.7rem]"><TagIcon aria-hidden />{m.section}</Badge>}
          </div>
          {m.error && <p role="alert" className="rounded-md bg-destructive/8 px-2 py-1 text-xs text-destructive" dir="auto"><BidiText text={m.error} /></p>}
        </div>
        <StatusBadge tone={STATUS_TONE[m.status]} className="shrink-0">{STATUS_AR[m.status]}</StatusBadge>
      </div>
      <GlideGroup className="mt-2 flex items-center justify-end gap-1 border-t pt-2">
        {live && (
          <Button variant="ghost" size="sm" className="me-auto text-muted-foreground" onClick={onCancel} aria-label="إلغاء الجدولة">
            <BanIcon aria-hidden /> إلغاء<span className="hidden sm:inline"> الجدولة</span>
          </Button>
        )}
        <IconAction label="نسخ كرسالة جديدة" onClick={onCopy}><CopyIcon aria-hidden /></IconAction>
        <Button variant="outline" size="sm" onClick={onEdit}><PencilIcon aria-hidden /> تعديل</Button>
        <Button variant="outline" size="sm" onClick={onDelete}
          className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"><Trash2Icon aria-hidden /> حذف</Button>
      </GlideGroup>
    </li>
  )
}

// إلغاء/حذف رسالة مجدولة مع تأكيد — يُستعمل في قائمة الرسائل وفي «نظرة عامة»
export function useMessageActions() {
  const { reloadMessages } = useAppData()
  const confirm = useConfirm()
  const act = async (url: string, okText: string) => {
    try { await api.post(url); toast.success(okText) } catch (e) { toast.error(errMsg(e)) }
    void reloadMessages()
  }
  const preview = (m: Message) => (m.text || m.file_name || "").slice(0, 80)
  return {
    cancelMessage: async (m: Message) => {
      if (await confirm({ title: "إلغاء جدولة هذه الرسالة؟", description: `«${preview(m)}» — لن تُرسَل بعد الآن، وتبقى في القائمة بحالة «ملغاة».`, confirmText: "إلغاء الجدولة", destructive: true }))
        await act(`/api/cancel/${m.id}`, "أُلغيت الجدولة")
    },
    deleteMessage: async (m: Message) => {
      const live = m.status === "pending" || m.status === "active"
      if (await confirm({ title: "حذف هذه الرسالة نهائياً؟", description: `«${preview(m)}» — ${live ? "ستتوقف جدولتها وتُحذف" : "ستُحذف"} من القائمة ولا يمكن التراجع.`, confirmText: "حذف", destructive: true }))
        await act(`/api/delete/${m.id}`, "حُذفت الرسالة")
    },
  }
}

// طلب تعديل قادم من صفحة أخرى (نظرة عامة) — يُستهلك عند فتح صفحة الرسائل
let pendingEdit: Message | null = null
export const requestEdit = (m: Message) => { pendingEdit = m }

type StatusFilter = "all" | "live" | "sent" | "issues"
const matchStatus = (f: StatusFilter, s: MsgStatus) =>
  f === "all" || (f === "live" && (s === "pending" || s === "active")) || (f === "sent" && s === "sent") || (f === "issues" && (s === "failed" || s === "cancelled"))

function MessageList({ onLoad }: { onLoad: (m: Message, mode: "edit" | "copy") => void }) {
  const { messages, messagesLoaded, sections, reloadMessages } = useAppData()
  const [status, setStatus] = useState<StatusFilter>("all")
  const [section, setSection] = useState("")
  const [query, setQuery] = useState("")
  const [refreshing, setRefreshing] = useState(false)

  const counts = useMemo(() => ({
    all: messages.length,
    live: messages.filter((m) => matchStatus("live", m.status)).length,
    sent: messages.filter((m) => matchStatus("sent", m.status)).length,
    issues: messages.filter((m) => matchStatus("issues", m.status)).length,
  }), [messages])

  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    return messages.filter((m) =>
      matchStatus(status, m.status) &&
      (!section || (m.section || "") === section) &&
      (!q || (m.text || "").toLowerCase().includes(q) || (m.recipients || []).some((r) => r.label.toLowerCase().includes(q)) || (m.file_name || "").toLowerCase().includes(q)))
  }, [messages, status, section, query])

  const { cancelMessage, deleteMessage } = useMessageActions()

  return (
    <Card>
      <CardHeader>
        <CardTitle>الرسائل المجدولة</CardTitle>
        <CardDescription>كل الرسائل المعلّقة والمتكررة والمُرسلة.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Tabs value={status} onValueChange={(v) => setStatus(v as StatusFilter)}>
          <TabsList className="w-full">
            <TabsTrigger value="all">الكل <span className="text-muted-foreground">{counts.all}</span></TabsTrigger>
            <TabsTrigger value="live">نشطة <span className="text-muted-foreground">{counts.live}</span></TabsTrigger>
            <TabsTrigger value="sent">مُرسلة <span className="text-muted-foreground">{counts.sent}</span></TabsTrigger>
            <TabsTrigger value="issues">فشلت/ملغاة <span className="text-muted-foreground">{counts.issues}</span></TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-center gap-2">
          <InputGroup className="h-9 min-w-40 flex-1">
            <InputGroupAddon><SearchIcon aria-hidden /></InputGroupAddon>
            <InputGroupInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="بحث في النص أو المستلم…" aria-label="بحث في الرسائل" />
          </InputGroup>
          <Select value={section || NO_SECTION} onValueChange={(v) => setSection(v === NO_SECTION ? "" : v)}>
            <SelectTrigger className="h-9 w-40" aria-label="تصفية بالقسم"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_SECTION}>كل الأقسام</SelectItem>
              {sections.map((s) => <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <IconAction label="تحديث القائمة" onClick={async () => { setRefreshing(true); await reloadMessages(); setRefreshing(false) }}>
            <RefreshCwIcon className={cn(refreshing && "animate-spin")} aria-hidden />
          </IconAction>
        </div>

        {!messagesLoaded ? (
          <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
        ) : !items.length ? (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon"><InboxIcon /></EmptyMedia>
              <EmptyTitle>{messages.length ? "لا توجد رسائل مطابقة" : "لا توجد رسائل مجدولة"}</EmptyTitle>
              <EmptyDescription>{messages.length ? "غيّر التصفية أو كلمة البحث." : "أنشئ رسالتك الأولى من النموذج."}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="space-y-2">
            {items.map((m) => (
              <MessageRow key={m.id} m={m}
                onEdit={() => onLoad(m, "edit")}
                onCopy={() => onLoad(m, "copy")}
                onCancel={() => void cancelMessage(m)}
                onDelete={() => void deleteMessage(m)} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

export function MessagesPage() {
  const { reloadMessages } = useAppData()
  const [request, setRequest] = useState<LoadRequest | null>(() => {
    const m = pendingEdit
    pendingEdit = null
    return m ? { message: m, mode: "edit", nonce: Date.now() } : null
  })
  return (
    <>
      <PageHeader title="الرسائل" description="جدولة رسائل واتساب نصّية أو مع صور وملفات — مرة واحدة أو بتكرار." />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Composer request={request} onSaved={() => void reloadMessages()} />
        <MessageList onLoad={(message, mode) => setRequest({ message, mode, nonce: Date.now() })} />
      </div>
    </>
  )
}
