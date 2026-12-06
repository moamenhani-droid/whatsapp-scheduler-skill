// طبقة الاتصال بالخادم — نفس مسارات Express الحالية دون أي تغيير عليها.

export type Recipient = { type: "contact" | "group" | "number"; id: string; label: string }
export type Chat = { id: string; name?: string }
export type ChatsData = { contacts: Chat[]; groups: Chat[] }

export type WaState = "starting" | "loading" | "qr" | "authenticated" | "ready" | "disconnected" | "error"
export type WaStatus = { state: WaState; qr?: string | null }

export type MsgType = "text" | "image" | "file"
export type MsgStatus = "pending" | "active" | "sent" | "failed" | "cancelled"
export type ScheduleType =
  | "now" | "once" | "daily" | "every_n_days" | "weekly" | "monthly" | "quarterly" | "semiannual" | "yearly"

export type Message = {
  id: number
  recipients?: Recipient[]
  recipient_label?: string
  msg_type: MsgType
  text?: string
  file_name?: string
  section?: string
  schedule_type: ScheduleType
  scheduled_utc?: string | null
  scheduled_display: string
  status: MsgStatus
  error?: string | null
  run_count: number
  times?: string[]
  rule_dow?: number | null
  rule_dom?: number | null
  rule_interval_days?: number | null
  exclude_dows?: number[]
}

export type Section = { id: number; name: string; members: Recipient[] }
export type Template = { id: number; name: string; content: string }

export type SalesReportConfig = {
  mainAccountId: string; branch: string; limit: number; page: number
  startHour: number; endHour: number; intervalHours: number; intervalMinutes: number
}
export type SalesReportStatus = {
  enabled: boolean; running: boolean; recipients?: Recipient[]; recipient?: Recipient | null
  config?: SalesReportConfig; schedule?: string; apiConfigured?: boolean; inWindow?: boolean
  lastRun?: string | null; runCount?: number
}

export type SalesDailyConfig = {
  startHour: number; startMinute: number; endHour: number; intervalHours: number; intervalMinutes: number
}
export type SalesDailyStatus = {
  enabled: boolean; running: boolean; recipients?: Recipient[]; config?: SalesDailyConfig
  schedule?: string; inWindow?: boolean; lastRun?: string | null; runCount?: number
}

export type WeatherForecast = { time: string; level: number; mm?: number; prob?: number }
export type WeatherReading = {
  level: number; rate: number; temp?: number | null; area?: string; label?: string
  forecast?: WeatherForecast[]; checkedAt?: string
}
export type WeatherConfig = {
  levels: { light: boolean; moderate: boolean; heavy: boolean }
  intervalMin: number; repeatMin: number; notifyStop: boolean
}
export type WeatherStatus = {
  enabled: boolean; running: boolean; recipients: Recipient[]; config: WeatherConfig
  location?: string; lastReading?: WeatherReading | null
  lastAlert?: { at: string; level: number; label?: string } | null
  alertCount?: number; lastError?: string | null
}

export type SearchItem = { name: string; qty: number; value: number }
export type SearchResult = {
  items: SearchItem[]; fromDate: string; toDate: string
  itemCount: number; totalQty: number; totalValue: number; orders: number
}

/** عدّاد الرسائل المُرسلة الدائم: الإجمالي، اليوم (بغداد)، وأول يوم مسجَّل YYYY-MM-DD */
export type SendStats = { total: number; today: number; since: string | null }
export type LogEntry = { id: number; ts: string; source?: string; message: string }

export class ApiError extends Error {}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, { ...init, headers: { "X-Requested-With": "fetch", ...(init.headers || {}) } })
  } catch {
    throw new ApiError("تعذّر الاتصال بالخادم")
  }
  if (res.status === 401) {
    window.location.href = "/login"
    throw new ApiError("انتهت الجلسة — يجب تسجيل الدخول")
  }
  let data: unknown = null
  try { data = await res.json() } catch { /* ردّ بلا JSON */ }
  if (!res.ok) throw new ApiError((data as { error?: string } | null)?.error || "تعذّرت العملية")
  return data as T
}

export const api = {
  get: <T>(url: string) => request<T>(url),
  post: <T>(url: string, body?: unknown) =>
    request<T>(url, {
      method: "POST",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  form: <T>(url: string, method: "POST" | "PUT", body: FormData) => request<T>(url, { method, body }),
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : "تعذّرت العملية")
