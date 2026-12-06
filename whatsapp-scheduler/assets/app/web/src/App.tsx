import { useEffect, useState } from "react"
import { LogOutIcon, PowerIcon, XIcon } from "lucide-react"
import { MotionConfig } from "motion/react"
import { Direction } from "radix-ui"
import { toast } from "sonner"
import { ConfirmProvider, useConfirm } from "@/components/confirm"
import { ConnectionBadge } from "@/components/shared"
import { BorderBeam } from "@/components/ui/border-beam"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarInset, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { api, errMsg } from "@/lib/api"
import { AppDataProvider, useAppData } from "@/lib/app-data"
import { LibraryPage } from "@/pages/library"
import { LogsPage } from "@/pages/logs"
import { MessagesPage } from "@/pages/messages"
import { OverviewPage } from "@/pages/overview"
import { ReportsPage } from "@/pages/reports"
import { SearchPage } from "@/pages/search"
import { WeatherPage } from "@/pages/weather"
import { ROUTES, useHashRoute, type RouteKey } from "@/routes"

function WhatsAppMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  )
}

function AppSidebar({ route, navigate }: { route: RouteKey; navigate: (r: RouteKey) => void }) {
  const { status, logCount } = useAppData()
  const { setOpenMobile, isMobile } = useSidebar()
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const go = (r: RouteKey) => { navigate(r); setOpenMobile(false) }

  const waLogout = async () => {
    const ok = await confirm({
      title: "تسجيل الخروج من واتساب؟",
      description: "سيُلغى ربط هذا الجهاز وتتوقف كل الرسائل والتقارير حتى تمسح رمز QR من جديد.",
      confirmText: "خروج واتساب", destructive: true,
    })
    if (!ok) return
    setBusy(true)
    try { await api.post("/api/wa/logout"); toast.success("جارٍ إعادة ضبط اتصال واتساب…") }
    catch (e) { toast.error(errMsg(e)) }
    finally { setTimeout(() => setBusy(false), 4000) }
  }
  const logout = async () => {
    try { await api.post("/api/logout") } catch { /* نخرج على أي حال */ }
    window.location.href = "/login"
  }

  const renderGroup = (group: "main" | "tools", label: string) => (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {ROUTES.filter((r) => r.group === group).map((r) => (
            <SidebarMenuItem key={r.key}>
              <SidebarMenuButton isActive={route === r.key} onClick={() => go(r.key)} tooltip={r.label} className="h-9"
                aria-current={route === r.key ? "page" : undefined}>
                <r.icon aria-hidden /><span>{r.label}</span>
              </SidebarMenuButton>
              {r.key === "logs" && logCount > 0 && (
                <SidebarMenuBadge className="bg-destructive/10 text-destructive">{logCount > 999 ? "999+" : logCount}</SidebarMenuBadge>
              )}
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )

  return (
    <Sidebar side="right" dir="rtl" collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center gap-2.5 px-1.5 py-1.5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm transition-[width,height] duration-200 group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:rounded-lg"><WhatsAppMark className="size-5 group-data-[collapsible=icon]:size-[1.125rem]" /></div>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <p className="truncate text-sm leading-tight font-bold">جدولة واتساب</p>
            <p className="truncate text-xs text-muted-foreground">مندي اليمن — أربيل</p>
          </div>
          {isMobile && (
            <Button variant="ghost" size="icon" onClick={() => setOpenMobile(false)} aria-label="إغلاق القائمة"
              className="ms-auto size-10 shrink-0 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
              <XIcon className="size-5" aria-hidden />
            </Button>
          )}
        </div>
      </SidebarHeader>
      <SidebarContent>
        {renderGroup("main", "التشغيل")}
        {renderGroup("tools", "الأدوات")}
      </SidebarContent>
      <SidebarFooter>
        <div className="px-1.5 group-data-[collapsible=icon]:hidden"><ConnectionBadge state={status.state} /></div>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={waLogout} disabled={busy} tooltip="خروج واتساب"><PowerIcon aria-hidden /><span>خروج واتساب</span></SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={logout} tooltip="خروج من اللوحة"><LogOutIcon className="rtl:-scale-x-100" aria-hidden /><span>خروج من اللوحة</span></SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

// لوحة ربط واتساب — تظهر أعلى كل الصفحات حين يطلب واتساب مسح الرمز
function QrPanel() {
  const { status } = useAppData()
  if (status.state !== "qr" || !status.qr) return null
  return (
    <Card className="relative mb-6 overflow-hidden border-primary/30">
      <CardHeader>
        <CardTitle>اربط حسابك على واتساب</CardTitle>
        <CardDescription>الرسائل والتقارير متوقفة حتى تمسح الرمز من هاتف المطعم.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
        <div className="shrink-0 rounded-2xl border bg-white p-3 shadow-sm">
          <img src={status.qr} alt="رمز QR لربط واتساب" width={224} height={224} className="size-56" />
        </div>
        <ol className="space-y-3 text-sm">
          {["افتح واتساب على هاتفك", "الإعدادات ← الأجهزة المرتبطة ← ربط جهاز", "وجّه الكاميرا نحو الرمز"].map((s, i) => (
            <li key={s} className="flex items-center gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-accent-foreground">{i + 1}</span>{s}
            </li>
          ))}
        </ol>
      </CardContent>
      <BorderBeam size={120} duration={8} colorFrom="var(--primary)" colorTo="var(--ring)" />
    </Card>
  )
}

const PAGE_EXIT_MS = 150
const routeIndex = (r: RouteKey) => ROUTES.findIndex((x) => x.key === r)

// حركة الانتقال بين الصفحات (CSS ‎[data-page]‎ في index.css): الصفحة القديمة تبهت وتنسحب باتجاه التنقّل،
// ثم تُستبدل وتدخل الجديدة وعناصرها تصعد متتابعة. الاتجاه حسب ترتيب الصفحات في القائمة.
// مؤقّت عادي لا requestAnimationFrame — حتى لا تعلق الصفحة فارغة إن تغيّر المسار والتبويب مخفي.
function usePageTransition(route: RouteKey) {
  const [shown, setShown] = useState(route)
  const [leaving, setLeaving] = useState(false)
  const [dir, setDir] = useState(1)
  useEffect(() => {
    if (route === shown) { setLeaving(false); return }
    setDir(routeIndex(route) >= routeIndex(shown) ? 1 : -1)
    setLeaving(true)
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const t = setTimeout(() => { setShown(route); setLeaving(false); window.scrollTo({ top: 0 }) }, reduce ? 0 : PAGE_EXIT_MS)
    return () => clearTimeout(t)
  }, [route, shown])
  return { shown, leaving, dir }
}

function Shell() {
  const [route, navigate] = useHashRoute()
  const { status } = useAppData()
  const current = ROUTES.find((r) => r.key === route)!
  const { shown, leaving, dir } = usePageTransition(route)
  return (
    <SidebarProvider>
      {/* في RTL أول عنصر في الصف يقع يميناً — الشريط الجانبي أولاً حتى يحجز مكانه */}
      <AppSidebar route={route} navigate={navigate} />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/70">
          <SidebarTrigger aria-label="إظهار/إخفاء القائمة" />
          <Separator orientation="vertical" className="mx-1 h-5!" />
          <p key={route} data-page-title style={{ "--page-dir": dir } as React.CSSProperties} className="flex min-w-0 items-center gap-2 text-sm font-semibold">
            <current.icon className="size-4 text-muted-foreground" aria-hidden /><span className="truncate">{current.label}</span>
          </p>
          <ConnectionBadge state={status.state} className="ms-auto" />
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 outline-none md:px-8">
          <QrPanel />
          <div key={shown} data-page data-leaving={leaving || undefined} aria-busy={leaving || undefined} style={{ "--page-dir": dir } as React.CSSProperties}>
            {shown === "overview" && <OverviewPage navigate={navigate} />}
            {shown === "messages" && <MessagesPage />}
            {shown === "reports" && <ReportsPage />}
            {shown === "weather" && <WeatherPage />}
            {shown === "search" && <SearchPage />}
            {shown === "library" && <LibraryPage />}
            {shown === "logs" && <LogsPage />}
          </div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}

export default function App() {
  return (
    <Direction.Provider dir="rtl">
      <MotionConfig reducedMotion="user">
      <TooltipProvider delayDuration={300}>
        <ConfirmProvider>
          <AppDataProvider>
            <button type="button" onClick={() => document.getElementById("main")?.focus()}
              className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">
              تخطَّ إلى المحتوى
            </button>
            <Shell />
          </AppDataProvider>
        </ConfirmProvider>
      </TooltipProvider>
      </MotionConfig>
      <Toaster position="top-center" dir="rtl" richColors closeButton />
    </Direction.Provider>
  )
}
