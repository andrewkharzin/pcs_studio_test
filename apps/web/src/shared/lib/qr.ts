import qrcode from 'qrcode-generator'

export interface QrMatrix {
  count: number
  isDark: (row: number, col: number) => boolean
}

/** Матрица модулей QR (byte-mode, автоподбор версии) */
export function qrMatrix(value: string, ecc: 'L' | 'M' | 'Q' | 'H' = 'M'): QrMatrix {
  const qr = qrcode(0, ecc)
  qr.addData(value)
  qr.make()
  return { count: qr.getModuleCount(), isDark: (row, col) => qr.isDark(row, col) }
}

export interface QrSvgOptions {
  moduleSize?: number
  margin?: number
  color?: string
  background?: string
  includeBackground?: boolean
}

/** QR как единый SVG-path — компактно для множества этикеток на одном листе */
export function qrPath(value: string, options: { moduleSize?: number; margin?: number; ecc?: 'L' | 'M' | 'Q' | 'H' } = {}): {
  d: string
  size: number
} {
  const { count, isDark } = qrMatrix(value, options.ecc ?? 'M')
  const moduleSize = options.moduleSize ?? 1
  const margin = options.margin ?? 2
  let d = ''
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (!isDark(row, col)) continue
      d += `M${(col + margin) * moduleSize} ${(row + margin) * moduleSize}h${moduleSize}v${moduleSize}h-${moduleSize}z`
    }
  }
  return { d, size: (count + margin * 2) * moduleSize }
}

/**
 * QR как SVG-строка с настраиваемыми цветами — для этикеток, стикеров и печатного
 * листа. Прорисовываем модули сами, чтобы попасть в палитру NOCTURNE и вписать код
 * в общий SVG листа, а не вставлять чужой <svg>.
 */
export function renderQrSVG(value: string, options: QrSvgOptions = {}): string {
  const { d, size } = qrPath(value, { moduleSize: options.moduleSize ?? 3, margin: options.margin ?? 4 })
  const color = options.color ?? '#111111'
  const background = options.background ?? '#ffffff'

  const bg = options.includeBackground === false ? '' : `<rect width="${size}" height="${size}" fill="${background}"/>`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="QR-код ${value.replace(/[<>&"]/g, '')}">` +
    bg +
    `<path d="${d}" fill="${color}"/>` +
    `</svg>`
  )
}
