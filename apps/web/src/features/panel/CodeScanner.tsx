import { Button } from '@nocturne/ui'
import { useEffect, useRef, useState, type FormEvent } from 'react'

interface DetectedBarcode {
  rawValue: string
}
type BarcodeDetectorLike = {
  detect: (source: CanvasImageSource) => Promise<DetectedBarcode[]>
}
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike

function getDetectorCtor(): BarcodeDetectorCtor | undefined {
  if (typeof window === 'undefined') return undefined
  return (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector
}

export interface CodeScannerProps {
  onDetected: (code: string) => void
  onClose: () => void
  hint?: string
}

/**
 * Сканер кода аппарата. Использует нативный BarcodeDetector (Chrome/Android),
 * при его отсутствии — ручной ввод кода. Никаких внешних зависимостей.
 */
export function CodeScanner({ onDetected, onClose, hint }: CodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [supported] = useState(() => getDetectorCtor() !== undefined)
  const [manual, setManual] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [active, setActive] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  useEffect(() => {
    if (!supported) return
    const Detector = getDetectorCtor()
    if (Detector === undefined) return
    let stream: MediaStream | null = null
    let raf = 0
    let frame = 0
    let stopped = false
    const detector = new Detector({ formats: ['qr_code', 'code_128', 'code_39'] })

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        const video = videoRef.current
        if (video === null) return
        video.srcObject = stream
        await video.play()
        setActive(true)
        const tick = async () => {
          if (stopped) return
          frame += 1
          if (frame % 4 === 0 && videoRef.current !== null) {
            try {
              const found = await detector.detect(videoRef.current)
              const value = found[0]?.rawValue
              if (typeof value === 'string' && value.length > 0) {
                stopped = true
                onDetected(value)
                return
              }
            } catch {
              /* кадр не распознан — продолжаем */
            }
          }
          raf = requestAnimationFrame(() => void tick())
        }
        void tick()
      } catch (cause: unknown) {
        setError(cause instanceof Error ? cause.message : 'Камера недоступна')
      }
    }

    void start()
    return () => {
      stopped = true
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [supported, onDetected])

  function submitManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = manual.trim()
    if (value.length === 0) return
    onDetected(value)
  }

  return (
    <div className="dlg" role="presentation" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="dlg__panel dlg__panel--scan" role="dialog" aria-modal="true" aria-label="Сканер кода аппарата">
        <header className="dlg__head">
          <span className="eyeb">Сканирование</span>
          <h2 className="dsp">Код аппарата</h2>
          <p className="xs">{hint ?? 'Наведите камеру на этикетку аппарата или введите код вручную.'}</p>
        </header>

        <div className="dlg__body">
          {supported ? (
            <div className="scan-frame">
              <video ref={videoRef} className="scan-video" muted playsInline />
              <div className="scan-hud" aria-hidden="true">
                <span className="scan-bracket scan-bracket--tl" />
                <span className="scan-bracket scan-bracket--tr" />
                <span className="scan-bracket scan-bracket--bl" />
                <span className="scan-bracket scan-bracket--br" />
                <div className="scan-sweep" />
                <div className="scan-scanline" />
                <div className="scan-radar" />
              </div>
              <div className="scan-reticle" aria-hidden="true" />
              {!active && error === null && <span className="scan-state">Инициализация канала…</span>}
              {active && error === null && <span className="scan-state scan-state--live">◉ ПОИСК СИГНАЛА · наведите на код</span>}
              {error !== null && <span className="scan-state scan-state--err">{error}</span>}
            </div>
          ) : (
            <p className="sm">
              Камера-сканер недоступна в этом браузере. Введите код с этикетки — он напечатан под штрих-кодом.
            </p>
          )}

          <form className="scan-manual" onSubmit={submitManual}>
            <input
              type="text"
              placeholder="NCT-…"
              value={manual}
              autoFocus={!supported}
              onChange={(event) => setManual(event.target.value)}
            />
            <Button type="submit" size="sm" disabled={manual.trim().length === 0}>
              Найти
            </Button>
          </form>
        </div>

        <footer className="dlg__foot">
          <Button variant="ghost" onClick={onClose}>
            Закрыть
          </Button>
        </footer>
      </div>
    </div>
  )
}
