// Overhedge: the Remote Control link as a QR code, with the `qrcode` package the mobile page uses.
import { useEffect, useState } from 'react'

// Outside the hook: React Compiler can't compile an import().
async function renderQr(url: string): Promise<string> {
  const { default: QRCodeBrowser } = await import('qrcode/lib/browser')
  return QRCodeBrowser.toDataURL(url, { errorCorrectionLevel: 'M', margin: 2, width: 176 })
}

/** A data URL of the link's QR code; null while it renders or when there is no link. */
export function useRemoteControlQr(url: string | null): string | null {
  const [qr, setQr] = useState<{ url: string; image: string } | null>(null)
  useEffect(() => {
    if (!url) {
      return
    }
    let cancelled = false
    renderQr(url).then(
      (image) => {
        if (!cancelled) {
          setQr({ url, image })
        }
      },
      () => {
        // The link above the code still works; a code that failed to render is just left out.
      }
    )
    return () => {
      cancelled = true
    }
  }, [url])
  return qr && qr.url === url ? qr.image : null
}
