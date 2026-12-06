import { useEffect, useState } from "react"
import {
  BarChart3Icon, CloudRainIcon, FolderKanbanIcon, LayoutDashboardIcon, MessagesSquareIcon, SearchIcon, TriangleAlertIcon,
} from "lucide-react"

export const ROUTES = [
  { key: "overview", label: "نظرة عامة", icon: LayoutDashboardIcon, group: "main" },
  { key: "messages", label: "الرسائل", icon: MessagesSquareIcon, group: "main" },
  { key: "reports", label: "التقارير", icon: BarChart3Icon, group: "main" },
  { key: "weather", label: "تنبيه المطر", icon: CloudRainIcon, group: "main" },
  { key: "search", label: "البحث الإحصائي", icon: SearchIcon, group: "tools" },
  { key: "library", label: "الأقسام والقوالب", icon: FolderKanbanIcon, group: "tools" },
  { key: "logs", label: "سجلّ الأخطاء", icon: TriangleAlertIcon, group: "tools" },
] as const

export type RouteKey = (typeof ROUTES)[number]["key"]

const parse = (): RouteKey => {
  const k = window.location.hash.replace(/^#\/?/, "")
  return (ROUTES.some((r) => r.key === k) ? k : "overview") as RouteKey
}

/** تنقّل بسيط عبر الـhash — روابط قابلة للمشاركة وزر الرجوع يعمل */
export function useHashRoute(): [RouteKey, (r: RouteKey) => void] {
  const [route, setRoute] = useState<RouteKey>(parse)
  useEffect(() => {
    // التمرير لأعلى يتم في App بعد انتهاء حركة خروج الصفحة القديمة (لا قبلها، حتى لا تقفز وهي ظاهرة)
    const onHash = () => setRoute(parse())
    window.addEventListener("hashchange", onHash)
    return () => window.removeEventListener("hashchange", onHash)
  }, [])
  return [route, (r) => { window.location.hash = `/${r}` }]
}
