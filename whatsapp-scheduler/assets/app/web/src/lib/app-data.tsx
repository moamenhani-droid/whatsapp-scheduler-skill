import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { api, type ChatsData, type Message, type Section, type Template, type WaStatus } from "./api"

/** ينفّذ الدالة فوراً ثم كل ms — ويتوقف حين تكون الصفحة مخفية لتوفير الطلبات */
export function usePolling(fn: () => void, ms: number) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    ref.current()
    const id = setInterval(() => { if (!document.hidden) ref.current() }, ms)
    const onVisible = () => { if (!document.hidden) ref.current() }
    document.addEventListener("visibilitychange", onVisible)
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVisible) }
  }, [ms])
}

type AppData = {
  status: WaStatus
  messages: Message[]
  messagesLoaded: boolean
  sections: Section[]
  templates: Template[]
  chats: ChatsData
  chatsLoading: boolean
  chatsError: string | null
  logCount: number
  reloadMessages: () => Promise<void>
  reloadSections: () => Promise<void>
  reloadTemplates: () => Promise<void>
  loadChats: (force?: boolean) => Promise<void>
  reloadLogCount: () => Promise<void>
  setLogCount: (n: number) => void
}

const Ctx = createContext<AppData | null>(null)

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<WaStatus>({ state: "starting" })
  const [messages, setMessages] = useState<Message[]>([])
  const [messagesLoaded, setMessagesLoaded] = useState(false)
  const [sections, setSections] = useState<Section[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [chats, setChats] = useState<ChatsData>({ contacts: [], groups: [] })
  const [chatsLoading, setChatsLoading] = useState(false)
  const [chatsError, setChatsError] = useState<string | null>(null)
  const [logCount, setLogCount] = useState(0)

  const reloadMessages = useCallback(async () => {
    try { setMessages(await api.get<Message[]>("/api/messages")); setMessagesLoaded(true) } catch { /* تُعاد في الدورة التالية */ }
  }, [])
  const reloadSections = useCallback(async () => {
    try { setSections(await api.get<Section[]>("/api/sections")) } catch { /* تجاهل */ }
  }, [])
  const reloadTemplates = useCallback(async () => {
    try { setTemplates(await api.get<Template[]>("/api/templates")) } catch { /* تجاهل */ }
  }, [])
  const reloadLogCount = useCallback(async () => {
    try { setLogCount((await api.get<{ count: number }>("/api/logs?limit=1")).count || 0) } catch { /* تجاهل */ }
  }, [])
  const loadChats = useCallback(async (force?: boolean) => {
    setChatsLoading(true); setChatsError(null)
    try {
      setChats(force ? await api.post<ChatsData>("/api/chats/refresh") : await api.get<ChatsData>("/api/chats"))
    } catch {
      setChatsError("تعذّر التحميل — تأكد من اتصال واتساب")
    } finally { setChatsLoading(false) }
  }, [])

  usePolling(() => { api.get<WaStatus>("/api/status").then(setStatus).catch(() => {}) }, 3000)
  usePolling(() => { void reloadMessages() }, 12000)
  usePolling(() => { void reloadLogCount() }, 20000)
  useEffect(() => { void reloadSections(); void reloadTemplates() }, [reloadSections, reloadTemplates])

  const value = useMemo<AppData>(() => ({
    status, messages, messagesLoaded, sections, templates, chats, chatsLoading, chatsError, logCount,
    reloadMessages, reloadSections, reloadTemplates, loadChats, reloadLogCount, setLogCount,
  }), [status, messages, messagesLoaded, sections, templates, chats, chatsLoading, chatsError, logCount,
    reloadMessages, reloadSections, reloadTemplates, loadChats, reloadLogCount])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAppData() {
  const v = useContext(Ctx)
  if (!v) throw new Error("useAppData خارج AppDataProvider")
  return v
}
