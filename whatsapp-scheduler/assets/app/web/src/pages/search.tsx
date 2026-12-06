import { useMemo, useState } from "react"
import {
  ArrowDownIcon, ArrowDownWideNarrowIcon, ArrowUpDownIcon, ArrowUpIcon, ArrowUpNarrowWideIcon, DownloadIcon, FilterXIcon,
  PackageSearchIcon, SearchIcon, XIcon,
} from "lucide-react"
import { toast } from "sonner"
import { GlideGroup } from "@/components/glide"
import { DatePicker } from "@/components/date-pickers"
import { PageHeader } from "@/components/shared"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { NumberTicker } from "@/components/ui/number-ticker"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { api, errMsg, type SearchResult } from "@/lib/api"
import { fmtNum, todayBaghdad, ymdLabel } from "@/lib/format"
import { cn } from "@/lib/utils"

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums" dir="ltr"><NumberTicker value={value} /></p>
    </div>
  )
}

// ───────────── فترات جاهزة ─────────────
const shiftDays = (ymd: string, days: number) => {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
const PRESETS: { key: string; label: string; range: (today: string) => [string, string] }[] = [
  { key: "today", label: "اليوم", range: (t) => [t, t] },
  { key: "yesterday", label: "أمس", range: (t) => [shiftDays(t, -1), shiftDays(t, -1)] },
  { key: "7d", label: "آخر 7 أيام", range: (t) => [shiftDays(t, -6), t] },
  { key: "30d", label: "آخر 30 يوماً", range: (t) => [shiftDays(t, -29), t] },
  { key: "month", label: "هذا الشهر", range: (t) => [`${t.slice(0, 8)}01`, t] },
  { key: "prevMonth", label: "الشهر الماضي", range: (t) => { const end = shiftDays(`${t.slice(0, 8)}01`, -1); return [`${end.slice(0, 8)}01`, end] } },
]

// ───────────── فلاتر الأصناف ─────────────
type SortKey = "qty" | "value" | "price" | "name"
type Row = { name: string; qty: number; value: number; price: number; share: number }
type Filters = { q: string; qtyMin: string; qtyMax: string; valMin: string; valMax: string; priceMin: string; priceMax: string; top: string }
const NO_FILTERS: Filters = { q: "", qtyMin: "", qtyMax: "", valMin: "", valMax: "", priceMin: "", priceMax: "", top: "all" }
const SORT_LABEL: Record<SortKey, string> = { qty: "الكمية", value: "القيمة", price: "متوسط السعر", name: "الاسم" }

/** يقبل أرقاماً بفواصل أو أرقاماً عربية؛ يعيد null للحقل الفارغ/غير الصالح */
const toNum = (s: string) => {
  const t = s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[,،\s]/g, "")
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}
/** مطابقة متسامحة للأسماء العربية: تتجاهل التشكيل والهمزات والتاء المربوطة والألف المقصورة */
const normAr = (s: string) => s.toLowerCase().replace(/[ً-ٟـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").trim()

function RangeField({ label, min, max, onMin, onMax, id }: {
  label: string; min: string; max: string; onMin: (v: string) => void; onMax: (v: string) => void; id: string
}) {
  const bad = toNum(min) !== null && toNum(max) !== null && (toNum(min) as number) > (toNum(max) as number)
  return (
    <Field>
      <FieldLabel htmlFor={`${id}-min`}>{label}</FieldLabel>
      <div className="flex items-center gap-2">
        <Input id={`${id}-min`} inputMode="numeric" dir="ltr" placeholder="من" aria-label={`${label} — من`} aria-invalid={bad}
          className="h-9 text-end tabular-nums" value={min} onChange={(e) => onMin(e.target.value)} />
        <span className="text-muted-foreground" aria-hidden>–</span>
        <Input id={`${id}-max`} inputMode="numeric" dir="ltr" placeholder="إلى" aria-label={`${label} — إلى`} aria-invalid={bad}
          className="h-9 text-end tabular-nums" value={max} onChange={(e) => onMax(e.target.value)} />
      </div>
      {bad && <p role="alert" className="text-xs text-destructive">«من» أكبر من «إلى»</p>}
    </Field>
  )
}

function SortHead({ k, sortKey, sortDir, onSort, className }: {
  k: SortKey; sortKey: SortKey; sortDir: "asc" | "desc"; onSort: (k: SortKey) => void; className?: string
}) {
  const active = sortKey === k
  const Icon = !active ? ArrowUpDownIcon : sortDir === "desc" ? ArrowDownIcon : ArrowUpIcon
  return (
    <TableHead className={className} aria-sort={active ? (sortDir === "desc" ? "descending" : "ascending") : "none"}>
      <button type="button" onClick={() => onSort(k)}
        className={cn("inline-flex items-center gap-1 rounded-sm font-medium hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", active && "text-foreground")}>
        {SORT_LABEL[k]} <Icon className={cn("size-3.5", !active && "opacity-50")} aria-hidden />
      </button>
    </TableHead>
  )
}

export function SearchPage() {
  const today = todayBaghdad()
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`)
  const [to, setTo] = useState(today)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<SearchResult | null>(null)
  const [f, setF] = useState<Filters>(NO_FILTERS)
  const [sortKey, setSortKey] = useState<SortKey>("qty")
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc")
  const patch = (p: Partial<Filters>) => setF((prev) => ({ ...prev, ...p }))

  const allRows = useMemo<Row[]>(() => {
    const items = result?.items || []
    const total = items.reduce((s, i) => s + i.value, 0)
    return items.map((i) => ({ ...i, price: i.qty ? Math.round(i.value / i.qty) : 0, share: total ? (i.value / total) * 100 : 0 }))
  }, [result])

  const rows = useMemo(() => {
    const q = normAr(f.q)
    const inRange = (v: number, min: string, max: string) => {
      const a = toNum(min), b = toNum(max)
      return (a === null || v >= a) && (b === null || v <= b)
    }
    const out = allRows.filter((r) =>
      (!q || normAr(r.name).includes(q)) &&
      inRange(r.qty, f.qtyMin, f.qtyMax) && inRange(r.value, f.valMin, f.valMax) && inRange(r.price, f.priceMin, f.priceMax))
    const dir = sortDir === "desc" ? -1 : 1
    out.sort((a, b) => (sortKey === "name" ? a.name.localeCompare(b.name, "ar") : a[sortKey] - b[sortKey]) * dir)
    return f.top === "all" ? out : out.slice(0, Number(f.top))
  }, [allRows, f, sortKey, sortDir])

  const sum = useMemo(() => ({
    qty: rows.reduce((s, r) => s + r.qty, 0), value: rows.reduce((s, r) => s + r.value, 0), share: rows.reduce((s, r) => s + r.share, 0),
  }), [rows])

  // الفلاتر النشطة تُعرض كشارات قابلة للإزالة
  const chips: { label: string; clear: () => void }[] = []
  const rangeChip = (name: string, min: string, max: string, clear: () => void) => {
    const a = toNum(min), b = toNum(max)
    if (a === null && b === null) return
    chips.push({ label: a !== null && b !== null ? `${name}: ${fmtNum(a)} – ${fmtNum(b)}` : a !== null ? `${name} ≥ ${fmtNum(a)}` : `${name} ≤ ${fmtNum(b as number)}`, clear })
  }
  if (f.q.trim()) chips.push({ label: `الاسم: ${f.q.trim()}`, clear: () => patch({ q: "" }) })
  rangeChip("الكمية", f.qtyMin, f.qtyMax, () => patch({ qtyMin: "", qtyMax: "" }))
  rangeChip("القيمة", f.valMin, f.valMax, () => patch({ valMin: "", valMax: "" }))
  rangeChip("متوسط السعر", f.priceMin, f.priceMax, () => patch({ priceMin: "", priceMax: "" }))
  if (f.top !== "all") chips.push({ label: `أعلى ${f.top}`, clear: () => patch({ top: "all" }) })

  const onSort = (k: SortKey) => {
    if (k === sortKey) setSortDir((d) => (d === "desc" ? "asc" : "desc"))
    else { setSortKey(k); setSortDir(k === "name" ? "asc" : "desc") }
  }

  const run = async (a = from, b = to) => {
    if (!a || !b) { toast.error("اختر تاريخ البداية والنهاية"); return }
    if (a > b) { toast.error("تاريخ البداية بعد تاريخ النهاية"); return }
    setBusy(true)
    try {
      const d = await api.post<{ result: SearchResult }>("/api/sales-search", { fromDate: a, toDate: b })
      setResult(d.result)
    } catch (e) { toast.error(errMsg(e)) } finally { setBusy(false) }
  }
  const applyPreset = (range: [string, string]) => { setFrom(range[0]); setTo(range[1]); void run(range[0], range[1]) }
  const activePreset = PRESETS.find((p) => { const [a, b] = p.range(today); return a === from && b === to })?.key

  const exportCsv = () => {
    if (!result || !rows.length) return
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`
    const lines = [["الصنف", "الكمية", "القيمة", "متوسط السعر", "الحصة %"].join(","),
      ...rows.map((r) => [esc(r.name), r.qty, r.value, r.price, r.share.toFixed(1)].join(","))]
    // BOM حتى يفتح Excel العربية بشكل صحيح
    const url = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `sales-search_${result.fromDate.replace(/\//g, "-")}_${result.toDate.replace(/\//g, "-")}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <>
      <PageHeader title="البحث الإحصائي" description="مجموع كل صنف مباع خلال فترة تحدّدها — يُعالج تكرار الأصناف بالتجميع حسب الاسم." />
      <Card>
        <CardHeader>
          <CardTitle>الفترة</CardTitle>
          <CardDescription>اختر فترة جاهزة، أو حدّد تاريخ البداية والنهاية ثم اضغط «بحث».</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <GlideGroup className="flex flex-wrap gap-2" role="group" aria-label="فترات جاهزة">
            {PRESETS.map((p) => (
              <Button key={p.key} type="button" size="sm" variant="outline" disabled={busy} aria-pressed={activePreset === p.key}
                className={cn("rounded-full", activePreset === p.key && "border-primary/45 bg-accent text-accent-foreground")}
                onClick={() => applyPreset(p.range(today))}>{p.label}</Button>
            ))}
          </GlideGroup>
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <Field><FieldLabel htmlFor="s-from">من تاريخ</FieldLabel><DatePicker id="s-from" value={from} onChange={setFrom} allowPast /></Field>
            <Field><FieldLabel htmlFor="s-to">إلى تاريخ</FieldLabel><DatePicker id="s-to" value={to} onChange={setTo} allowPast /></Field>
            <Button size="lg" className="h-10 px-6" onClick={() => void run()} disabled={busy}>{busy ? <Spinner /> : <SearchIcon aria-hidden />} بحث</Button>
          </div>
        </CardContent>
      </Card>

      {busy && !result && <p className="mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground" aria-live="polite"><Spinner /> جارٍ البحث وجلب البيانات…</p>}

      {result && (
        <div className={cn("mt-6 space-y-4 transition-opacity", busy && "opacity-60")} aria-live="polite" aria-busy={busy}>
          <p className="text-sm text-muted-foreground">النتائج من {ymdLabel(result.fromDate.replace(/\//g, "-"))} إلى {ymdLabel(result.toDate.replace(/\//g, "-"))}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label="عدد الأصناف" value={result.itemCount} />
            <Stat label="إجمالي المبيعات" value={result.totalValue} />
            <Stat label="عدد الطلبات" value={result.orders} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>الأصناف</CardTitle>
              <CardDescription>صفِّ ورتّب النتائج — اضغط عنوان أي عمود لترتيبه.</CardDescription>
              <CardAction>
                <Button variant="outline" size="sm" onClick={exportCsv} disabled={!rows.length}><DownloadIcon aria-hidden /> تصدير CSV</Button>
              </CardAction>
            </CardHeader>
            <CardContent className="space-y-3">
              {/* شريط الفلاتر */}
              <div className="space-y-3 rounded-xl border bg-muted/40 p-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_minmax(0,1fr)]">
                  <Field>
                    <FieldLabel htmlFor="f-q">اسم الصنف</FieldLabel>
                    <InputGroup className="h-9 bg-background">
                      <InputGroupAddon><SearchIcon aria-hidden /></InputGroupAddon>
                      <InputGroupInput id="f-q" value={f.q} onChange={(e) => patch({ q: e.target.value })} placeholder="مثلاً: مندي، دجاج…" />
                    </InputGroup>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="f-sort">الترتيب حسب</FieldLabel>
                    <Select value={sortKey} onValueChange={(v) => { setSortKey(v as SortKey); setSortDir(v === "name" ? "asc" : "desc") }}>
                      <SelectTrigger id="f-sort" className="h-9 w-full bg-background"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => <SelectItem key={k} value={k}>{SORT_LABEL[k]}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel>الاتجاه</FieldLabel>
                    <Button type="button" variant="outline" className="h-9 justify-start bg-background" onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}>
                      {sortDir === "desc" ? <ArrowDownWideNarrowIcon aria-hidden /> : <ArrowUpNarrowWideIcon aria-hidden />}
                      {sortDir === "desc" ? "تنازلي" : "تصاعدي"}
                    </Button>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="f-top">عرض</FieldLabel>
                    <Select value={f.top} onValueChange={(v) => patch({ top: v })}>
                      <SelectTrigger id="f-top" className="h-9 w-full bg-background"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">كل الأصناف</SelectItem>
                        {["5", "10", "20", "50"].map((n) => <SelectItem key={n} value={n}>أعلى {n}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 [&_input]:bg-background">
                  <RangeField id="f-qty" label="الكمية" min={f.qtyMin} max={f.qtyMax} onMin={(v) => patch({ qtyMin: v })} onMax={(v) => patch({ qtyMax: v })} />
                  <RangeField id="f-val" label="القيمة (دينار)" min={f.valMin} max={f.valMax} onMin={(v) => patch({ valMin: v })} onMax={(v) => patch({ valMax: v })} />
                  <RangeField id="f-price" label="متوسط سعر الوحدة" min={f.priceMin} max={f.priceMax} onMin={(v) => patch({ priceMin: v })} onMax={(v) => patch({ priceMax: v })} />
                </div>
                {chips.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t pt-3">
                    {chips.map((c) => (
                      <span key={c.label} className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-accent py-0.5 ps-2.5 pe-1 text-xs font-medium text-accent-foreground">
                        {c.label}
                        <button type="button" onClick={c.clear} aria-label={`إزالة فلتر ${c.label}`}
                          className="grid size-5 place-items-center rounded-full hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"><XIcon className="size-3" aria-hidden /></button>
                      </span>
                    ))}
                    <Button type="button" variant="ghost" size="sm" className="ms-auto text-muted-foreground" onClick={() => setF(NO_FILTERS)}><FilterXIcon aria-hidden /> مسح الفلاتر</Button>
                  </div>
                )}
              </div>

              <p className="text-sm text-muted-foreground">
                يُعرض <span className="font-semibold text-foreground tabular-nums">{fmtNum(rows.length)}</span> من {fmtNum(allRows.length)} صنف
                {" · "}الكمية <span className="font-semibold text-foreground tabular-nums">{fmtNum(sum.qty)}</span>
                {" · "}القيمة <span className="font-semibold text-foreground tabular-nums">{fmtNum(sum.value)}</span>
                {" · "}<span className="tabular-nums">{sum.share.toFixed(1)}%</span> من مبيعات الأصناف
              </p>

              {rows.length ? (
                <div className="max-h-[36rem] overflow-auto rounded-lg border">
                  <Table>
                    <TableHeader className="sticky top-0 z-10 bg-muted">
                      <TableRow>
                        <TableHead className="w-12 text-center">#</TableHead>
                        <SortHead k="name" sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
                        <SortHead k="qty" sortKey={sortKey} sortDir={sortDir} onSort={onSort} className="text-end" />
                        <SortHead k="value" sortKey={sortKey} sortDir={sortDir} onSort={onSort} className="text-end" />
                        <SortHead k="price" sortKey={sortKey} sortDir={sortDir} onSort={onSort} className="hidden text-end sm:table-cell" />
                        <TableHead className="hidden w-40 md:table-cell">الحصة من المبيعات</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((r, idx) => (
                        <TableRow key={r.name}>
                          <TableCell className="text-center text-muted-foreground tabular-nums">{idx + 1}</TableCell>
                          <TableCell className="font-medium">{r.name}</TableCell>
                          <TableCell className="text-end tabular-nums">{fmtNum(r.qty)}</TableCell>
                          <TableCell className="text-end tabular-nums">{fmtNum(r.value)}</TableCell>
                          <TableCell className="hidden text-end tabular-nums sm:table-cell">{fmtNum(r.price)}</TableCell>
                          <TableCell className="hidden md:table-cell">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, r.share)}%` }} />
                              </div>
                              <span className="w-11 text-end text-xs text-muted-foreground tabular-nums">{r.share.toFixed(1)}%</span>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <Empty className="border border-dashed">
                  <EmptyHeader>
                    <EmptyMedia variant="icon"><PackageSearchIcon /></EmptyMedia>
                    <EmptyTitle>لا صنف مطابق</EmptyTitle>
                    <EmptyDescription>{allRows.length ? "وسّع الفلاتر أو امسحها." : "لا مبيعات في هذه الفترة."}</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  )
}
