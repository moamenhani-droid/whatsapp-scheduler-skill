import type { MsgStatus, ScheduleType } from "./api"

export const TZ = "Asia/Baghdad"

export const MONTHS_AR = [
  "كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران",
  "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول",
]

// ترتيب أيام الأسبوع كما في العراق (يبدأ بالسبت) — القيمة رقم اليوم في JavaScript
export const WEEKDAYS: { value: number; label: string }[] = [
  { value: 6, label: "السبت" }, { value: 0, label: "الأحد" }, { value: 1, label: "الإثنين" },
  { value: 2, label: "الثلاثاء" }, { value: 3, label: "الأربعاء" }, { value: 4, label: "الخميس" },
  { value: 5, label: "الجمعة" },
]

export const SCHEDULE_TYPES: { value: ScheduleType; label: string; submit: string }[] = [
  { value: "now", label: "إرسال الآن مباشرة", submit: "إرسال الآن" },
  { value: "once", label: "مرة واحدة (تاريخ ووقت)", submit: "جدولة الإرسال" },
  { value: "daily", label: "تكرار يومي", submit: "تفعيل التكرار اليومي" },
  { value: "every_n_days", label: "تكرار كل عدد أيام", submit: "تفعيل التكرار بعدد الأيام" },
  { value: "weekly", label: "تكرار أسبوعي (يوم محدد)", submit: "تفعيل التكرار الأسبوعي" },
  { value: "monthly", label: "تكرار شهري", submit: "تفعيل التكرار الشهري" },
  { value: "quarterly", label: "تكرار كل ٣ أشهر", submit: "تفعيل التكرار كل ٣ أشهر" },
  { value: "semiannual", label: "تكرار كل ٦ أشهر", submit: "تفعيل التكرار كل ٦ أشهر" },
  { value: "yearly", label: "تكرار سنوي", submit: "تفعيل التكرار السنوي" },
]
export const RECURRING: ScheduleType[] = ["daily", "every_n_days", "weekly", "monthly", "quarterly", "semiannual", "yearly"]
// الأنواع التي تحتاج تاريخ أول إرسال
export const DATE_ANCHORED: ScheduleType[] = ["every_n_days", "quarterly", "semiannual", "yearly"]
export const MONTH_STEP: Partial<Record<ScheduleType, number>> = { quarterly: 3, semiannual: 6, yearly: 12 }

export const STATUS_AR: Record<MsgStatus, string> = {
  pending: "معلّقة", active: "متكررة", sent: "مُرسلة", failed: "فشلت", cancelled: "ملغاة",
}

export const RAIN_LEVELS = ["لا مطر", "مطر خفيف", "مطر متوسط", "مطر قوي"]

const pad = (n: number) => String(n).padStart(2, "0")

/** تاريخ اليوم بتوقيت بغداد بصيغة YYYY-MM-DD */
export function todayBaghdad() {
  return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10)
}

/** يحوّل وقتاً بصيغة UTC إلى { date: YYYY-MM-DD, time: HH:mm } بتوقيت بغداد */
export function utcToBaghdad(iso: string) {
  const d = new Date(new Date(iso).getTime() + 3 * 3600 * 1000)
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
  }
}

/** تاريخ التقويم (كما اختاره المستخدم) ↔ نص YYYY-MM-DD دون أي تحويل منطقة زمنية */
export const dateToYmd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export function ymdToDate(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number)
  return new Date(y, m - 1, d)
}

/** 14:05 → 2:05 م */
export function time12(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number)
  if (!Number.isFinite(h)) return hhmm
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m || 0)} ${h < 12 ? "ص" : "م"}`
}

/** 2026-11-13 → 13 تشرين الثاني 2026 */
export function ymdLabel(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number)
  return `${d} ${MONTHS_AR[m - 1]} ${y}`
}

export const fmtNum = (n: number | undefined | null) => Number(n || 0).toLocaleString("en-US")

export function fmtDateTime(iso?: string | null) {
  if (!iso) return ""
  return new Intl.DateTimeFormat("ar-IQ-u-nu-latn", {
    timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
  }).format(new Date(iso))
}

export function fmtTime(iso?: string | null) {
  if (!iso) return ""
  return new Intl.DateTimeFormat("ar-IQ-u-nu-latn", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso))
}

/** وصف التكرار المستنتَج من تاريخ أول إرسال */
export function firstSendHint(type: ScheduleType, ymd: string, intervalDays: number) {
  if (type === "every_n_days") {
    const n = Math.max(1, Math.min(365, intervalDays || 1))
    if (!ymd) return "اختر تاريخ أول إرسال — ومنه يبدأ العدّ."
    return n === 1 ? `يُرسل يومياً ابتداءً من ${ymdLabel(ymd)}.` : `يُرسل كل ${n} يوم ابتداءً من ${ymdLabel(ymd)}.`
  }
  const step = MONTH_STEP[type]
  if (!step) return ""
  if (!ymd) return "يُحدَّد يوم الشهر وأشهر التكرار من هذا التاريخ."
  const [, mo, d] = ymd.split("-").map(Number)
  if (type === "yearly") return `يتكرر سنوياً يوم ${d} ${MONTHS_AR[mo - 1]}.`
  const months: number[] = []
  for (let m = 0; m < 12; m += step) months.push((mo - 1 + m) % 12)
  return `يتكرر يوم ${d} من: ` + months.sort((a, b) => a - b).map((m) => MONTHS_AR[m]).join("، ")
}

const AVATAR_COLORS = ["#15803d", "#0369a1", "#6d28d9", "#b45309", "#be185d", "#0f766e", "#be123c", "#4338ca"]
export function avatarColor(name: string) {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return AVATAR_COLORS[h % AVATAR_COLORS.length]
}
