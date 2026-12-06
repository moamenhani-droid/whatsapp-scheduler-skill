import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Tabs as TabsPrimitive } from "radix-ui"

import { GlideLayer } from "@/components/glide"

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn(
        "group/tabs flex gap-2 data-horizontal:flex-col",
        className
      )}
      {...props}
    />
  )
}

const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit items-center justify-center rounded-lg p-[3px] text-muted-foreground group-data-horizontal/tabs:h-8 group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col data-[variant=line]:rounded-none",
  {
    variants: {
      variant: {
        default: "bg-muted",
        line: "gap-1 bg-transparent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function TabsList({
  className,
  variant = "default",
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> &
  VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), "relative isolate", className)}
      {...props}
    >
      {/* الخلفية البيضاء للتبويب النشط صارت مؤشراً ينزلق بين التبويبات */}
      <GlideLayer
        item="[role=tab]"
        active={variant === "default" ? "[role=tab][data-state=active]" : undefined}
        activeClassName="bg-background shadow-sm"
      />
      {children}
    </TabsPrimitive.List>
  )
}

function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "relative z-10 inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-1.5 py-0.5 text-sm font-medium whitespace-nowrap text-foreground/60 transition-colors duration-200 group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pe-1 has-data-[icon=inline-start]:ps-1 dark:text-muted-foreground dark:hover:text-foreground group-data-[variant=line]/tabs-list:data-active:shadow-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        "group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-active:bg-transparent dark:group-data-[variant=line]/tabs-list:data-active:border-transparent dark:group-data-[variant=line]/tabs-list:data-active:bg-transparent",
        "group-data-[variant=line]/tabs-list:data-active:bg-background data-active:text-foreground dark:data-active:border-input dark:data-active:bg-input/30 dark:data-active:text-foreground",
        "after:absolute after:bg-foreground after:opacity-0 after:transition-opacity group-data-horizontal/tabs:after:inset-x-0 group-data-horizontal/tabs:after:bottom-[-5px] group-data-horizontal/tabs:after:h-0.5 group-data-vertical/tabs:after:inset-y-0 group-data-vertical/tabs:after:-end-1 group-data-vertical/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-active:after:opacity-100",
        className
      )}
      {...props}
    />
  )
}

// حركة دخول المحتوى عند التقليب: Radix يُبقي عناصر المحتوى مركّبة ويبدّل data-state/hidden،
// فنراقب تحوّل العنصر إلى active ونقارن ترتيب زرّه بترتيب التبويب السابق (محفوظ على الجذر)
// لنعرف جهة الانزلاق. المراقِب يعمل قبل الرسم فيبدأ الإطار الأول من الحركة.
// أول ظهور للصفحة لا يُحرَّك هنا (حركة الصفحة تكفي).
const watched = new WeakSet<HTMLElement>()
function tabIndex(el: HTMLElement, root: HTMLElement) {
  const trigger = document.getElementById(el.getAttribute("aria-labelledby") || "")
  return trigger ? [...root.querySelectorAll("[data-slot=tabs-trigger]")].indexOf(trigger) : -1
}
function watchTabContent(el: HTMLElement) {
  if (watched.has(el)) return
  watched.add(el)
  const root = el.closest<HTMLElement>("[data-slot=tabs]")
  if (!root) return
  if (el.dataset.state === "active") root.dataset.tabIdx = String(tabIndex(el, root))
  const done = (e: AnimationEvent) => { if (e.target === el) el.removeAttribute("data-tab-enter") }
  el.addEventListener("animationend", done)
  new MutationObserver(() => {
    if (el.dataset.state !== "active" || !el.isConnected) return
    const idx = tabIndex(el, root)
    const prev = Number(root.dataset.tabIdx ?? NaN)
    root.dataset.tabIdx = String(idx)
    if (Number.isNaN(prev) || idx < 0 || prev === idx) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const rtl = getComputedStyle(el).direction === "rtl"
    el.style.setProperty("--tab-dx", `${(idx > prev ? 1 : -1) * (rtl ? -1 : 1) * 18}px`)
    el.removeAttribute("data-tab-enter"); void el.offsetWidth
    el.setAttribute("data-tab-enter", "")
  }).observe(el, { attributes: true, attributeFilter: ["data-state"] })
}

function TabsContent({
  className,
  ref: outerRef,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      ref={(node) => {
        if (node) watchTabContent(node)
        if (typeof outerRef === "function") outerRef(node)
        else if (outerRef) outerRef.current = node
      }}
      data-slot="tabs-content"
      className={cn("flex-1 text-sm outline-none", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants }
