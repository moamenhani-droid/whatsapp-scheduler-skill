import { useState } from "react"
import {
  AlertTriangleIcon, ArrowLeftIcon, BarChart3Icon, CalendarClockIcon, CheckCheckIcon, ClockIcon, CloudRainIcon,
  MessageCircleIcon, PackageIcon, PencilIcon, PlusIcon, SendIcon, Trash2Icon, UserIcon, XCircleIcon,
} from "lucide-react"
import { GlideGroup } from "@/components/glide"
import { ConnectionBadge, PageHeader, StatusBadge, WA_STATE } from "@/components/shared"
import { BlurFade } from "@/components/ui/blur-fade"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { NumberTicker } from "@/components/ui/number-ticker"
import { Skeleton } from "@/components/ui/skeleton"
import { api, type SalesDailyStatus, type SalesReportStatus, type SendStats, type WeatherStatus } from "@/lib/api"
import { useAppData, usePolling } from "@/lib/app-data"
import { STATUS_AR, fmtDateTime, fmtNum, ymdLabel } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { RouteKey } from "@/routes"
import { requestEdit, useMessageActions } from "./messages"
import { WeatherNow } from "./weather"

function StatCard({ label, value, icon: Icon, tone, delay }: {
  label: string; value: number; icon: React.ComponentType<{ className?: string }>; tone: string; delay: number
}) {
  return (
    <BlurFade delay={delay} inView>
      <Card className="h-full">
        <CardContent className="flex items-center gap-3 sm:gap-4">
          <div className={cn("grid size-9 shrink-0 place-items-center rounded-xl sm:size-11", tone)}><Icon className="size-4 sm:size-5" aria-hidden /></div>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground sm:text-sm">{label}</p>
            <p className="text-2xl leading-tight sm:text-3xl font-bold tabular-nums" dir="ltr">
              {value > 0 ? <NumberTicker value={value} /> : 0}
            </p>
          </div>
        </CardContent>
      </Card>
    </BlurFade>
  )
}

function ServiceRow({ icon: Icon, title, detail, on, go }: {
  icon: React.ComponentType<{ className?: string }>; title: string; detail: string; on: boolean | null; go: () => void
}) {
  return (
    <li>
      <button type="button" onClick={go}
        className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-start transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground"><Icon className="size-4" aria-hidden /></div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{title}</p>
          <p className="truncate text-xs text-muted-foreground">{detail}</p>
        </div>
        {on === null ? <Skeleton className="h-6 w-14 rounded-full" /> : on ? <StatusBadge tone="success" pulse>يعمل</StatusBadge> : <StatusBadge tone="neutral">متوقف</StatusBadge>}
        <ArrowLeftIcon className="size-4 text-muted-foreground" aria-hidden />
      </button>
    </li>
  )
}

