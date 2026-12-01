/**
 * AI 影像判读的工作站组件：单图判读与病例训练共用（标题栏、阅片查看器、标注框、面板分区）。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { getRouteApi } from '@tanstack/react-router'
import { ScanEye, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { MedicalImagePlaceholder } from '@/components/medical-image-placeholder'

/**
 * 工作区占满一屏（减去顶栏、标题栏与边距），面板内各自滚动。
 * 须写成完整类名，Tailwind 才能扫描生成样式。
 */
export const WORKSPACE_H = 'lg:h-[calc(100svh-11.5rem)] lg:min-h-[600px]'

/* ===================== 标题栏 ===================== */

const route = getRouteApi('/_authenticated/ai-reading/')

export function PageTitle({ subtitle }: { subtitle: string }) {
  return (
    <div className='flex items-center gap-3'>
      <span className='flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm'>
        <ScanEye className='size-5' />
      </span>
      <div>
        <h1 className='text-lg leading-tight font-semibold'>AI 影像判读</h1>
        <p className='text-xs text-muted-foreground'>{subtitle}</p>
      </div>
    </div>
  )
}

/** 单图判读 / 病例训练切换（记录在地址栏 ?mode=case，刷新后保持） */
export function ModeSwitch() {
  const { mode = 'single' } = route.useSearch()
  const navigate = route.useNavigate()
  return (
    <Tabs
      value={mode}
      onValueChange={(v) =>
        navigate({ search: { mode: v === 'case' ? 'case' : undefined } })
      }
    >
      <TabsList>
        <TabsTrigger value='single'>单图判读</TabsTrigger>
        <TabsTrigger value='case'>病例训练</TabsTrigger>
      </TabsList>
    </Tabs>
  )
}

export function EngineStatus({ model }: { model: string | null }) {
  return (
    <span
      className={cn(
        'flex h-9 items-center gap-2 rounded-md border px-3 text-xs',
        model
          ? 'border-emerald-500/30 bg-emerald-500/5'
          : 'border-amber-500/40 bg-amber-500/5'
      )}
      title={model ? '已连接 AI 判读模型' : '未启用 AI 模型，结果为演示数据'}
    >
      <span className='relative flex size-2'>
        {model && (
          <span className='absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60' />
        )}
        <span
          className={cn(
            'relative inline-flex size-2 rounded-full',
            model ? 'bg-emerald-500' : 'bg-amber-500'
          )}
        />
      </span>
      <span className='text-muted-foreground'>
        {model ? '模型已连接' : '演示模式'}
      </span>
      {model && <span className='font-medium'>{model}</span>}
    </span>
  )
}

/* ===================== 面板 ===================== */

export function Section({
  icon: Icon,
  title,
  extra,
  className,
  children,
}: {
  icon: LucideIcon
  title: string
  extra?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section className={cn('space-y-3 p-4', className)}>
      <div className='flex items-center justify-between gap-2'>
        <h2 className='flex items-center gap-2 font-semibold'>
          <Icon className='size-4 text-primary' />
          {title}
        </h2>
        {extra}
      </div>
      {children}
    </section>
  )
}

/* ===================== 查看器 ===================== */

export function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type='button'
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex size-8 items-center justify-center rounded-md text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-4',
        active && 'bg-white/15 text-white'
      )}
    >
      {children}
    </button>
  )
}

export function Thumb({
  active,
  url,
  title,
  subtitle,
  onClick,
}: {
  active: boolean
  url: string | null
  title: string
  subtitle: string
  onClick: () => void
}) {
  return (
    <button
      type='button'
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'group relative h-[72px] w-36 shrink-0 overflow-hidden rounded-md border border-white/10 bg-zinc-900 text-start transition',
        active
          ? 'border-primary ring-2 ring-primary'
          : 'opacity-70 hover:opacity-100'
      )}
    >
      {url && (
        <img
          src={url}
          alt=''
          className='absolute inset-0 size-full object-cover transition-transform group-hover:scale-105'
        />
      )}
      <span className='absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-2 pt-4 pb-1.5'>
        <span className='block truncate text-xs font-medium text-white'>
          {title}
        </span>
        <span className='block truncate text-[10px] text-zinc-300'>
          {subtitle}
        </span>
      </span>
    </button>
  )
}

/** 图像上的标注框：编号与右侧列表一致，tag 为编号后的简短文字（置信度或标注名称） */
export type Annotation = {
  index: number
  tag: string
  box: { x: number; y: number; w: number; h: number }
}

