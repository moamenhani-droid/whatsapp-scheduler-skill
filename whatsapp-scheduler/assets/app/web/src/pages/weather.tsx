import { useCallback, useEffect, useState } from "react"
import { CloudDrizzleIcon, CloudLightningIcon, CloudRainIcon, CloudSunIcon, MapPinIcon, PauseIcon, PlayIcon, RefreshCwIcon, SendIcon, ThermometerIcon } from "lucide-react"
import { toast } from "sonner"
import { RecipientField } from "@/components/recipient-field"
import { PageHeader, StatusBadge } from "@/components/shared"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api, errMsg, type Recipient, type WeatherConfig, type WeatherReading, type WeatherStatus } from "@/lib/api"
import { usePolling } from "@/lib/app-data"
import { RAIN_LEVELS, fmtDateTime, fmtTime } from "@/lib/format"
import { cn } from "@/lib/utils"

const DEFAULT_CFG: WeatherConfig = { levels: { light: true, moderate: true, heavy: true }, intervalMin: 10, repeatMin: 120, notifyStop: false }
const LEVEL_KEYS = ["light", "moderate", "heavy"] as const
const LEVEL_ICON = [CloudSunIcon, CloudDrizzleIcon, CloudRainIcon, CloudLightningIcon]
const LEVEL_STYLE = [
  "bg-muted text-muted-foreground",
  "bg-info/10 text-info",
  "bg-warning/12 text-warning",
  "bg-destructive/10 text-destructive",
]

/** بطاقة «الطقس الآن» — تُستخدم هنا وفي نظرة عامة */
export function WeatherNow({ reading, className }: { reading?: WeatherReading | null; className?: string }) {
  if (!reading) {
    return <div className={cn("flex items-center gap-3", className)}><Skeleton className="size-12 rounded-xl" /><div className="space-y-2"><Skeleton className="h-4 w-28" /><Skeleton className="h-3 w-44" /></div></div>
  }
  const Icon = LEVEL_ICON[reading.level] ?? CloudSunIcon
  const next = (reading.forecast || []).find((f) => f.level > 0)
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-3", className)}>
      <div className={cn("grid size-12 shrink-0 place-items-center rounded-xl", LEVEL_STYLE[reading.level])}><Icon className="size-6" aria-hidden /></div>
      <div className="min-w-0 flex-1">
        <p className="text-lg leading-tight font-bold">{RAIN_LEVELS[reading.level] ?? "—"}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {[
            reading.rate > 0 && `≈ ${reading.rate} ملم/ساعة`,
            reading.level > 0 && reading.area && `الأشدّ عند ${reading.area}`,
            next ? `متوقّع ${RAIN_LEVELS[next.level]} الساعة ${next.time}` : "لا مطر متوقّع خلال 3 ساعات",
          ].filter(Boolean).join(" · ")}
        </p>
      </div>
      {reading.temp != null && (
        <div className="flex items-center gap-1 text-2xl font-bold tabular-nums">
          <ThermometerIcon className="size-5 text-muted-foreground" aria-hidden />{Math.round(reading.temp)}°
        </div>
      )}
    </div>
  )
}

