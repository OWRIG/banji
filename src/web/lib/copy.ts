import { toast } from "sonner"

/** 复制文本到剪贴板，兼容非 HTTPS 环境 */
export async function copyText(text: string, successMessage = "已复制"): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text)
    } else {
      const field = document.createElement("textarea")
      field.value = text
      field.style.position = "fixed"
      field.style.opacity = "0"
      document.body.append(field)
      field.select()
      const copied = document.execCommand("copy")
      field.remove()
      if (!copied) throw new Error("无法复制")
    }
    toast.success(successMessage)
    return true
  } catch {
    toast.error("自动复制失败，请选中内容手动复制")
    return false
  }
}
