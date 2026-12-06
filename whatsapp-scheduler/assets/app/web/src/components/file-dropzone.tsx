// رفع ملف واحد بالسحب والإفلات — نمط Origin UI (useFileUpload).
import { AlertCircleIcon, ImageIcon, PaperclipIcon, UploadIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatBytes, useFileUpload } from "@/hooks/use-file-upload"

const MAX_SIZE = 64 * 1024 * 1024

export function FileDropzone({
  onChange, image = false, currentName,
}: {
  onChange: (file: File | null) => void
  image?: boolean
  /** اسم الملف المحفوظ مسبقاً (عند تعديل رسالة) */
  currentName?: string
}) {
  const [{ files, isDragging, errors }, { handleDragEnter, handleDragLeave, handleDragOver, handleDrop, openFileDialog, removeFile, getInputProps }] =
    useFileUpload({
      maxSize: MAX_SIZE,
      accept: image ? "image/*" : undefined,
      onFilesChange: (fs) => onChange(fs[0]?.file instanceof File ? fs[0].file : null),
    })
  const entry = files[0]
  const fileName = entry ? (entry.file as File).name : ""
  const Icon = image ? ImageIcon : PaperclipIcon

  return (
    <div className="flex flex-col gap-2">
      {!entry && (
        <div
          role="button"
          tabIndex={0}
          onClick={openFileDialog}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openFileDialog() } }}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          data-dragging={isDragging || undefined}
          className="flex min-h-28 flex-col items-center justify-center rounded-xl border border-dashed border-input p-4 text-center transition-colors hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none data-[dragging=true]:border-primary data-[dragging=true]:bg-accent"
        >
          <input {...getInputProps()} className="sr-only" aria-label={image ? "رفع صورة" : "رفع ملف"} />
          <div aria-hidden className="mb-2 grid size-10 place-items-center rounded-full border bg-background">
            <UploadIcon className="size-4 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium">{image ? "ارفع صورة" : "ارفع ملفاً"}</p>
          <p className="mt-1 text-xs text-muted-foreground">اسحب وأفلت هنا أو اضغط للاختيار (حتى {formatBytes(MAX_SIZE)})</p>
        </div>
      )}

      {errors.length > 0 && (
        <p role="alert" className="flex items-center gap-1.5 text-xs text-destructive">
          <AlertCircleIcon className="size-3.5 shrink-0" aria-hidden /> الملف أكبر من الحدّ المسموح أو نوعه غير مدعوم.
        </p>
      )}

      {entry && (
        <div className="flex items-center justify-between gap-2 rounded-xl border bg-muted/40 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <Icon className="size-4 shrink-0 text-primary" aria-hidden />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium" dir="auto">{fileName}</p>
              <p className="text-xs text-muted-foreground">{formatBytes((entry.file as File).size)}</p>
            </div>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="إزالة الملف" onClick={() => removeFile(entry.id)}>
            <XIcon aria-hidden />
          </Button>
        </div>
      )}

      {!entry && currentName && (
        <p className="text-xs text-muted-foreground">
          الملف الحالي: <span className="font-medium text-foreground" dir="auto">{currentName}</span> — ارفع ملفاً جديداً لاستبداله.
        </p>
      )}
    </div>
  )
}