/** 影像按所在区域等比缩放（尽量撑满），标注框叠加在图像上，单位为图像宽高百分比 */
export function FittedImage({
  url,
  label,
  annotations,
  scanning = false,
  invert = false,
}: {
  url: string | null
  label: string
  annotations: Annotation[]
  scanning?: boolean
  invert?: boolean
}) {
  const areaRef = useRef<HTMLDivElement>(null)
  const [area, setArea] = useState<{ w: number; h: number } | null>(null)
  // 记录图像原始尺寸时带上 url，切换图像后旧尺寸自动失效
  const [natural, setNatural] = useState<{
    url: string
    w: number
    h: number
  } | null>(null)

  useEffect(() => {
    const el = areaRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) =>
      setArea({ w: entry.contentRect.width, h: entry.contentRect.height })
    )
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const nat = natural && natural.url === url ? natural : null
  const scale = area && nat ? Math.min(area.w / nat.w, area.h / nat.h) : 0
  const size = scale
    ? { width: nat!.w * scale, height: nat!.h * scale }
    : undefined

  const overlay = (
    <>
      {scanning && <ScanOverlay />}
      <div className='pointer-events-none absolute inset-0'>
        {annotations.map((a) => (
          <LesionBox key={`${a.index}-${a.tag}`} {...a} />
        ))}
      </div>
    </>
  )

  return (
    <div
      ref={areaRef}
      // 上下留出四角信息文字的位置
      className='relative flex min-h-0 flex-1 items-center justify-center overflow-hidden py-9'
    >
      {url ? (
        <div className={cn('relative', !size && 'invisible')} style={size}>
          <img
            key={url}
            src={url}
            alt={label}
            className={cn(
              'block size-full transition-[filter]',
              invert && 'invert'
            )}
            onLoad={(e) =>
              setNatural({
                url,
                w: e.currentTarget.naturalWidth,
                h: e.currentTarget.naturalHeight,
              })
            }
          />
          {overlay}
        </div>
      ) : (
        <MedicalImagePlaceholder label={label} className='size-full'>
          {overlay}
        </MedicalImagePlaceholder>
      )}
    </div>
  )
}

/** 分析中：网格 + 上下往返的扫描光束 + 四角取景框 + 状态提示 */
function ScanOverlay() {
  return (
    <div
      className='pointer-events-none absolute inset-0 animate-in overflow-hidden duration-300 fade-in-0'
      aria-hidden
    >
      <div className='ai-scan-grid absolute inset-0 bg-cyan-500/5' />
      <div className='ai-scan-beam absolute inset-x-0 h-24 -translate-y-1/2 bg-[linear-gradient(to_bottom,transparent,rgb(34_211_238/0.22)_50%,transparent)]'>
        <div className='absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-cyan-300 shadow-[0_0_12px_2px_rgb(34_211_238/0.8)]' />
      </div>
      <Corners className='inset-3 border-cyan-300/90' size='size-6' />
      <div className='absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-cyan-300/40 bg-black/60 px-3 py-1 text-xs text-cyan-100 backdrop-blur-sm'>
        <span className='relative flex size-2'>
          <span className='absolute inline-flex size-full animate-ping rounded-full bg-cyan-300 opacity-75' />
          <span className='relative inline-flex size-2 rounded-full bg-cyan-300' />
        </span>
        AI 正在分析影像…
      </div>
    </div>
  )
}

/** 四角括号：定位到父元素 absolute 区域的四个角 */
function Corners({ className, size }: { className?: string; size: string }) {
  const base = cn('absolute', size)
  return (
    <div className={cn('absolute', className)}>
      <span
        className={cn(
          base,
          'top-0 left-0 rounded-tl-sm border-t-2 border-l-2 border-inherit'
        )}
      />
      <span
        className={cn(
          base,
          'top-0 right-0 rounded-tr-sm border-t-2 border-r-2 border-inherit'
        )}
      />
      <span
        className={cn(
          base,
          'bottom-0 left-0 rounded-bl-sm border-b-2 border-l-2 border-inherit'
        )}
      />
      <span
        className={cn(
          base,
          'right-0 bottom-0 rounded-br-sm border-r-2 border-b-2 border-inherit'
        )}
      />
    </div>
  )
}

/** 病灶标注：半透明填充 + 呼吸光晕 + 四角括号 + 标签（编号 · 简短文字，完整描述见右侧列表） */
function LesionBox({ index, tag, box }: Annotation) {
  // 靠近顶部时标签放到框下方，避免被裁掉
  const labelBelow = box.y < 8
  return (
    <div
      className='ai-box absolute'
      style={{
        left: `${box.x}%`,
        top: `${box.y}%`,
        width: `${box.w}%`,
        height: `${box.h}%`,
        animationDelay: `${index * 150}ms`,
      }}
    >
      <div className='ai-box-glow absolute inset-0 rounded-[3px] border border-rose-300/30 bg-rose-500/8' />
      <Corners
        className='-inset-0.5 border-rose-500 drop-shadow-[0_0_3px_rgb(244_63_94/0.9)]'
        size='size-4'
      />
      <span
        className={cn(
          'absolute -left-0.5 flex items-center gap-1 rounded-sm bg-rose-500/90 py-0.5 ps-0.5 pe-1.5 text-[10px] leading-none whitespace-nowrap text-white shadow-md backdrop-blur-sm',
          labelBelow ? 'top-full mt-1.5' : 'bottom-full mb-1.5'
        )}
      >
        <span className='flex size-3.5 shrink-0 items-center justify-center rounded-[2px] bg-white text-[9px] font-semibold text-rose-600'>
          {index + 1}
        </span>
        <span className='tabular-nums'>{tag}</span>
      </span>
    </div>
  )
}
