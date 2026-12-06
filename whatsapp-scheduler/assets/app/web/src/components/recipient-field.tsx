import { useEffect, useMemo, useState } from "react"
import { CheckIcon, ChevronDownIcon, PlusIcon, RefreshCwIcon, SearchIcon, UserIcon, UsersIcon, XIcon } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { Recipient } from "@/lib/api"
import { useAppData } from "@/lib/app-data"
import { avatarColor } from "@/lib/format"
import { cn } from "@/lib/utils"

const MAX_ROWS = 150 // نرسم أول 150 نتيجة فقط — البحث يضيّق القائمة

/** شارة مستلم قابلة للإزالة */
export function RecipientChips({ value, onRemove, disabled }: { value: Recipient[]; onRemove?: (id: string) => void; disabled?: boolean }) {
  if (!value.length) return null
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="المستلمون المحدّدون">
      {value.map((r) => (
        <li key={r.id}>
          <Badge variant="secondary" className="h-7 gap-1.5 ps-2 pe-1 text-[0.8rem] font-medium">
            {r.type === "group" ? <UsersIcon className="text-primary" aria-hidden /> : <UserIcon className="text-primary" aria-hidden />}
            <span className="max-w-44 truncate">{r.label}</span>
            {onRemove && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onRemove(r.id)}
                aria-label={`إزالة ${r.label}`}
                className="grid size-5 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
              >
                <XIcon className="size-3" aria-hidden />
              </button>
            )}
          </Badge>
        </li>
      ))}
    </ul>
  )
}

