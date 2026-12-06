// مؤشّران منزلقان لأي مجموعة أزرار:
//  • مؤشّر «النشط» (تحت النص) ينزلق من التبويب/العنصر القديم إلى الجديد.
//  • ظلّ «الهوفر» (فوق الأزرار، شفاف) ينتقل مع المؤشر من زر لآخر بدل أن يظهر ويختفي.
// يعتمد على قياس DOM (offsetLeft/offsetTop) فلا يحتاج معرفة حالة المكوّن،
// ولا يتأثر بتحريكات scale للنوافذ. الحاوية يجب أن تكون `relative isolate`.
import { useEffect, useRef } from "react"
import { cn } from "@/lib/utils"

type GlideLayerProps = {
  /** محدِّد العناصر التي يتنقل بينها الظل */
  item: string
  /** محدِّد العنصر النشط — بدونه لا يُرسم مؤشر النشط */
  active?: string
  activeClassName?: string
  hoverClassName?: string
}

const BASE = "pointer-events-none absolute top-0 left-0 opacity-0 will-change-transform transition-[transform,width,height,opacity,border-radius]"

export function GlideLayer({ item, active, activeClassName, hoverClassName }: GlideLayerProps) {
  const activeRef = useRef<HTMLSpanElement>(null)
  const hoverRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const hoverEl = hoverRef.current
    const activeEl = activeRef.current
    const box = hoverEl?.parentElement
    if (!hoverEl || !box) return

    // آخر موضع لكل مؤشر — إعادة القياس بنفس القيم لا تلمس الأنماط، فلا تقطع انزلاقاً جارياً
    const last = new WeakMap<HTMLElement, string>()
    const place = (ind: HTMLElement, target: HTMLElement, slide: boolean) => {
      let x = 0, y = 0
      for (let el: HTMLElement | null = target; el && el !== box; el = el.offsetParent as HTMLElement | null) { x += el.offsetLeft; y += el.offsetTop }
      const key = `${x},${y},${target.offsetWidth},${target.offsetHeight}`
      if (last.get(ind) === key && ind.style.opacity === "1") return
      last.set(ind, key)
      // أول ظهور: ضعه في مكانه مباشرة (بلا انزلاق من الزاوية)، ثم أعد تفعيل الانتقال
      if (!slide) ind.style.transitionProperty = "opacity"
      ind.style.width = `${target.offsetWidth}px`
      ind.style.height = `${target.offsetHeight}px`
      ind.style.transform = `translate(${x}px, ${y}px)`
      ind.style.borderRadius = getComputedStyle(target).borderRadius
      if (!slide) { void ind.offsetWidth; ind.style.transitionProperty = "" }
      ind.style.opacity = "1"
    }

    // ── مؤشر النشط ──
    let activeShown = false
    const syncActive = () => {
      if (!activeEl || !active) return
      const t = box.querySelector<HTMLElement>(active)
      if (!t || !t.offsetWidth) { activeEl.style.opacity = "0"; activeShown = false; last.delete(activeEl); return }
      place(activeEl, t, activeShown)
      activeShown = true
    }

    // ── ظل الهوفر ──
    let hoverShown = false
    let hoverTarget: HTMLElement | null = null
    let hideTimer: ReturnType<typeof setTimeout> | undefined
    const hide = () => { hoverEl.style.opacity = "0"; hoverShown = false; hoverTarget = null; last.delete(hoverEl) }
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return
      const t = (e.target as Element | null)?.closest?.<HTMLElement>(item)
      const usable = t && box.contains(t) && !t.matches(":disabled, [aria-disabled='true']")
      if (!usable) {
        // فوق فراغ بين الأزرار: انتظر قليلاً قبل الإخفاء حتى لا ينقطع الانزلاق
        clearTimeout(hideTimer); hideTimer = setTimeout(hide, 140)
        return
      }
      clearTimeout(hideTimer)
      if (t === hoverTarget) return
      hoverTarget = t
      place(hoverEl, t, hoverShown)
      hoverShown = true
    }
    const onLeave = () => { clearTimeout(hideTimer); hide() }

    const resync = () => {
      syncActive()
      if (hoverTarget && box.contains(hoverTarget)) place(hoverEl, hoverTarget, true); else if (hoverShown) hide()
    }

    syncActive()
    box.setAttribute("data-glide-box", "")
    box.addEventListener("pointerover", onOver)
    box.addEventListener("pointerleave", onLeave)
    box.addEventListener("transitionend", syncActive)
    const mo = new MutationObserver(resync)
    mo.observe(box, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["data-state", "data-active", "aria-pressed", "aria-current", "aria-selected"] })
    const ro = new ResizeObserver(resync)
    ro.observe(box)
    return () => {
      clearTimeout(hideTimer)
      box.removeAttribute("data-glide-box")
      box.removeEventListener("pointerover", onOver)
      box.removeEventListener("pointerleave", onLeave)
      box.removeEventListener("transitionend", syncActive)
      mo.disconnect(); ro.disconnect()
    }
  }, [item, active])

  return (
    <>
      {active && <span ref={activeRef} aria-hidden data-glide="active" className={cn(BASE, "z-0 duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]", activeClassName)} />}
      <span ref={hoverRef} aria-hidden data-glide="hover" className={cn(BASE, "z-20 bg-primary/[0.11] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)]", hoverClassName)} />
    </>
  )
}

/** حاوية جاهزة لصفّ أزرار عادي: الظل ينتقل بين كل الأزرار/الروابط داخلها */
export function GlideGroup({ className, children, item = "button, a[href]", ...props }: React.ComponentProps<"div"> & { item?: string }) {
  return (
    <div className={cn("relative isolate", className)} {...props}>
      <GlideLayer item={item} />
      {children}
    </div>
  )
}
