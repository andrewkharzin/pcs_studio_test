import { code128, deviceCodeUrl } from '@nocturne/core'
import type { StickerIconId } from '@nocturne/core'
import { qrPath } from '@/shared/lib/qr'

/** Иконки стикеров — те же глифы, что в VoltGrid, в 22×22 сетке */
export function StickerIconPaths({ icon, color }: { icon: StickerIconId; color: string }) {
  switch (icon) {
    case 'lamp':
      return (
        <g stroke={color} strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 14h4M9.5 16.5h3" />
          <path d="M8.5 12c0-1.2-1.5-2-1.5-4a4 4 0 1 1 8 0c0 2-1.5 2.8-1.5 4H8.5z" />
        </g>
      )
    case 'plug':
      return (
        <g stroke={color} strokeWidth={1.6} fill="none" strokeLinecap="round">
          <path d="M9 4v3M13 4v3" />
          <path d="M7.5 7h7v3.5a3.5 3.5 0 0 1-7 0V7z" />
          <path d="M11 14v3.5" />
        </g>
      )
    case 'kitchen':
      return (
        <g stroke={color} strokeWidth={1.5} fill="none" strokeLinecap="round">
          <rect x="5" y="5" width="12" height="12" rx="2" />
          <circle cx="8.5" cy="8.5" r="1.4" />
          <circle cx="13.5" cy="8.5" r="1.4" />
          <circle cx="8.5" cy="13.5" r="1.4" />
          <circle cx="13.5" cy="13.5" r="1.4" />
        </g>
      )
    case 'flame':
      return (
        <path
          d="M11.5 4c1 2.2 3.5 3.6 3.5 6.8a4 4 0 1 1-8 0c0-1.9 1-3.3 2.2-4.6.2 1.3.9 2 1.8 2-.5-1.5-.3-3 .5-4.2z"
          stroke={color}
          strokeWidth={1.5}
          fill="none"
          strokeLinejoin="round"
        />
      )
    case 'snowflake':
      return (
        <g stroke={color} strokeWidth={1.4} fill="none" strokeLinecap="round">
          <path d="M11 4v14M4.9 7.5l12.2 7M17.1 7.5L4.9 14.5" />
        </g>
      )
    case 'droplets':
      return <path d="M11 4.5s4.5 5 4.5 8a4.5 4.5 0 1 1-9 0c0-3 4.5-8 4.5-8z" stroke={color} strokeWidth={1.6} fill="none" />
    case 'car':
      return (
        <g stroke={color} strokeWidth={1.5} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12l1.5-4h9L17 12v4H5v-4z" />
          <circle cx="7.5" cy="14" r="1" fill={color} />
          <circle cx="14.5" cy="14" r="1" fill={color} />
        </g>
      )
    case 'wifi':
      return (
        <g stroke={color} strokeWidth={1.5} fill="none" strokeLinecap="round">
          <path d="M5.5 9a8 8 0 0 1 11 0" />
          <path d="M7.8 11.5a4.8 4.8 0 0 1 6.4 0" />
          <circle cx="11" cy="14.8" r="1.1" fill={color} />
        </g>
      )
    case 'gate':
      return (
        <g stroke={color} strokeWidth={1.5} fill="none" strokeLinecap="round">
          <path d="M5 16V7h12v9M8 7v9M11 7v9M14 7v9" />
        </g>
      )
    case 'fan':
      return (
        <g stroke={color} strokeWidth={1.4} fill="none">
          <circle cx="11" cy="11" r="2" />
          <path d="M11 9C11 5.5 14.5 5.5 14 8.5M13 11c3.5 0 3.5 3.5.5 3M11 13c0 3.5-3.5 3.5-3 .5M9 11c-3.5 0-3.5-3.5-.5-3" />
        </g>
      )
    case 'cpu':
      return (
        <g stroke={color} strokeWidth={1.4} fill="none" strokeLinecap="round">
          <rect x="7" y="7" width="8" height="8" rx="1" />
          <path d="M9 4v3M13 4v3M9 15v3M13 15v3M4 9h3M4 13h3M15 9h3M15 13h3" />
        </g>
      )
    case 'zap':
      return (
        <path d="M12 4L6.5 12h4.5l-1 6 5.5-8H11l1-6z" stroke={color} strokeWidth={1.5} fill={color} fillOpacity={0.2} strokeLinejoin="round" />
      )
    case 'earth':
      return (
        <g stroke={color} strokeWidth={1.6} fill="none" strokeLinecap="round">
          <circle cx="11" cy="11" r="6.5" />
          <path d="M11 6.5v4.5M7 11h8M8.3 13.2h5.4M9.6 15.2h2.8" />
        </g>
      )
    case 'lock':
      return (
        <g stroke={color} strokeWidth={1.5} fill="none" strokeLinecap="round">
          <rect x="6.5" y="10" width="9" height="6.5" rx="1.2" />
          <path d="M8.5 10V7.8a2.5 2.5 0 0 1 5 0V10" />
        </g>
      )
    case 'shield':
      return (
        <path
          d="M11 4.5l5.5 2v4.5c0 3.4-2.3 5.5-5.5 6.5-3.2-1-5.5-3.1-5.5-6.5V6.5l5.5-2z"
          stroke={color}
          strokeWidth={1.5}
          fill="none"
        />
      )
    default:
      return (
        <g stroke={color} strokeWidth={1.5} fill="none">
          <circle cx="11" cy="9.5" r="4" />
          <path d="M9 13l-1 4.5 3-1.5 3 1.5-1-4.5" strokeLinejoin="round" />
        </g>
      )
  }
}