export function WeatherPage() {
  const [st, setSt] = useState<WeatherStatus | null>(null)
  const [cfg, setCfg] = useState<WeatherConfig>(DEFAULT_CFG)
  const [recipients, setRecipients] = useState<Recipient[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const on = !!(st?.enabled && st.running)

  const apply = useCallback((d: WeatherStatus, syncForm: boolean) => {
    setSt(d)
    if (!syncForm) return
    if (d.recipients?.length) setRecipients(d.recipients)
    if (d.config) setCfg({ ...DEFAULT_CFG, ...d.config })
  }, [])
  useEffect(() => { api.get<WeatherStatus>("/api/weather-alert").then((d) => apply(d, true)).catch(() => {}) }, [apply])
  usePolling(() => { api.get<WeatherStatus>("/api/weather-alert").then((d) => apply(d, false)).catch(() => {}) }, 60000)

  const start = async (nextCfg = cfg, nextRecipients = recipients, okText = "تم تفعيل تنبيه المطر") => {
    if (!nextRecipients.length) { toast.error("اختر مستلماً واحداً على الأقل"); return }
    if (!nextCfg.levels.light && !nextCfg.levels.moderate && !nextCfg.levels.heavy) { toast.error("فعّل شدّة مطر واحدة على الأقل"); return }
    setBusy("start")
    try {
      apply(await api.post<WeatherStatus>("/api/weather-alert/start", { recipients: nextRecipients, config: nextCfg }), true)
      toast.success(okText)
    } catch (e) { toast.error(errMsg(e)) } finally { setBusy(null) }
  }
  // أي تغيير في الإعدادات أثناء التشغيل يُحفظ فوراً
  const patchCfg = (patch: Partial<WeatherConfig>) => {
    const next = { ...cfg, ...patch }
    setCfg(next)
    if (on && recipients.length) void start(next, recipients, "تم تحديث الإعدادات")
  }
  const changeRecipients = (next: Recipient[]) => {
    setRecipients(next)
    if (on && next.length) void start(cfg, next, "تم تحديث المستلمين")
  }
  const stop = async () => {
    setBusy("stop")
    try { apply(await api.post<WeatherStatus>("/api/weather-alert/stop", {}), false); toast.success("تم إيقاف التنبيه") }
    catch (e) { toast.error(errMsg(e)) } finally { setBusy(null) }
  }
  const check = async () => {
    setBusy("check")
    try {
      const d = await api.post<WeatherStatus>("/api/weather-alert/check", {})
      apply(d, false)
      toast.success(`الطقس الآن: ${RAIN_LEVELS[d.lastReading?.level ?? 0]}`)
    } catch (e) { toast.error(errMsg(e)) } finally { setBusy(null) }
  }
  const test = async () => {
    if (!recipients.length) { toast.error("اختر مستلماً واحداً على الأقل"); return }
    setBusy("test")
    try { apply(await api.post<WeatherStatus>("/api/weather-alert/test", { recipients }), false); toast.success("تم إرسال الرسالة التجريبية") }
    catch (e) { toast.error(errMsg(e)) } finally { setBusy(null) }
  }

  const activeLevels = LEVEL_KEYS.filter((k) => cfg.levels[k])

  return (
    <>
      <PageHeader title="تنبيه المطر" description="يراقب طقس أربيل ويرسل إشعار واتساب للمستلمين المحدّدين عند هطول المطر بحسب شدّته." />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card>
          <CardHeader>
            <CardTitle>الطقس الآن</CardTitle>
            <CardDescription className="flex items-center gap-1"><MapPinIcon className="size-3.5" aria-hidden /> أربيل — شارع شورش والمناطق القريبة منه</CardDescription>
            <CardAction>
              <Button variant="outline" size="sm" onClick={check} disabled={!!busy}>
                {busy === "check" ? <Spinner /> : <RefreshCwIcon aria-hidden />} فحص الآن
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-4">
            {st && !st.lastReading ? (
              <p className="text-sm text-muted-foreground">لم يُفحص الطقس بعد — اضغط «فحص الآن».</p>
            ) : (
              <WeatherNow reading={st?.lastReading} />
            )}
            {!!st?.lastReading?.forecast?.length && (
              <ul className="grid grid-cols-3 gap-2" aria-label="توقّع الساعات القادمة">
                {st.lastReading.forecast.map((f) => (
                  <li key={f.time} className="rounded-lg border bg-muted/30 px-2 py-2 text-center">
                    <p className="text-xs text-muted-foreground tabular-nums">{f.time}</p>
                    <p className="mt-0.5 text-sm font-semibold">{RAIN_LEVELS[f.level]}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">{f.prob ?? 0}%</p>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">
              {[
                st?.lastReading?.checkedAt && `آخر فحص ${fmtTime(st.lastReading.checkedAt)}`,
                st?.lastAlert?.at && `آخر تنبيه: ${st.lastAlert.label ?? ""} — ${fmtDateTime(st.lastAlert.at)}`,
                !!st?.alertCount && `عدد التنبيهات: ${st.alertCount}`,
              ].filter(Boolean).join(" · ") || "المصدر: Open‑Meteo"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>إعدادات التنبيه</CardTitle>
            <CardDescription>التغييرات تُحفظ فوراً أثناء التشغيل.</CardDescription>
            <CardAction>{on ? <StatusBadge tone="success" pulse>يعمل — كل {st?.config.intervalMin} دقيقة</StatusBadge> : <StatusBadge tone="neutral">متوقف</StatusBadge>}</CardAction>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel>أرسل إشعاراً عند</FieldLabel>
                <ToggleGroup type="multiple" variant="outline" className="flex-wrap" value={activeLevels as unknown as string[]}
                  onValueChange={(v) => patchCfg({ levels: { light: v.includes("light"), moderate: v.includes("moderate"), heavy: v.includes("heavy") } })}>
                  <ToggleGroupItem value="light" className="h-10 flex-1"><CloudDrizzleIcon aria-hidden /> مطر خفيف</ToggleGroupItem>
                  <ToggleGroupItem value="moderate" className="h-10 flex-1"><CloudRainIcon aria-hidden /> مطر متوسط</ToggleGroupItem>
                  <ToggleGroupItem value="heavy" className="h-10 flex-1"><CloudLightningIcon aria-hidden /> مطر قوي</ToggleGroupItem>
                </ToggleGroup>
                <FieldDescription>خفيف: أقل من 2.5 ملم/ساعة · متوسط: 2.5–7.6 · قوي: أكثر من 7.6.</FieldDescription>
              </Field>

              <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
                <div>
                  <Label htmlFor="wx-stop" className="text-sm">إشعار عند توقّف المطر</Label>
                  <p className="text-xs text-muted-foreground">رسالة إضافية حين يتوقف الهطول.</p>
                </div>
                <Switch id="wx-stop" checked={cfg.notifyStop} onCheckedChange={(v) => patchCfg({ notifyStop: v })} />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="wx-interval">فحص الطقس كل</FieldLabel>
                  <Select value={String(cfg.intervalMin)} onValueChange={(v) => patchCfg({ intervalMin: Number(v) })}>
                    <SelectTrigger id="wx-interval" className="h-10 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="5">5 دقائق</SelectItem><SelectItem value="10">10 دقائق</SelectItem>
                      <SelectItem value="15">15 دقيقة</SelectItem><SelectItem value="30">30 دقيقة</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="wx-repeat">تذكير إن استمرّ المطر</FieldLabel>
                  <Select value={String(cfg.repeatMin)} onValueChange={(v) => patchCfg({ repeatMin: Number(v) })}>
                    <SelectTrigger id="wx-repeat" className="h-10 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">بلا تكرار</SelectItem><SelectItem value="30">كل 30 دقيقة</SelectItem>
                      <SelectItem value="60">كل ساعة</SelectItem><SelectItem value="120">كل ساعتين</SelectItem>
                      <SelectItem value="180">كل 3 ساعات</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="wx-recipients">المستلمون (جهات و/أو كروبات)</FieldLabel>
                <RecipientField id="wx-recipients" value={recipients} onChange={changeRecipients} />
              </Field>
            </FieldGroup>
          </CardContent>
          <CardFooter>
            <div className="flex w-full flex-wrap gap-2">
              {on ? (
                <Button variant="outline" size="lg" onClick={stop} disabled={!!busy}>{busy === "stop" ? <Spinner /> : <PauseIcon aria-hidden />} إيقاف التنبيه</Button>
              ) : (
                <Button size="lg" onClick={() => start()} disabled={!!busy}>{busy === "start" ? <Spinner /> : <PlayIcon className="rtl:-scale-x-100" aria-hidden />} تفعيل التنبيه</Button>
              )}
              <Button variant="outline" size="lg" onClick={test} disabled={!!busy}>{busy === "test" ? <Spinner /> : <SendIcon className="rtl:-scale-x-100" aria-hidden />} إرسال تجريبي</Button>
            </div>
          </CardFooter>
        </Card>
      </div>
    </>
  )
}
