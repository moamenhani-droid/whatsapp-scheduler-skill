import { useCallback, useEffect, useState } from "react"
import { BarChart3Icon, EyeIcon, PackageIcon, PauseIcon, PlayIcon, SendIcon, TriangleAlertIcon } from "lucide-react"
import { toast } from "sonner"
import { GlideGroup } from "@/components/glide"
import { RecipientField } from "@/components/recipient-field"
import { NumberSelect, PageHeader, StatusBadge, hourLabel } from "@/components/shared"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  api, errMsg, type Recipient, type SalesDailyConfig, type SalesDailyStatus, type SalesReportConfig, type SalesReportStatus,
} from "@/lib/api"
import { usePolling } from "@/lib/app-data"
import { fmtDateTime } from "@/lib/format"

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)))

// معاينة التقرير داخل الموقع — نفس HTML الذي يُحوَّل إلى PDF
function PreviewDialog({ url, title, open, onOpenChange }: { url: string; title: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [html, setHtml] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!open) return
    setHtml(null); setError(null)
    api.post<{ html: string }>(url, {}).then((d) => setHtml(d.html)).catch((e) => setError(errMsg(e)))
  }, [open, url])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(52rem,92dvh)] flex-col sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>معاينة حيّة ببيانات اللحظة — كما ستظهر في ملف PDF.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-hidden rounded-lg border bg-muted/30">
          {html ? (
            <iframe title={title} srcDoc={html} className="size-full bg-white" />
          ) : (
            <div className="grid size-full place-items-center p-6 text-center text-sm text-muted-foreground" aria-live="polite">
              {error ? <span className="text-destructive">{error}</span> : <span className="inline-flex items-center gap-2"><Spinner /> جارٍ جلب البيانات…</span>}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function MetaLine({ parts }: { parts: (string | false | null | undefined)[] }) {
  const shown = parts.filter(Boolean) as string[]
  if (!shown.length) return null
  return <p className="text-xs leading-relaxed text-muted-foreground">{shown.join(" · ")}</p>
}

function ReportActions({ on, busy, onStart, onStop, onPreview, onTest }: {
  on: boolean; busy: string | null; onStart: () => void; onStop: () => void; onPreview: () => void; onTest: () => void
}) {
  return (
    <GlideGroup className="flex w-full flex-wrap gap-2">
      {on ? (
        <Button variant="outline" size="lg" onClick={onStop} disabled={!!busy}>{busy === "stop" ? <Spinner /> : <PauseIcon aria-hidden />} إيقاف الإرسال</Button>
      ) : (
        <Button size="lg" onClick={onStart} disabled={!!busy}>{busy === "start" ? <Spinner /> : <PlayIcon className="rtl:-scale-x-100" aria-hidden />} تفعيل الإرسال</Button>
      )}
      <Button variant="outline" size="lg" onClick={onPreview}><EyeIcon aria-hidden /> معاينة</Button>
      <Button variant="outline" size="lg" onClick={onTest} disabled={!!busy}>{busy === "test" ? <Spinner /> : <SendIcon className="rtl:-scale-x-100" aria-hidden />} إرسال تجريبي</Button>
    </GlideGroup>
  )
}

// ───────────────────────── تقرير مبيعات المخزن (المتبقي) ─────────────────────────
const INV_DEFAULT: SalesReportConfig = { mainAccountId: "", branch: "", limit: 1000, page: 1, startHour: 12, endHour: 23, intervalHours: 1, intervalMinutes: 0 }

function InventoryReport() {
  const [st, setSt] = useState<SalesReportStatus | null>(null)
  const [cfg, setCfg] = useState<SalesReportConfig>(INV_DEFAULT)
  const [recipients, setRecipients] = useState<Recipient[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const on = !!(st?.enabled && st.running)

  const apply = useCallback((d: SalesReportStatus, syncForm: boolean) => {
    setSt(d)
    if (!syncForm) return
    if (d.recipients?.length) setRecipients(d.recipients)
    else if (d.recipient) setRecipients([d.recipient])
    if (d.config) setCfg({ ...INV_DEFAULT, ...d.config })
  }, [])
  useEffect(() => { api.get<SalesReportStatus>("/api/sales-report").then((d) => apply(d, true)).catch(() => {}) }, [apply])
  usePolling(() => { api.get<SalesReportStatus>("/api/sales-report").then((d) => apply(d, false)).catch(() => {}) }, 15000)

  const normalized = (c: SalesReportConfig): SalesReportConfig => {
    const startHour = clamp(c.startHour, 0, 23)
    const endHour = Math.max(startHour, clamp(c.endHour, 0, 23))
    let intervalHours = clamp(c.intervalHours, 0, 23)
    const intervalMinutes = clamp(c.intervalMinutes, 0, 59)
    if (intervalHours * 60 + intervalMinutes < 1) intervalHours = 1
    return { ...c, mainAccountId: c.mainAccountId.trim(), branch: c.branch.trim(), limit: Number(c.limit) || 1000, page: Number(c.page) || 1, startHour, endHour, intervalHours, intervalMinutes }
  }

  const start = async (next = cfg, okText?: string) => {
    if (!recipients.length) { toast.error("اختر مستلماً واحداً على الأقل"); return }
    setBusy("start")
    try {
      const d = await api.post<SalesReportStatus>("/api/sales-report/start", { recipients, config: normalized(next) })
      apply(d, true)
      toast.success(okText ?? `تم التفعيل — ${d.schedule || "سيُرسل التقرير حسب التوقيت المحدّد"}`)
    } catch (e) { toast.error(errMsg(e)) } finally { setBusy(null) }
  }
  // تغيير التوقيت أثناء التشغيل يُطبَّق فوراً (إعادة جدولة)
  const setTiming = (patch: Partial<SalesReportConfig>) => {
    const next = { ...cfg, ...patch }
    setCfg(next)
    if (on && recipients.length) void start(next, "تم تحديث التوقيت")
  }
  const stop = async () => {
    setBusy("stop")
    try { apply(await api.post<SalesReportStatus>("/api/sales-report/stop", {}), false); toast.success("تم إيقاف الإرسال التلقائي") }
    catch (e) { toast.error(errMsg(e)) } finally { setBusy(null) }
  }
  const test = async () => {
    if (!recipients.length) { toast.error("اختر مستلماً واحداً على الأقل"); return }
    setBusy("test")
    try { await api.post("/api/sales-report/test", { recipients, config: normalized(cfg) }); toast.success("تم إرسال التقرير التجريبي") }
    catch (e) { toast.error(errMsg(e)) } finally { setBusy(null) }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><PackageIcon className="size-4 text-primary" aria-hidden /> تقرير مبيعات المخزن</CardTitle>
        <CardDescription>يجلب بيانات المتبقي ويرسلها كملف PDF عبر واتساب حسب التوقيت الذي تحدّده — لحم، دجاج، سمك، ضلع وكتف.</CardDescription>
        <CardAction>{on ? <StatusBadge tone="success" pulse>يعمل</StatusBadge> : <StatusBadge tone="neutral">متوقف</StatusBadge>}</CardAction>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          {st && st.apiConfigured === false && (
            <Alert variant="destructive">
              <TriangleAlertIcon />
              <AlertTitle>بيانات الربط مع نظام المبيعات ناقصة</AlertTitle>
              <AlertDescription>SALES_API_TOKEN غير مضبوط في ملف ‎.env على الخادم.</AlertDescription>
            </Alert>
          )}

          <div>
            <p className="mb-2 text-sm font-medium">توقيت الإرسال (بتوقيت بغداد)</p>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Field><FieldLabel htmlFor="inv-start">يبدأ الساعة</FieldLabel><NumberSelect id="inv-start" max={23} format={hourLabel} value={cfg.startHour} onChange={(v) => setTiming({ startHour: v })} /></Field>
              <Field><FieldLabel htmlFor="inv-end">ينتهي الساعة</FieldLabel><NumberSelect id="inv-end" max={23} format={hourLabel} value={cfg.endHour} onChange={(v) => setTiming({ endHour: v })} /></Field>
              <Field><FieldLabel htmlFor="inv-ih">يتكرر كل (ساعة)</FieldLabel><NumberSelect id="inv-ih" max={23} format={(i) => `${i} ساعة`} value={cfg.intervalHours} onChange={(v) => setTiming({ intervalHours: v })} /></Field>
              <Field><FieldLabel htmlFor="inv-im">و (دقيقة)</FieldLabel><NumberSelect id="inv-im" max={59} format={(i) => `${i} دقيقة`} value={cfg.intervalMinutes} onChange={(v) => setTiming({ intervalMinutes: v })} /></Field>
            </div>
          </div>

          <Field>
            <FieldLabel htmlFor="inv-recipients">المستلمون (جهات و/أو كروبات)</FieldLabel>
            <RecipientField id="inv-recipients" allowManual value={recipients} onChange={setRecipients} disabled={on} />
            {on && <p className="text-xs text-muted-foreground">أوقف الإرسال لتغيير المستلمين.</p>}
          </Field>

          <Accordion type="single" collapsible className="rounded-lg border px-3">
            <AccordionItem value="api" className="border-0">
              <AccordionTrigger className="text-sm">إعدادات الربط المتقدمة</AccordionTrigger>
              <AccordionContent>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-5" dir="ltr">
                  <Field className="col-span-2"><FieldLabel htmlFor="inv-acc">MAIN_ACCOUNT_ID</FieldLabel><Input id="inv-acc" disabled={on} value={cfg.mainAccountId} onChange={(e) => setCfg({ ...cfg, mainAccountId: e.target.value })} /></Field>
                  <Field><FieldLabel htmlFor="inv-branch">BRANCH</FieldLabel><Input id="inv-branch" disabled={on} value={cfg.branch} onChange={(e) => setCfg({ ...cfg, branch: e.target.value })} /></Field>
                  <Field><FieldLabel htmlFor="inv-limit">LIMIT</FieldLabel><Input id="inv-limit" type="number" disabled={on} value={cfg.limit} onChange={(e) => setCfg({ ...cfg, limit: Number(e.target.value) })} /></Field>
                  <Field><FieldLabel htmlFor="inv-page">PAGE</FieldLabel><Input id="inv-page" type="number" disabled={on} value={cfg.page} onChange={(e) => setCfg({ ...cfg, page: Number(e.target.value) })} /></Field>
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>

          <MetaLine parts={[
            st?.schedule && `الجدولة: ${st.schedule}`,
            st?.running && st.inWindow === false && "خارج وقت الإرسال حالياً",
            st?.lastRun && `آخر إرسال: ${fmtDateTime(st.lastRun)}`,
            !!st?.runCount && `عدد الإرسالات: ${st.runCount}`,
          ]} />
        </FieldGroup>
      </CardContent>
      <CardFooter>
        <ReportActions on={on} busy={busy} onStart={() => start()} onStop={stop} onPreview={() => setPreview(true)} onTest={test} />
      </CardFooter>
      <PreviewDialog url="/api/sales-report/preview" title="معاينة تقرير المخزن" open={preview} onOpenChange={setPreview} />
    </Card>
  )
}

// ───────────────────────── تقرير المبيعات اليومي ─────────────────────────
const SD_DEFAULT: SalesDailyConfig = { startHour: 23, startMinute: 58, endHour: 23, intervalHours: 24, intervalMinutes: 0 }

function DailySalesReport() {
  const [st, setSt] = useState<SalesDailyStatus | null>(null)
  const [cfg, setCfg] = useState<SalesDailyConfig>(SD_DEFAULT)
  const [recipients, setRecipients] = useState<Recipient[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const on = !!(st?.enabled && st.running)

  const apply = useCallback((d: SalesDailyStatus, syncForm: boolean) => {
    setSt(d)
    if (!syncForm) return
    if (d.recipients?.length) setRecipients(d.recipients)
    if (d.config) setCfg({ ...SD_DEFAULT, ...d.config })
  }, [])
  useEffect(() => { api.get<SalesDailyStatus>("/api/sales-daily").then((d) => apply(d, true)).catch(() => {}) }, [apply])
  usePolling(() => { api.get<SalesDailyStatus>("/api/sales-daily").then((d) => apply(d, false)).catch(() => {}) }, 30000)

  const normalized = (c: SalesDailyConfig): SalesDailyConfig => {
    const startHour = clamp(c.startHour, 0, 23)
    const endHour = Math.max(startHour, clamp(c.endHour, 0, 23))
    let intervalHours = clamp(c.intervalHours, 0, 23)
    const intervalMinutes = clamp(c.intervalMinutes, 0, 59)
    if (intervalHours === 0 && intervalMinutes === 0) intervalHours = 24
    return { startHour, startMinute: clamp(c.startMinute, 0, 59), endHour, intervalHours, intervalMinutes }
  }
  const start = async (next = cfg, okText?: string) => {
    if (!recipients.length) { toast.error("اختر مستلماً واحداً على الأقل"); return }
    setBusy("start")
    try {
      const d = await api.post<SalesDailyStatus>("/api/sales-daily/start", { recipients, config: normalized(next) })
      apply(d, true)
      toast.success(okText ?? `تم التفعيل — ${d.schedule || ""}`)
    } catch (e) { toast.error(errMsg(e)) } finally { setBusy(null) }
  }
  const setTiming = (patch: Partial<SalesDailyConfig>) => {
    const next = { ...cfg, ...patch }
    setCfg(next)
    if (on && recipients.length) void start(next, "تم تحديث التوقيت")
  }
  const stop = async () => {
    setBusy("stop")
    try { apply(await api.post<SalesDailyStatus>("/api/sales-daily/stop", {}), false); toast.success("تم الإيقاف") }
    catch (e) { toast.error(errMsg(e)) } finally { setBusy(null) }
  }
  const test = async () => {
    if (!recipients.length) { toast.error("اختر مستلماً واحداً على الأقل"); return }
    setBusy("test")
    try { await api.post("/api/sales-daily/test", { recipients }); toast.success("تم إرسال التقرير التجريبي") }
    catch (e) { toast.error(errMsg(e)) } finally { setBusy(null) }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><BarChart3Icon className="size-4 text-primary" aria-hidden /> تقرير المبيعات اليومي</CardTitle>
        <CardDescription>تقرير مبيعات شامل: نقدي/آجل، قنوات البيع (صالة، سفري، دلفري، تطبيقات)، مبيعات كل تطبيق توصيل، وأعلى الأصناف مبيعاً.</CardDescription>
        <CardAction>{on ? <StatusBadge tone="success" pulse>يعمل</StatusBadge> : <StatusBadge tone="neutral">متوقف</StatusBadge>}</CardAction>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <div>
            <p className="mb-2 text-sm font-medium">توقيت الإرسال (بتوقيت بغداد)</p>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <Field><FieldLabel htmlFor="sd-start">يبدأ الساعة</FieldLabel><NumberSelect id="sd-start" max={23} format={hourLabel} value={cfg.startHour} onChange={(v) => setTiming({ startHour: v })} /></Field>
              <Field><FieldLabel htmlFor="sd-min">دقيقة البدء</FieldLabel><NumberSelect id="sd-min" max={59} format={(i) => `${i} دقيقة`} value={cfg.startMinute} onChange={(v) => setTiming({ startMinute: v })} /></Field>
              <Field><FieldLabel htmlFor="sd-end">ينتهي الساعة</FieldLabel><NumberSelect id="sd-end" max={23} format={hourLabel} value={cfg.endHour} onChange={(v) => setTiming({ endHour: v })} /></Field>
              <Field><FieldLabel htmlFor="sd-ih">يتكرر كل (ساعة)</FieldLabel><NumberSelect id="sd-ih" max={23} format={(i) => `${i} ساعة`} value={cfg.intervalHours >= 24 ? 0 : cfg.intervalHours} onChange={(v) => setTiming({ intervalHours: v })} /></Field>
              <Field><FieldLabel htmlFor="sd-im">و (دقيقة)</FieldLabel><NumberSelect id="sd-im" max={59} format={(i) => `${i} دقيقة`} value={cfg.intervalMinutes} onChange={(v) => setTiming({ intervalMinutes: v })} /></Field>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">اجعل التكرار 0 ساعة و0 دقيقة ليُرسَل التقرير مرة واحدة يومياً عند وقت البدء.</p>
          </div>

          <Field>
            <FieldLabel htmlFor="sd-recipients">المستلمون (جهات و/أو كروبات)</FieldLabel>
            <RecipientField id="sd-recipients" value={recipients} onChange={setRecipients} />
          </Field>

          <MetaLine parts={[
            st?.schedule && `الجدولة: ${st.schedule}`,
            st?.lastRun && `آخر إرسال: ${fmtDateTime(st.lastRun)}`,
            !!st?.runCount && `عدد الإرسالات: ${st.runCount}`,
          ]} />
        </FieldGroup>
      </CardContent>
      <CardFooter>
        <ReportActions on={on} busy={busy} onStart={() => start()} onStop={stop} onPreview={() => setPreview(true)} onTest={test} />
      </CardFooter>
      <PreviewDialog url="/api/sales-daily/preview" title="معاينة تقرير المبيعات اليومي" open={preview} onOpenChange={setPreview} />
    </Card>
  )
}

export function ReportsPage() {
  return (
    <>
      <PageHeader title="التقارير" description="تقارير تُجلب من نظام المبيعات وتُرسل تلقائياً عبر واتساب. أخطاء الإرسال تظهر في صفحة «السجل»." />
      <Tabs defaultValue="inventory">
        <TabsList>
          <TabsTrigger value="inventory"><PackageIcon aria-hidden /> تقرير المخزن</TabsTrigger>
          <TabsTrigger value="daily"><BarChart3Icon aria-hidden /> المبيعات اليومي</TabsTrigger>
        </TabsList>
        <TabsContent value="inventory" className="mt-4"><InventoryReport /></TabsContent>
        <TabsContent value="daily" className="mt-4"><DailySalesReport /></TabsContent>
      </Tabs>
    </>
  )
}