interface StickerContentProps {
  category: 'brand' | 'consumer' | 'special' | 'label' | 'code'
  title: string
  subtitle?: string
  icon: StickerIconId
  color: string
  bg: string
  brandKey?: string
  shape?: 'badge' | 'hazard' | 'plaque' | 'round' | 'code'
  deviceTag?: string
  code?: string
}

/** Стилизованные логотипы производителей — на белом фоне, узнаваемые по цвету и знаку */
const BRAND_STYLE: Record<string, { color: string; text: string; mark: string }> = {
  se: { color: '#0091D2', text: 'SYSTEME', mark: 'SE' },
  abb: { color: '#FF000F', text: 'ABB', mark: 'ABB' },
  hager: { color: '#1B1B1B', text: 'hager', mark: 'h' },
  legrand: { color: '#E4002B', text: 'legrand', mark: 'L' },
  iek: { color: '#E30613', text: 'IEK', mark: 'IEK' },
  dekraft: { color: '#E31E24', text: 'DEKraft', mark: 'DK' },
}

/** Знак бренда: компактный глиф + вордмарк в фирменном цвете */
function BrandMark({ brandKey }: { brandKey: string }) {
  const style = BRAND_STYLE[brandKey] ?? BRAND_STYLE.se!
  const color = style.color
  if (brandKey === 'abb') {
    return (
      <g>
        <text x={4} y={17} fill={color} fontSize={15} fontWeight={900} fontStyle="italic" fontFamily="Arial Black, Arial, sans-serif">
          ABB
        </text>
        <rect x={4} y={20} width={20} height={2.4} fill={color} />
      </g>
    )
  }
  if (brandKey === 'se') {
    return (
      <g>
        <circle cx={10} cy={13} r={8} fill="none" stroke={color} strokeWidth={2.4} />
        <path d="M6 13h8M10 9v8" stroke={color} strokeWidth={1.4} />
        <text x={22} y={12} fill={color} fontSize={7} fontWeight={800} fontFamily="Space Grotesk, sans-serif">
          SYSTEME
        </text>
        <text x={22} y={20} fill={color} fontSize={6} fontFamily="Space Grotesk, sans-serif" letterSpacing={0.6}>
          ELECTRIC
        </text>
      </g>
    )
  }
  if (brandKey === 'hager') {
    return (
      <g>
        <text x={4} y={18} fill={color} fontSize={15} fontWeight={700} fontFamily="Georgia, serif" letterSpacing={-0.5}>
          hager
        </text>
        <circle cx={30} cy={9} r={2.2} fill={color} />
      </g>
    )
  }
  return (
    <g>
      <rect x={3} y={4} width={12} height={12} rx={2} fill={color} />
      <text x={9} y={13.5} fill="#ffffff" fontSize={7.5} fontWeight={900} textAnchor="middle" fontFamily="Space Grotesk, sans-serif">
        {style.mark.slice(0, 3)}
      </text>
      <text x={18} y={14.5} fill={color} fontSize={11} fontWeight={800} fontFamily="Space Grotesk, sans-serif" letterSpacing={0.2}>
        {style.text}
      </text>
    </g>
  )
}