export function OverviewPage({ navigate }: { navigate: (r: RouteKey) => void }) {
  const { status, messages, messagesLoaded, logCount } = useAppData()
  const [inv, setInv] = useState<SalesReportStatus | null>(null)
  const [daily, setDaily] = useState<SalesDailyStatus | null>(null)
  const [wx, setWx] = useState<WeatherStatus | null>(null)
  const [stats, setStats] = useState<SendStats | null>(null)
  const { deleteMessage } = useMessageActions()

  usePolling(() => {
    api.get<SalesReportStatus>("/api/sales-report").then(setInv).catch(() => {})
    api.get<SalesDailyStatus>("/api/sales-daily").then(setDaily).catch(() => {})
    api.get<WeatherStatus>("/api/weather-alert").then(setWx).catch(() => {})
    api.get<SendStats>("/api/stats").then(setStats).catch(() => {})
  }, 30000)

  const live = messages.filter((m) => m.status === "pending" || m.status === "active")
  const sent = messages.filter((m) => m.status === "sent").length
  const failed = messages.filter((m) => m.status === "failed").length
  const wa = WA_STATE[status.state] ?? WA_STATE.starting

  return (
    <>
      <PageHeader title="نظرة عامة" description="حالة واتساب والجدولة والتقارير في مكان واحد."
        actions={<Button size="lg" onClick={() => navigate("messages")}><PlusIcon aria-hidden /> رسالة جديدة</Button>} />

      {/* العدّاد الدائم: كل رسالة وصلت فعلاً لمستلم عبر النظام (مجدولة، تقارير، تجريبية) */}
      <BlurFade inView>
        <Card className="relative mb-4 overflow-hidden border-primary/25 bg-accent/60">
          <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm shadow-primary/30"><SendIcon className="size-5 rtl:-scale-x-100" aria-hidden /></div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-accent-foreground">إجمالي الرسائل المُرسلة من النظام</p>
              <div className="text-4xl leading-tight font-bold tracking-tight tabular-nums" dir="ltr">
                {stats === null ? <Skeleton className="my-1.5 h-9 w-32" /> : stats.total > 0 ? <NumberTicker value={stats.total} /> : 0}
              </div>
              <p className="text-xs text-muted-foreground">
                {stats?.since ? `منذ ${ymdLabel(stats.since)} · ` : ""}عدّاد دائم لا يُصفَّر ولا يتأثر بحذف الرسائل أو مسح السجل
              </p>
            </div>
            <div className="rounded-xl border border-primary/20 bg-background px-4 py-2 text-center">
              <p className="text-xs text-muted-foreground">اليوم</p>
              <p className="text-xl font-bold tabular-nums" dir="ltr">{stats ? fmtNum(stats.today) : "—"}</p>
            </div>
          </CardContent>
        </Card>
      </BlurFade>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard delay={0} label="رسائل نشطة" value={live.length} icon={CalendarClockIcon} tone="bg-info/10 text-info" />
        <StatCard delay={0.05} label="رسائل مكتملة" value={sent} icon={CheckCheckIcon} tone="bg-success/10 text-success" />
        <StatCard delay={0.1} label="رسائل فشلت" value={failed} icon={XCircleIcon} tone="bg-destructive/10 text-destructive" />
        <StatCard delay={0.15} label="أخطاء في السجل" value={logCount} icon={AlertTriangleIcon} tone="bg-warning/12 text-warning" />
      </div>

      <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>الخدمات</CardTitle>
            <CardDescription>اضغط على أي خدمة لفتح إعداداتها.</CardDescription>
          </CardHeader>
          <CardContent>
            <GlideGroup className="-mx-2"><ul className="space-y-0.5">
              <li className="flex items-center gap-3 px-2 py-2.5">
                <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground"><MessageCircleIcon className="size-4" aria-hidden /></div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">اتصال واتساب</p>
                  <p className="truncate text-xs text-muted-foreground">{status.state === "ready" ? "الجهاز مرتبط وجاهز للإرسال" : wa.label}</p>
                </div>
                <ConnectionBadge state={status.state} />
              </li>
              <ServiceRow icon={PackageIcon} title="تقرير المخزن" on={inv ? !!(inv.enabled && inv.running) : null} go={() => navigate("reports")}
                detail={inv?.schedule || (inv?.lastRun ? `آخر إرسال ${fmtDateTime(inv.lastRun)}` : "غير مفعّل")} />
              <ServiceRow icon={BarChart3Icon} title="تقرير المبيعات اليومي" on={daily ? !!(daily.enabled && daily.running) : null} go={() => navigate("reports")}
                detail={daily?.schedule || "غير مفعّل"} />
              <ServiceRow icon={CloudRainIcon} title="تنبيه المطر" on={wx ? !!(wx.enabled && wx.running) : null} go={() => navigate("weather")}
                detail={wx?.enabled ? `${wx.recipients.length} مستلم · فحص كل ${wx.config.intervalMin} دقيقة` : "غير مفعّل"} />
            </ul></GlideGroup>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>الطقس الآن</CardTitle>
              <CardDescription>أربيل — شارع شورش والمناطق القريبة</CardDescription>
              <CardAction><Button variant="ghost" size="sm" onClick={() => navigate("weather")}>الإعدادات <ArrowLeftIcon aria-hidden /></Button></CardAction>
            </CardHeader>
            <CardContent>
              {wx && !wx.lastReading
                ? <p className="text-sm text-muted-foreground">لم يُفحص الطقس بعد — افتح «تنبيه المطر» واضغط «فحص الآن».</p>
                : <WeatherNow reading={wx?.lastReading} />}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>الرسائل النشطة</CardTitle>
              <CardDescription>المعلّقة والمتكررة القادمة.</CardDescription>
              <CardAction><Button variant="ghost" size="sm" onClick={() => navigate("messages")}>كل الرسائل <ArrowLeftIcon aria-hidden /></Button></CardAction>
            </CardHeader>
            <CardContent>
              {!messagesLoaded ? (
                <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 rounded-lg" />)}</div>
              ) : !live.length ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon"><CalendarClockIcon /></EmptyMedia>
                    <EmptyTitle>لا رسائل نشطة</EmptyTitle>
                    <EmptyDescription>جدوِل رسالة جديدة لتظهر هنا.</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <ul className="divide-y">
                  {live.slice(0, 5).map((m) => (
                    <li key={m.id} className="flex items-center gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium" dir="auto">{m.text || m.file_name}</p>
                        <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                          <span className="inline-flex min-w-0 items-center gap-1"><UserIcon className="size-3 shrink-0" aria-hidden /><span className="max-w-40 truncate">{(m.recipients || []).map((r) => r.label).join("، ")}</span></span>
                          <span className="inline-flex items-center gap-1"><ClockIcon className="size-3 shrink-0" aria-hidden />{m.scheduled_display}</span>
                        </p>
                      </div>
                      <StatusBadge tone={m.status === "active" ? "info" : "warning"}>{STATUS_AR[m.status]}</StatusBadge>
                      <div className="flex shrink-0 items-center">
                        <Button variant="ghost" size="icon" aria-label="تعديل الرسالة" title="تعديل"
                          className="text-muted-foreground" onClick={() => { requestEdit(m); navigate("messages") }}><PencilIcon aria-hidden /></Button>
                        <Button variant="ghost" size="icon" aria-label="حذف الرسالة" title="حذف"
                          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={() => void deleteMessage(m)}><Trash2Icon aria-hidden /></Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  )
}
