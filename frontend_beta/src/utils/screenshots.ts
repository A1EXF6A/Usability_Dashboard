export interface ScreenshotItem {
    id: string
    label: string
    dataUrl: string
    mimeType: string
}

export function parseScreenshots(raw?: string, fallbackMime = 'image/png'): ScreenshotItem[] {
    if (!raw || !raw.trim()) return []
    const trimmed = raw.trim()
    if (trimmed.startsWith('[')) {
        try {
            const parsed = JSON.parse(trimmed)
            if (Array.isArray(parsed)) {
                return parsed
                    .filter((x: any) => x && typeof x.dataUrl === 'string' && x.dataUrl.length > 0)
                    .map((x: any, idx: number) => ({
                        id: x.id || `shot-${idx + 1}`,
                        label: x.label || `Pantalla ${idx + 1}`,
                        dataUrl: x.dataUrl,
                        mimeType: x.mimeType || fallbackMime,
                    }))
            }
        } catch {
            // fallback to legacy single string
        }
    }
    return [
        {
            id: 'shot-1',
            label: 'Pantalla principal',
            dataUrl: trimmed,
            mimeType: fallbackMime || 'image/png',
        },
    ]
}

export function serializeScreenshots(items: ScreenshotItem[]): string {
    if (!items || items.length === 0) return ''
    return JSON.stringify(items)
}