/** Бренд-шильд на белом фоне: узнаваемый логотип производителя */
function BrandStickerContent({ props }: { props: StickerContentProps }) {
  const key = props.brandKey ?? 'se'
  const style = BRAND_STYLE[key] ?? BRAND_STYLE.se!
  return (
    <g>
      <rect x={0} y={0} width={60} height={30} rx={4} fill="#ffffff" stroke="#d6dbe0" strokeWidth={1} />
      <rect x={0} y={0} width={4} height={30} rx={2} fill={style.color} />
      <g transform="translate(8, 0)">
        <BrandMark brandKey={key} />
      </g>
      {props.subtitle && (
        <text x={56} y={26} textAnchor="end" fill="#8a949d" fontSize={6} fontFamily="'SFMono-Regular', monospace">
          {props.subtitle.slice(0, 18)}
        </text>
      )}
    </g>
  )
}

/** Квадратный код аппарата: помещается на один модуль 1M, читается сканером */
function DeviceCodeContent({ props }: { props: StickerContentProps }) {
  const { code, title, deviceTag } = props
  const raw = code && code.length > 0 ? code : title
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const payload = code && code.length > 0 ? deviceCodeUrl(code, origin) : raw
  const qr = qrPath(payload, { moduleSize: 1, margin: 1 })
  const box = 28
  const qrBox = 20
  const qrScale = qr.size > 0 ? qrBox / qr.size : 1
  const tag = (deviceTag ?? title).slice(0, 6)
  return (
    <g>
      <rect x={0} y={0} width={box} height={box} rx={3} fill="#ffffff" stroke="#3e4752" strokeWidth={0.8} />
      <g transform={`translate(${(box - qrBox) / 2} 3) scale(${qrScale})`}>
        <path d={qr.d} fill="#0f1114" />
      </g>
      <text x={box / 2} y={box - 3.5} textAnchor="middle" fill="#0f1114" fontSize={5.4} fontWeight={800} fontFamily="'SFMono-Regular', monospace">
        {tag}
      </text>
    </g>
  )
}

/** Этикетка аппарата: обозначение, номинал и машиночитаемый код (Code128 + QR) */
function DeviceLabelContent({ props }: { props: StickerContentProps }) {
  const { title, subtitle, color, bg, code } = props
  const raw = code && code.length > 0 ? code : title
  let barcode: { bars: readonly { x: number; width: number }[]; width: number } | null = null
  try {
    barcode = code128(raw)
  } catch {
    barcode = null
  }
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const deepLink = code ? deviceCodeUrl(code, origin) : raw
  const qr = qrPath(deepLink, { moduleSize: 1, margin: 1 })
  const qrBox = 46
  const qrScale = qr.size > 0 ? qrBox / qr.size : 1
  const stripX = 12
  const stripY = 48
  const stripW = 176
  const stripH = 14
  const scaleX = barcode !== null && barcode.width > 0 ? stripW / barcode.width : 0
  const ink = '#0f1114'

  return (
    <g>
      <rect x={0} y={0} width={200} height={72} rx={5} fill={bg} stroke={color} strokeWidth={1.4} />
      <rect x={1} y={1} width={5} height={70} rx={2} fill={color} />
      <text x={14} y={24} fill="#EDF0F3" fontSize={20} fontWeight={800} fontFamily="'SFMono-Regular', ui-monospace, monospace">
        {title.slice(0, 14)}
      </text>
      {subtitle && (
        <text x={14} y={38} fill="#9BA4AE" fontSize={9} fontFamily="'SFMono-Regular', ui-monospace, monospace">
          {subtitle.slice(0, 22)}
        </text>
      )}
      <g transform={`translate(${200 - 8 - qrBox} 8) scale(${qrScale})`}>
        <path d={qr.d} fill="#EDF0F3" />
      </g>
      {barcode !== null && (
        <g>
          {barcode.bars.map((bar, index) => (
            <rect
              key={index}
              x={stripX + bar.x * scaleX}
              y={stripY}
              width={Math.max(0.6, bar.width * scaleX)}
              height={stripH}
              fill="#EDF0F3"
            />
          ))}
        </g>
      )}
      <text x={200 / 2} y={69} textAnchor="middle" fill={color} fontSize={7.5} fontFamily="'SFMono-Regular', ui-monospace, monospace" letterSpacing={0.5}>
        {raw.slice(0, 34)}
      </text>
      <rect x={1} y={1} width={198} height={70} rx={4.5} fill="none" stroke={ink} strokeOpacity={0.18} strokeWidth={0.7} />
    </g>
  )
}

