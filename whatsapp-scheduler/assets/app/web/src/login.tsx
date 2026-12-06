import { StrictMode, useState } from "react"
import { createRoot } from "react-dom/client"
import { LockIcon, UserIcon } from "lucide-react"
import "./index.css"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { DotPattern } from "@/components/ui/dot-pattern"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"

function Login() {
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(""); setBusy(true)
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" },
        body: JSON.stringify({ username, password }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.ok) { window.location.href = "/"; return }
      setError(data.error || "فشل تسجيل الدخول")
    } catch {
      setError("تعذّر الاتصال بالخادم")
    } finally { setBusy(false) }
  }

  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden p-4">
      <DotPattern className="text-primary/15 [mask-image:radial-gradient(28rem_circle_at_center,white,transparent)]" />
      <Card className="relative w-full max-w-sm shadow-lg">
        <CardHeader className="items-center text-center">
          <div className="mx-auto mb-2 grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-6" aria-hidden>
              <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
            </svg>
          </div>
          <CardTitle className="text-xl">جدولة واتساب</CardTitle>
          <CardDescription>سجّل الدخول للمتابعة إلى لوحة التحكم</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit}>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="username">اسم المستخدم</FieldLabel>
                <InputGroup className="h-10">
                  <InputGroupAddon><UserIcon aria-hidden /></InputGroupAddon>
                  <InputGroupInput id="username" autoComplete="username" required autoFocus dir="ltr" className="text-start"
                    value={username} onChange={(e) => setUsername(e.target.value)} />
                </InputGroup>
              </Field>
              <Field data-invalid={!!error}>
                <FieldLabel htmlFor="password">كلمة المرور</FieldLabel>
                <InputGroup className="h-10">
                  <InputGroupAddon><LockIcon aria-hidden /></InputGroupAddon>
                  <InputGroupInput id="password" type="password" autoComplete="current-password" required dir="ltr" className="text-start"
                    aria-invalid={!!error} value={password} onChange={(e) => setPassword(e.target.value)} />
                </InputGroup>
                {error && <FieldError>{error}</FieldError>}
              </Field>
              <Button type="submit" size="lg" className="h-11 w-full text-base" disabled={busy}>
                {busy && <Spinner />} دخول
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}

createRoot(document.getElementById("root")!).render(<StrictMode><Login /></StrictMode>)
