import type { SessionUserActions } from "@opencode/session-ui/message"
import { getFilename } from "@opencode/util/path"
import type { Platform } from "@/runtime/platform/platform"
import type { ServerSDK } from "@/runtime/server/client"

/** The native session attachment action, shared by routed and embedded transcripts. */
export function createSessionAttachmentOpener(input: {
  media: ServerSDK["media"]
  revealPath: Platform["revealPath"]
}): NonNullable<SessionUserActions["openAttachment"]> {
  return (file) => {
    const source = file.source
    const fileData = "data" in file ? file.data : undefined
    const fileUri = "uri" in file ? file.uri : undefined

    const inlineUrl =
      source?.type === "uri" ? source.uri : fileData !== undefined ? `data:${file.mime};base64,${fileData}` : undefined

    const download = () => {
      void (
        inlineUrl
          ? Promise.resolve(inlineUrl)
          : fileUri
            ? input.media.load(fileUri, file.mime)
            : Promise.resolve(undefined)
      ).then((url) => {
        if (!url) return

        const anchor = document.createElement("a")
        anchor.href = url
        anchor.download = getFilename(file.name) || "attachment"
        anchor.click()
      })
    }

    const path = file.name ?? ""
    const absolute = path.startsWith("/") || path.startsWith("\\\\") || /^[a-zA-Z]:[\\/]/.test(path)

    if (!input.revealPath || !absolute) return download()

    void input.revealPath(path).then((revealed) => {
      if (!revealed) download()
    }, download)
  }
}
