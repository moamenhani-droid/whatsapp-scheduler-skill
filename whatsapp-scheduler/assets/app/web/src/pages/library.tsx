import { useState } from "react"
import { FileTextIcon, PencilIcon, PlusIcon, TagIcon, Trash2Icon, UserPlusIcon } from "lucide-react"
import { toast } from "sonner"
import { useConfirm } from "@/components/confirm"
import { RecipientChips, RecipientPickerDialog } from "@/components/recipient-field"
import { PageHeader } from "@/components/shared"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { api, errMsg, type Recipient, type Section } from "@/lib/api"
import { useAppData } from "@/lib/app-data"

function SectionsTab() {
  const { sections, reloadSections } = useAppData()
  const confirm = useConfirm()
  const [name, setName] = useState("")
  const [picking, setPicking] = useState<Section | null>(null)

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    try { await api.post("/api/sections", { name: n }); setName(""); await reloadSections(); toast.success("أُنشئ القسم") }
    catch (err) { toast.error(errMsg(err)) }
  }
  const saveMembers = async (sec: Section, members: Recipient[]) => {
    try { await api.post(`/api/sections/${sec.id}/members`, { members }); await reloadSections() }
    catch (err) { toast.error(errMsg(err)) }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
      <Card>
        <CardHeader>
          <CardTitle>قسم جديد</CardTitle>
          <CardDescription>القسم مجموعة جهات تُحدَّد دفعة واحدة عند إنشاء رسالة.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={create} className="flex gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="اسم القسم" aria-label="اسم القسم" className="h-10" />
            <Button type="submit" size="lg" className="h-10"><PlusIcon aria-hidden /> إنشاء</Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {!sections.length ? (
          <Empty className="border border-dashed bg-card">
            <EmptyHeader>
              <EmptyMedia variant="icon"><TagIcon /></EmptyMedia>
              <EmptyTitle>لا توجد أقسام بعد</EmptyTitle>
              <EmptyDescription>أنشئ قسماً ثم أضف إليه جهات الاتصال والكروبات.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : sections.map((s) => (
          <Card key={s.id}>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-semibold"><TagIcon className="size-4 text-primary" aria-hidden />{s.name}
                  <Badge variant="secondary">{s.members?.length || 0} جهة</Badge>
                </h3>
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="sm" onClick={() => setPicking(s)}><UserPlusIcon aria-hidden /> إدارة الجهات</Button>
                  <Button variant="ghost" size="icon" aria-label={`حذف قسم ${s.name}`} className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    onClick={async () => {
                      if (!(await confirm({ title: `حذف قسم «${s.name}»؟`, description: "لن تُحذف الرسائل المرتبطة به.", confirmText: "حذف", destructive: true }))) return
                      try { await api.post(`/api/sections/${s.id}/delete`); await reloadSections(); toast.success("حُذف القسم") }
                      catch (err) { toast.error(errMsg(err)) }
                    }}>
                    <Trash2Icon aria-hidden />
                  </Button>
                </div>
              </div>
              {s.members?.length
                ? <RecipientChips value={s.members} onRemove={(id) => saveMembers(s, s.members.filter((m) => m.id !== id))} />
                : <p className="text-sm text-muted-foreground">لا توجد جهات في هذا القسم.</p>}
            </CardContent>
          </Card>
        ))}
      </div>

      <RecipientPickerDialog open={!!picking} onOpenChange={(o) => { if (!o) setPicking(null) }} value={picking?.members || []}
        confirmLabel="حفظ جهات القسم" onConfirm={(members) => { if (picking) void saveMembers(picking, members) }} />
    </div>
  )
}

function TemplatesTab() {
  const { templates, reloadTemplates } = useAppData()
  const confirm = useConfirm()
  const [editingId, setEditingId] = useState<number | null>(null)
  const [name, setName] = useState("")
  const [content, setContent] = useState("")
  const reset = () => { setEditingId(null); setName(""); setContent("") }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !content.trim()) { toast.error("أدخل اسم ومحتوى القالب"); return }
    try {
      await api.post(editingId ? `/api/templates/${editingId}/update` : "/api/templates", { name: name.trim(), content: content.trim() })
      toast.success(editingId ? "حُفظت التعديلات" : "حُفظ القالب")
      reset(); await reloadTemplates()
    } catch (err) { toast.error(errMsg(err)) }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <Card>
        <CardHeader>
          <CardTitle>{editingId ? "تعديل القالب" : "قالب جديد"}</CardTitle>
          <CardDescription>نصوص جاهزة تُدرج في الرسالة بضغطة.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={save}>
            <FieldGroup>
              <Field><FieldLabel htmlFor="tpl-name">اسم القالب</FieldLabel><Input id="tpl-name" className="h-10" value={name} onChange={(e) => setName(e.target.value)} /></Field>
              <Field><FieldLabel htmlFor="tpl-content">المحتوى</FieldLabel><Textarea id="tpl-content" dir="auto" rows={6} className="min-h-32" value={content} onChange={(e) => setContent(e.target.value)} placeholder="يمكنك ترك فراغات لإكمالها لاحقاً" /></Field>
              <div className="flex gap-2">
                <Button type="submit" size="lg" className="h-10 flex-1">{editingId ? "حفظ التعديلات" : "حفظ القالب"}</Button>
                {editingId && <Button type="button" variant="outline" size="lg" className="h-10" onClick={reset}>إلغاء</Button>}
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {!templates.length ? (
          <Empty className="border border-dashed bg-card">
            <EmptyHeader>
              <EmptyMedia variant="icon"><FileTextIcon /></EmptyMedia>
              <EmptyTitle>لا توجد قوالب بعد</EmptyTitle>
              <EmptyDescription>احفظ نصوصك المتكررة هنا لتدرجها بسرعة.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : templates.map((t) => (
          <Card key={t.id}>
            <CardContent className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">{t.name}</h3>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="icon" aria-label={`تعديل ${t.name}`} className="text-muted-foreground"
                    onClick={() => { setEditingId(t.id); setName(t.name); setContent(t.content); window.scrollTo({ top: 0, behavior: "smooth" }) }}>
                    <PencilIcon aria-hidden />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`حذف ${t.name}`} className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    onClick={async () => {
                      if (!(await confirm({ title: `حذف قالب «${t.name}»؟`, confirmText: "حذف", destructive: true }))) return
                      try { await api.post(`/api/templates/${t.id}/delete`); if (editingId === t.id) reset(); await reloadTemplates(); toast.success("حُذف القالب") }
                      catch (err) { toast.error(errMsg(err)) }
                    }}>
                    <Trash2Icon aria-hidden />
                  </Button>
                </div>
              </div>
              <p className="line-clamp-4 text-sm leading-relaxed whitespace-pre-line text-muted-foreground" dir="auto">{t.content}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

export function LibraryPage() {
  return (
    <>
      <PageHeader title="الأقسام والقوالب" description="نظّم جهاتك في أقسام واحفظ نصوص الرسائل المتكررة." />
      <Tabs defaultValue="sections">
        <TabsList>
          <TabsTrigger value="sections"><TagIcon aria-hidden /> الأقسام</TabsTrigger>
          <TabsTrigger value="templates"><FileTextIcon aria-hidden /> القوالب</TabsTrigger>
        </TabsList>
        <TabsContent value="sections" className="mt-4"><SectionsTab /></TabsContent>
        <TabsContent value="templates" className="mt-4"><TemplatesTab /></TabsContent>
      </Tabs>
    </>
  )
}