/** حوار اختيار المحادثات والكروبات */
export function RecipientPickerDialog({
  open, onOpenChange, value, onConfirm, confirmLabel = "تأكيد المستلمين",
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  value: Recipient[]
  onConfirm: (next: Recipient[]) => void
  confirmLabel?: string
}) {
  const { chats, chatsLoading, chatsError, loadChats } = useAppData()
  const [tab, setTab] = useState<"contacts" | "groups">("contacts")
  const [query, setQuery] = useState("")
  const [draft, setDraft] = useState<Map<string, Recipient>>(new Map())

  useEffect(() => {
    if (!open) return
    setDraft(new Map(value.map((r) => [r.id, r])))
    setQuery("")
    if (!chats.contacts.length && !chats.groups.length) void loadChats()
    // نحمّل عند الفتح فقط
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const list = tab === "groups" ? chats.groups : chats.contacts
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? list.filter((c) => (c.name || "").toLowerCase().includes(q) || c.id.includes(q)) : list
  }, [list, query])

  const toggle = (id: string, name: string) => {
    setDraft((prev) => {
      const next = new Map(prev)
      if (next.has(id)) next.delete(id)
      else next.set(id, { type: tab === "groups" ? "group" : "contact", id, label: name })
      return next
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(44rem,92dvh)] flex-col gap-3 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>اختيار المستلمين</DialogTitle>
          <DialogDescription>اختر جهات اتصال أو كروبات — يمكنك الجمع بينهما.</DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(v) => setTab(v as "contacts" | "groups")}>
          <TabsList className="w-full">
            <TabsTrigger value="contacts"><UserIcon aria-hidden /> المحادثات</TabsTrigger>
            <TabsTrigger value="groups"><UsersIcon aria-hidden /> الكروبات</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2">
          <InputGroup className="flex-1">
            <InputGroupAddon><SearchIcon aria-hidden /></InputGroupAddon>
            <InputGroupInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="بحث بالاسم…"
              aria-label="بحث بالاسم"
              autoFocus
            />
          </InputGroup>
          <Button variant="outline" size="lg" onClick={() => loadChats(true)} disabled={chatsLoading}>
            {chatsLoading ? <Spinner /> : <RefreshCwIcon aria-hidden />} تحديث
          </Button>
        </div>

        <p className="text-xs text-muted-foreground" aria-live="polite">
          {filtered.length} {tab === "groups" ? "كروب" : "محادثة"} · المختار: {draft.size}
        </p>

        <div className="-mx-1 min-h-48 flex-1 overflow-y-auto px-1" role="listbox" aria-multiselectable aria-label="قائمة الجهات">
          {chatsLoading && !list.length ? (
            <div className="grid h-48 place-items-center text-muted-foreground"><Spinner className="size-5" /></div>
          ) : chatsError && !list.length ? (
            <Empty><EmptyHeader><EmptyTitle>{chatsError}</EmptyTitle></EmptyHeader></Empty>
          ) : !filtered.length ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon"><SearchIcon /></EmptyMedia>
                <EmptyTitle>لا توجد نتائج</EmptyTitle>
                <EmptyDescription>جرّب اسماً آخر أو اضغط «تحديث».</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="space-y-1">
              {filtered.slice(0, MAX_ROWS).map((c) => {
                const name = c.name || c.id.split("@")[0]
                const on = draft.has(c.id)
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={on}
                      onClick={() => toggle(c.id, name)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-lg border border-transparent px-2.5 py-2 text-start transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        on && "border-primary/30 bg-accent hover:bg-accent",
                      )}
                    >
                      <Avatar className="size-9">
                        <AvatarFallback
                          className="text-sm font-semibold text-white"
                          style={{ background: tab === "groups" ? "var(--muted-foreground)" : avatarColor(name) }}
                        >
                          {tab === "groups" ? <UsersIcon className="size-4" aria-hidden /> : (name.trim()[0] || "?").toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{name}</span>
                        <span className="block text-xs text-muted-foreground">{tab === "groups" ? "كروب" : "محادثة"}</span>
                      </span>
                      <span
                        aria-hidden
                        className={cn(
                          "grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
                          on ? "border-primary bg-primary text-primary-foreground" : "border-input",
                        )}
                      >
                        {on && <CheckIcon className="size-3" />}
                      </span>
                    </button>
                  </li>
                )
              })}
              {filtered.length > MAX_ROWS && (
                <li className="px-2 py-2 text-center text-xs text-muted-foreground">
                  تُعرض أول {MAX_ROWS} نتيجة — اكتب في البحث لتضييق القائمة.
                </li>
              )}
            </ul>
          )}
        </div>

        <DialogFooter>
          <Button size="lg" className="w-full" onClick={() => { onConfirm([...draft.values()]); onOpenChange(false) }}>
            {confirmLabel}{draft.size ? ` (${draft.size})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** حقل اختيار المستلمين: زر يفتح الحوار + شارات المختارين + إضافة رقم يدوي */
export function RecipientField({
  value, onChange, disabled, allowManual = false, placeholder = "اختر جهات/كروبات…", id,
}: {
  value: Recipient[]
  onChange: (next: Recipient[]) => void
  disabled?: boolean
  allowManual?: boolean
  placeholder?: string
  id?: string
}) {
  const [open, setOpen] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [number, setNumber] = useState("")

  const addNumber = () => {
    const v = number.trim()
    if (!v) return
    if (!value.some((r) => r.id === v)) onChange([...value, { type: "number", id: v, label: v }])
    setNumber("")
  }

  return (
    <div className="space-y-2">
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={cn(
          "flex h-10 w-full items-center gap-2.5 rounded-lg border border-input bg-background px-3 text-sm transition-colors hover:bg-muted/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-60",
          value.length > 0 && "border-primary/40 bg-accent/60 hover:bg-accent",
        )}
      >
        <UserIcon className="size-4 text-muted-foreground" aria-hidden />
        <span className={cn("flex-1 text-start", value.length ? "font-medium text-accent-foreground" : "text-muted-foreground")}>
          {value.length ? `المستلمون المحدّدون: ${value.length}` : placeholder}
        </span>
        <ChevronDownIcon className="size-4 text-muted-foreground" aria-hidden />
      </button>

      <RecipientChips value={value} disabled={disabled} onRemove={(rid) => onChange(value.filter((r) => r.id !== rid))} />

      {allowManual && !disabled && (
        manualOpen ? (
          <div className="flex gap-2">
            <Input
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addNumber() } }}
              placeholder="9647701234567"
              inputMode="tel"
              dir="ltr"
              className="h-9 text-start"
              aria-label="رقم واتساب مع رمز الدولة"
              autoFocus
            />
            <Button type="button" variant="outline" size="lg" onClick={addNumber}><PlusIcon aria-hidden /> إضافة</Button>
          </div>
        ) : (
          <button type="button" onClick={() => setManualOpen(true)} className="text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none">
            أو أضف رقماً يدوياً
          </button>
        )
      )}

      <RecipientPickerDialog open={open} onOpenChange={setOpen} value={value.filter((r) => r.type !== "number")}
        onConfirm={(picked) => onChange([...picked, ...value.filter((r) => r.type === "number")])} />
    </div>
  )
}
