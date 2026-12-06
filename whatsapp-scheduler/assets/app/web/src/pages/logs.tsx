import { useCallback, useEffect, useState } from "react"
import { CircleCheckIcon, RefreshCwIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import { useConfirm } from "@/components/confirm"
import { BidiText, PageHeader } from "@/components/shared"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { api, errMsg, type LogEntry } from "@/lib/api"
import { useAppData } from "@/lib/app-data"
import { fmtDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

export function LogsPage() {
  const { setLogCount } = useAppData()
  const confirm = useConfirm()
  const [logs, setLogs] = useState<LogEntry[] | null>(null)
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const d = await api.get<{ logs: LogEntry[]; count: number }>("/api/logs?limit=300")
      setLogs(d.logs || []); setCount(d.count || 0); setLogCount(d.count || 0)
    } catch (e) { toast.error(errMsg(e)); setLogs((p) => p ?? []) } finally { setLoading(false) }
  }, [setLogCount])
  useEffect(() => { void load() }, [load])

  const clear = async () => {
    if (!(await confirm({ title: "مسح كل سجلّ الأخطاء؟", description: "لا يمكن التراجع عن المسح.", confirmText: "مسح السجل", destructive: true }))) return
    try { await api.post("/api/logs/clear", {}); toast.success("مُسح السجل"); await load() } catch (e) { toast.error(errMsg(e)) }
  }

  return (
    <>
      <PageHeader
        title="سجلّ الأخطاء"
        description={count ? `${count} خطأ مسجّل — الأحدث أولاً. تُحفظ آخر 1000 خطأ.` : "كل أخطاء الإرسال والتقارير والاتصال تُسجَّل هنا تلقائياً."}
        actions={<>
          <Button variant="outline" size="lg" onClick={load} disabled={loading}><RefreshCwIcon className={cn(loading && "animate-spin")} aria-hidden /> تحديث</Button>
          <Button variant="outline" size="lg" onClick={clear} disabled={!count} className="text-destructive hover:bg-destructive/10 hover:text-destructive"><Trash2Icon aria-hidden /> مسح السجل</Button>
        </>}
      />
      {logs === null ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
      ) : !logs.length ? (
        <Empty className="border border-dashed bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon"><CircleCheckIcon className="text-success" /></EmptyMedia>
            <EmptyTitle>لا توجد أخطاء مسجّلة</EmptyTitle>
            <EmptyDescription>كل شيء يعمل كما ينبغي.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ol className="space-y-2">
          {logs.map((l) => (
            <li key={l.id} className="rounded-xl border border-s-4 border-s-destructive/70 bg-card px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="border-destructive/25 bg-destructive/8 text-destructive" dir="ltr">{l.source || "system"}</Badge>
                <time className="text-xs text-muted-foreground tabular-nums" dateTime={l.ts}>{fmtDateTime(l.ts)}</time>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed break-words whitespace-pre-wrap" dir="auto"><BidiText text={l.message} /></p>
            </li>
          ))}
        </ol>
      )}
    </>
  )
}