/** SVG-содержимое стикера: бренд-шильд, потребительская плашка, спецзнак, этикетка аппарата */
export function StickerSvgContent(props: StickerContentProps | { sticker: StickerContentProps }) {
  const sticker: StickerContentProps = 'sticker' in props ? props.sticker : props
  const { category, title, subtitle, icon, color, bg, shape } = sticker
  if (shape === 'code' || category === 'code') {
    return <DeviceCodeContent props={sticker} />
  }
  if (category === 'label') {
    return <DeviceLabelContent props={sticker} />
  }
  if (category === 'brand') {
    return <BrandStickerContent props={sticker} />
  }

  if (shape === 'hazard') {
    return (
      <g>
        <rect x={0} y={0} width={98} height={34} rx={4} fill="#1F1B0B" stroke="#FACC15" strokeWidth={1.3} />
        <polygon points="17,5 29,28 5,28" fill="#FACC15" stroke="#111418" strokeWidth={1} strokeLinejoin="round" />
        <path d="M18 12l-3.5 6h3l-1 5 4-6.5h-3l.5-4.5z" fill="#111418" />
        <text x={35} y={15} fill="#FACC15" fontSize={9} fontWeight={800} fontFamily="JetBrains Mono, monospace">
          {title.slice(0, 12)}
        </text>
        {subtitle && (
          <text x={35} y={26} fill="#FDE047" fontSize={7.5} fontWeight={600} fontFamily="JetBrains Mono, monospace">
            {subtitle.slice(0, 12)}
          </text>
        )}
      </g>
    )
  }

  if (shape === 'round') {
    return (
      <g>
        <circle cx={22} cy={22} r={21} fill={bg} stroke={color} strokeWidth={1.6} />
        <circle cx={22} cy={22} r={17} fill="none" stroke={color} strokeWidth={0.7} strokeDasharray="2 2" />
        <g transform="translate(11, 5)">
          <StickerIconPaths icon={icon} color={color} />
        </g>
        <text x={22} y={33} textAnchor="middle" fill="#EDF0F3" fontSize={5.8} fontWeight={800} fontFamily="JetBrains Mono, monospace">
          {title.slice(0, 9)}
        </text>
      </g>
    )
  }

  return (
    <g>
      <rect x={0} y={0} width={104} height={30} rx={4} fill={bg} stroke={color} strokeWidth={1.2} />
      <rect x={1} y={1} width={4} height={28} rx={1.5} fill={color} />
      <g transform="translate(7, 4)">
        <StickerIconPaths icon={icon} color={color} />
      </g>
      <text x={30} y={13.5} fill="#EDF0F3" fontSize={9} fontWeight={700} fontFamily="Manrope, sans-serif">
        {title.slice(0, 13)}
      </text>
      {subtitle && (
        <text x={30} y={23.5} fill="#9BA4AE" fontSize={7.2} fontFamily="JetBrains Mono, monospace">
          {subtitle.slice(0, 15)}
        </text>
      )}
    </g>
  )
}
