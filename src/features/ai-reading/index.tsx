import { useEffect, useRef, useState } from 'react'
import { getRouteApi } from '@tanstack/react-router'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleDot,
  CircleX,
  Contrast,
  Eye,
  EyeOff,
  History,
  ImagePlus,
  Lightbulb,
  LoaderCircle,
  Maximize,
  PartyPopper,
  PenLine,
  RotateCcw,
  ScanSearch,
  ShieldAlert,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAuthStore } from '@/stores/auth-store'
import { canViewClassData } from '@/lib/permissions'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { DefaultHeader } from '@/components/layout/default-header'
import { Main } from '@/components/layout/main'
import {
  useAiReadings,
  useAiSamples,
  useCreateReading,
  useSetAgreement,
} from './api'
import { CaseTraining } from './case-training'
import {
  EngineStatus,
  FittedImage,
  ModeSwitch,
  PageTitle,
  Section,
  Thumb,
  ToolButton,
  WORKSPACE_H,
  type Annotation,
} from './components/workspace'
import {
  agreements,
  type Agreement,
  type AiReading as Reading,
  type AiResult,
} from './data/samples'

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024
const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif'
const PAGE_SIZE = 20

const route = getRouteApi('/_authenticated/ai-reading/')

const agreementStyle: Record<
  Agreement,
  { icon: LucideIcon; text: string; active: string }
> = {
  一致: {
    icon: CircleCheck,
    text: 'text-emerald-600',
    active:
      'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  },
  部分一致: {
    icon: CircleDot,
    text: 'text-amber-600',
    active:
      'border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  },
  不一致: {
    icon: CircleX,
    text: 'text-rose-600',
    active:
      'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  },
}

const dateFmt = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

const OPINION_PLACEHOLDER = `请先独立读片，再查看 AI 结果。例如：
超声所见：肝右叶见一高回声结节，边界清楚，内部呈网格状…
初步诊断：考虑肝血管瘤，需与肝细胞癌鉴别`

export function AiReading() {
  const { mode } = route.useSearch()
  return (
    <>
      <DefaultHeader />
      <Main className='space-y-4'>
        {mode === 'case' ? <CaseTraining /> : <SingleReading />}
      </Main>
    </>
  )
}

/** 单图判读：先独立读片写下判读意见，再与 AI 结果对照、自评 */
function SingleReading() {
  const { data: meta } = useAiSamples()
  const samples = meta?.samples ?? []
  const modalities = meta?.modalities ?? []

  // undefined：尚未选择，默认第一个示例；null：已切换为上传图片
  const [pickedSampleId, setPickedSampleId] = useState<string | null>()
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [uploadModality, setUploadModality] = useState<string>()
  const [opinion, setOpinion] = useState('')
  const [reading, setReading] = useState<Reading | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  // 查看器工具
  const [showBoxes, setShowBoxes] = useState(true)
  const [invert, setInvert] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const opinionRef = useRef<HTMLTextAreaElement>(null)
  const viewerRef = useRef<HTMLDivElement>(null)

  const create = useCreateReading()
  const agree = useSetAgreement()

  const sampleId =
    pickedSampleId === undefined ? samples[0]?.id : pickedSampleId
  const sample = samples.find((s) => s.id === sampleId)
  const modality = sample?.modality ?? uploadModality ?? modalities[0] ?? ''
  const imageName = sample?.name ?? file?.name ?? '本地影像'

  // 释放上传图片的 object URL
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const resetReading = () => {
    setReading(null)
    setShowBoxes(true)
  }
  // 换影像：判读意见针对的是上一张，一并清空
  const startNew = () => {
    resetReading()
    setOpinion('')
  }

  const pickSample = (id: string) => {
    if (id === sampleId) return
    startNew()
    setFile(null)
    setPreviewUrl(null)
    setPickedSampleId(id)
  }

  const onUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (!ACCEPT.split(',').includes(f.type)) {
      toast.error('仅支持 PNG、JPEG、WebP、GIF 图片。')
      return
    }
    if (f.size > MAX_UPLOAD_BYTES) {
      toast.error('图片不能超过 8MB。')
      return
    }
    startNew()
    setPickedSampleId(null)
    setFile(f)
    setPreviewUrl(URL.createObjectURL(f))
  }

  const opinionReady = opinion.trim().length >= 2
  const hasImage = !!sample || !!file
  const canAnalyze = hasImage && opinionReady && !create.isPending

  const analyze = () =>
    create.mutate(
      {
        sampleId: sample?.id,
        file: sample ? undefined : (file ?? undefined),
        modality,
        opinion: opinion.trim(),
      },
      {
        onSuccess: (r) => {
          setReading(r)
          setShowBoxes(true)
        },
      }
    )

  const setAgreement = (agreement: Agreement) => {
    if (!reading) return
    agree.mutate(
      { id: reading.id, agreement },
      { onSuccess: (r) => setReading(r) }
    )
  }

  // 下一张示例影像（循环）；当前是上传图片时从第一张开始
  const nextSample = samples.length
    ? samples[sample ? (samples.indexOf(sample) + 1) % samples.length : 0]
    : undefined
  const goNext = () => {
    if (!nextSample) {
      fileRef.current?.click()
      return
    }
    pickSample(nextSample.id)
    requestAnimationFrame(() => opinionRef.current?.focus())
  }
  // 修改判读意见后对同一张影像重新判读（保留原意见，方便在此基础上修改）
  const retry = () => {
    resetReading()
    requestAnimationFrame(() => opinionRef.current?.focus())
  }

  const fullscreen = () => {
    const el = viewerRef.current
    if (!el) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void el.requestFullscreen?.()
  }

  const result = create.isPending ? null : (reading?.result ?? null)
  const engineModel = meta?.engine.mode === 'model' ? meta.engine.model : null
  const boxCount = result?.findings.filter((f) => f.box).length ?? 0
  // 编号与「异常发现」列表一致；没有定位框的所见不画框
  const annotations: Annotation[] =
    showBoxes && result
      ? result.findings.flatMap((f, i) =>
          f.box
            ? [
                {
                  index: i,
                  tag: `${(f.confidence * 100).toFixed(0)}%`,
                  box: f.box,
                },
              ]
            : []
        )
      : []
  // 当前步骤：1 独立判读 → 2 AI 判读 → 3 对照自评（自评后全部完成）
  const step = !reading || create.isPending ? (create.isPending ? 2 : 1) : 3
  const done = !!reading?.agreement && !create.isPending

  return (
    <>
      {/* ===== 标题栏：模式切换 + 判读引擎 + 判读记录（流程步骤在查看器工具栏中间） ===== */}
      <div className='flex flex-wrap items-center gap-x-6 gap-y-3'>
        <PageTitle subtitle='先独立读片写下判读意见，再与 AI 结果对照' />
        <ModeSwitch />

        <div className='ms-auto flex items-center gap-2'>
          {meta && <EngineStatus model={engineModel} />}
          <Button variant='outline' onClick={() => setShowHistory(true)}>
            <History />
            判读记录
          </Button>
        </div>
      </div>

      <div
        className={cn(
          'grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_440px]',
          WORKSPACE_H
        )}
      >
        {/* ===== 影像查看器 ===== */}
        <Card className='min-h-0 gap-0 overflow-hidden border-zinc-800 bg-zinc-950 py-0 text-zinc-100 lg:flex lg:flex-col'>
          {/* 工具栏三段：影像名称 | 流程步骤（居中）| 查看工具 */}
          <div className='grid min-h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-white/10 px-3 py-2'>
            <div className='flex min-w-0 items-center gap-2'>
              <Badge className='shrink-0 border-0 bg-white/10 text-zinc-100'>
                {modality || '—'}
              </Badge>
              <span className='truncate text-sm font-medium'>{imageName}</span>
              {!sample && file && (
                <Select value={modality} onValueChange={setUploadModality}>
                  <SelectTrigger
                    size='sm'
                    className='h-7 w-32 border-white/15 bg-white/5 text-xs text-zinc-100'
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {modalities.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <Stepper step={step} done={done} />
            <div className='flex items-center justify-end gap-1'>
              <ToolButton
                label={showBoxes ? '隐藏 AI 标注' : '显示 AI 标注'}
                active={showBoxes && boxCount > 0}
                disabled={boxCount === 0}
                onClick={() => setShowBoxes((v) => !v)}
              >
                {showBoxes ? <Eye /> : <EyeOff />}
              </ToolButton>
              <ToolButton
                label='反色'
                active={invert}
                onClick={() => setInvert((v) => !v)}
              >
                <Contrast />
              </ToolButton>
              <ToolButton label='全屏查看' onClick={fullscreen}>
                <Maximize />
              </ToolButton>
            </div>
          </div>

          {/* 影像 */}
          <div
            ref={viewerRef}
            className='relative flex h-[55vh] min-h-0 bg-black lg:h-auto lg:flex-1'
          >
            <FittedImage
              url={sample ? sample.imageUrl : previewUrl}
              label={imageName}
              annotations={annotations}
              scanning={create.isPending}
              invert={invert}
            />
            {/* 四角信息（与常见阅片软件一致） */}
            <div className='pointer-events-none absolute inset-x-3 top-2 flex justify-between text-[11px] leading-relaxed text-zinc-300/90 tabular-nums'>
              <span>
                {modality}
                <br />
                {sample ? `示例 ${sample.id}` : '本地上传'}
              </span>
              <span className='text-end'>
                {invert ? '反色' : '常规'}
                <br />
                {engineModel ? 'AI 模型' : '演示模式'}
              </span>
            </div>
            <div className='pointer-events-none absolute inset-x-3 bottom-2 flex justify-between text-[11px] text-zinc-300/90'>
              <span>
                {result
                  ? `AI 标注 ${boxCount} 处${showBoxes ? '' : '（已隐藏）'}`
                  : ''}
              </span>
              <span>仅供教学</span>
            </div>
          </div>

          {/* 影像选择：示例缩略图 + 上传 */}
          <div className='flex shrink-0 gap-2 overflow-x-auto border-t border-white/10 p-2.5'>
            {samples.map((s) => (
              <Thumb
                key={s.id}
                active={s.id === sampleId}
                url={s.imageUrl}
                title={shortName(s.name)}
                subtitle={s.modality}
                onClick={() => pickSample(s.id)}
              />
            ))}
            {file && previewUrl && (
              <Thumb
                active={!sample}
                url={previewUrl}
                title={file.name}
                subtitle='本地上传'
                onClick={() => {
                  if (sample) startNew()
                  setPickedSampleId(null)
                }}
              />
            )}
            <button
              type='button'
              onClick={() => fileRef.current?.click()}
              className='flex h-[72px] w-32 shrink-0 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-white/25 text-xs text-zinc-300 transition hover:border-white/50 hover:bg-white/5'
            >
              <ImagePlus className='size-5' />
              上传影像
              <span className='text-[10px] text-zinc-500'>PNG / JPG ≤ 8MB</span>
            </button>
            <input
              ref={fileRef}
              type='file'
              accept={ACCEPT}
              className='hidden'
              onChange={onUpload}
            />
          </div>
        </Card>

        {/* ===== 判读面板：① 判读意见 → ② AI 结果 → ③ 自评 ===== */}
        <Card className='min-h-0 gap-0 overflow-hidden py-0 lg:flex lg:flex-col'>
          <Section
            icon={PenLine}
            title='我的判读意见'
            className='shrink-0'
            extra={
              <span className='text-xs text-muted-foreground tabular-nums'>
                {opinion.length}/2000
              </span>
            }
          >
            <Textarea
              id='opinion'
              ref={opinionRef}
              rows={reading ? 2 : 5}
              maxLength={2000}
              placeholder={OPINION_PLACEHOLDER}
              // 出结果后收窄，把空间留给结果区
              className={cn(
                'resize-none text-sm leading-relaxed transition-[min-height]',
                reading ? 'min-h-16' : 'min-h-28'
              )}
              value={opinion}
              onChange={(e) => setOpinion(e.target.value)}
              // Enter 发起判读，Shift+Enter 换行；输入法选词时的回车不触发
              onKeyDown={(e) => {
                if (
                  e.key !== 'Enter' ||
                  e.shiftKey ||
                  e.nativeEvent.isComposing
                )
                  return
                e.preventDefault()
                if (canAnalyze) analyze()
              }}
            />
            <Button
              size='lg'
              className='w-full'
              disabled={!canAnalyze}
              onClick={analyze}
            >
              {create.isPending ? (
                <LoaderCircle className='animate-spin' />
              ) : (
                <Sparkles />
              )}
              {create.isPending
                ? 'AI 判读中…'
                : reading
                  ? '重新判读'
                  : '开始 AI 判读'}
            </Button>
            <p className='text-center text-xs text-muted-foreground'>
              {opinionReady
                ? 'Enter 提交 · Shift + Enter 换行；判读意见与自评会计入学情统计'
                : '写下判读意见后才能查看 AI 结果'}
            </p>
          </Section>

          <div className='min-h-0 flex-1 overflow-y-auto border-t'>
            <Section
              icon={ScanSearch}
              title='AI 判读结果'
              extra={
                reading &&
                !create.isPending &&
                (reading.isDemo ? (
                  <Badge
                    variant='outline'
                    className='border-amber-500 text-amber-600'
                  >
                    演示结果
                  </Badge>
                ) : (
                  <span className='text-xs text-muted-foreground tabular-nums'>
                    耗时 {(reading.result.elapsedMs / 1000).toFixed(1)} 秒
                  </span>
                ))
              }
            >
              {create.isPending ? (
                <ResultLoading />
              ) : !result ? (
                <ResultEmpty />
              ) : (
                <ResultView result={result} />
              )}
            </Section>
          </div>

          {reading && result && (
            <Section
              icon={CircleCheck}
              title='对照自评：我的判读与 AI 结论'
              className='shrink-0 border-t bg-muted/30'
            >
              <div className='grid grid-cols-3 gap-2'>
                {agreements.map((a) => {
                  const st = agreementStyle[a]
                  const on = reading.agreement === a
                  return (
                    <button
                      key={a}
                      type='button'
                      aria-pressed={on}
                      disabled={agree.isPending}
                      onClick={() => setAgreement(a)}
                      className={cn(
                        'flex flex-col items-center gap-1 rounded-lg border bg-background py-2 text-sm font-medium transition hover:bg-accent disabled:opacity-60',
                        on && st.active
                      )}
                    >
                      <st.icon className={cn('size-5', !on && st.text)} />
                      {a}
                    </button>
                  )
                })}
              </div>
              {reading.agreement && (
                <Completed
                  agreement={reading.agreement}
                  nextName={nextSample ? shortName(nextSample.name) : null}
                  onNext={goNext}
                  onRetry={retry}
                />
              )}
            </Section>
          )}

          <p className='flex shrink-0 items-center gap-1.5 border-t px-4 py-2 text-[11px] text-muted-foreground'>
            <ShieldAlert className='size-3.5 shrink-0' />
            {engineModel
              ? 'AI 结果可能有误，仅供教学参考，不可用于临床诊断。'
              : '当前未启用 AI 模型，判读结果为演示数据，不可用于临床诊断。'}
          </p>
        </Card>
      </div>

      <HistorySheet open={showHistory} onOpenChange={setShowHistory} />
    </>
  )
}

/* ===================== 流程步骤 ===================== */

const STEPS = ['独立判读', 'AI 判读', '对照自评']

/** 流程步骤（位于深色查看器工具栏中间）：已完成为绿色打勾，当前为白色圆环，未到为灰色；窄屏只显示圆点 */
function Stepper({ step, done }: { step: number; done: boolean }) {
  return (
    <ol
      className='flex shrink-0 items-center gap-2 text-xs'
      aria-label='判读流程'
    >
      {STEPS.map((label, i) => {
        const n = i + 1
        const finished = n < step || done
        const current = n === step && !done
        return (
          <li
            key={label}
            className='flex items-center gap-2'
            aria-current={current ? 'step' : undefined}
          >
            {i > 0 && (
              <span
                aria-hidden
                className={cn(
                  'h-0.5 w-4 rounded-full xl:w-6',
                  finished || current ? 'bg-white/40' : 'bg-zinc-700'
                )}
              />
            )}
            <span
              className={cn(
                'flex size-6 items-center justify-center rounded-full border-2 text-[11px] font-semibold transition-colors',
                finished
                  ? 'border-emerald-500 bg-emerald-500 text-white'
                  : current
                    ? 'border-white text-white ring-[3px] ring-white/25'
                    : 'border-zinc-600 text-zinc-500'
              )}
            >
              {finished ? <Check className='size-3.5' strokeWidth={3} /> : n}
            </span>
            <span
              className={cn(
                'hidden whitespace-nowrap xl:inline',
                finished || current
                  ? 'font-medium text-zinc-100'
                  : 'text-zinc-500'
              )}
            >
              {label}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/* ===================== 判读面板 ===================== */

/** 「胸部 CT · 肺结节」→「肺结节」 */
function shortName(name: string) {
  return name.split(' · ')[1] ?? name
}

/** 自评后：确认已保存，并给出下一步 */
function Completed({
  agreement,
  nextName,
  onNext,
  onRetry,
}: {
  agreement: Agreement
  nextName: string | null
  onNext: () => void
  onRetry: () => void
}) {
  const matched = agreement === '一致'
  return (
    <div className='animate-in space-y-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 duration-300 fade-in-0 slide-in-from-bottom-1'>
      <div className='flex items-start gap-2 text-sm'>
        <PartyPopper className='mt-0.5 size-4 shrink-0 text-emerald-600' />
        <div className='space-y-0.5'>
          <p className='font-medium'>
            本次判读已完成并保存
            <span className='ms-1 font-normal text-muted-foreground'>
              （可在「判读记录」中回看）
            </span>
          </p>
          <p className='text-xs text-muted-foreground'>
            {matched
              ? '你的判读与 AI 结论一致，继续挑战下一张影像吧。'
              : '建议对照影像上的 AI 标注重新观察，修改判读意见后再判读一次。'}
          </p>
        </div>
      </div>
      <div className='flex gap-2'>
        {!matched && (
          <Button variant='outline' onClick={onRetry}>
            <RotateCcw />
            修改后重判
          </Button>
        )}
        <Button className='flex-1' onClick={onNext}>
          {nextName ? `下一张：${nextName}` : '上传新影像'}
          <ArrowRight />
        </Button>
      </div>
    </div>
  )
}

function ResultEmpty() {
  const tips = [
    { icon: PenLine, text: '独立观察影像，写下所见与初步诊断' },
    { icon: Sparkles, text: '点击「开始 AI 判读」，查看 AI 标注与提示意见' },
    { icon: CircleCheck, text: '对照两者，自评与 AI 结论的一致程度' },
  ]
  return (
    <div className='flex flex-col items-center gap-4 py-6 text-center'>
      <span className='flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary'>
        <ScanSearch className='size-7' />
      </span>
      <div>
        <p className='font-medium'>等待判读</p>
        <p className='text-sm text-muted-foreground'>
          AI 结果会在提交判读意见后显示
        </p>
      </div>
      <ol className='w-full space-y-2 text-start'>
        {tips.map((t, i) => (
          <li
            key={t.text}
            className='flex items-center gap-3 rounded-lg border bg-muted/30 px-3 py-2.5 text-sm'
          >
            <span className='flex size-6 shrink-0 items-center justify-center rounded-full bg-background text-xs font-semibold text-primary shadow-sm'>
              {i + 1}
            </span>
            <span className='text-muted-foreground'>{t.text}</span>
            <t.icon className='ms-auto size-4 shrink-0 text-muted-foreground/60' />
          </li>
        ))}
      </ol>
    </div>
  )
}

function ResultLoading() {
  return (
    <div className='space-y-4'>
      <p className='flex items-center gap-2 text-sm text-muted-foreground'>
        <LoaderCircle className='size-4 animate-spin text-primary' />
        AI 正在分析影像，通常需要 5～30 秒…
      </p>
      {[0, 1, 2].map((i) => (
        <div key={i} className='space-y-2'>
          <Skeleton className='h-4 w-3/4' />
          <Skeleton className='h-1.5 w-full' />
        </div>
      ))}
      <Skeleton className='h-20 w-full' />
    </div>
  )
}

function confidenceTone(c: number) {
  return c >= 0.85
    ? { bar: 'bg-rose-500', pill: 'bg-rose-500/10 text-rose-600' }
    : c >= 0.7
      ? { bar: 'bg-amber-500', pill: 'bg-amber-500/10 text-amber-600' }
      : { bar: 'bg-sky-500', pill: 'bg-sky-500/10 text-sky-600' }
}

function ResultView({ result }: { result: AiResult }) {
  return (
    <div className='space-y-5'>
      <div className='space-y-2'>
        <h3 className='text-xs font-medium tracking-wide text-muted-foreground'>
          异常发现 · {result.findings.length} 处
        </h3>
        {result.findings.length === 0 && (
          <p className='rounded-lg border bg-muted/30 p-3 text-sm'>
            未发现明确异常。
          </p>
        )}
        {result.findings.map((f, i) => {
          const tone = confidenceTone(f.confidence)
          return (
            <div
              key={`${i}-${f.label}`}
              className='space-y-2 rounded-lg border p-3'
            >
              <div className='flex items-start gap-2.5 text-sm'>
                <span className='flex size-5 shrink-0 items-center justify-center rounded bg-rose-500 text-[11px] font-semibold text-white'>
                  {i + 1}
                </span>
                <span className='flex-1 leading-snug'>{f.label}</span>
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
                    tone.pill
                  )}
                >
                  置信度 {(f.confidence * 100).toFixed(0)}%
                </span>
              </div>
              <div className='h-1 overflow-hidden rounded-full bg-muted'>
                <div
                  className={cn('h-full rounded-full', tone.bar)}
                  style={{ width: `${f.confidence * 100}%` }}
                />
              </div>
            </div>
          )
        })}
      </div>

      <div className='space-y-2'>
        <h3 className='text-xs font-medium tracking-wide text-muted-foreground'>
          提示意见
        </h3>
        <p className='rounded-lg border-s-4 border-primary bg-primary/5 p-3 text-sm leading-relaxed'>
          {result.impression}
        </p>
      </div>

      {result.suggestions.length > 0 && (
        <div className='space-y-2'>
          <h3 className='text-xs font-medium tracking-wide text-muted-foreground'>
            学习建议
          </h3>
          <ul className='space-y-1.5 text-sm leading-relaxed'>
            {result.suggestions.map((s) => (
              <li key={s} className='flex gap-2'>
                <Lightbulb className='mt-0.5 size-4 shrink-0 text-amber-500' />
                {s}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/* ===================== 判读记录 ===================== */

function HistorySheet({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const role = useAuthStore((s) => s.auth.user?.role)
  // 教师 / 管理员看到全部学生的记录，需显示学生姓名
  const showStudent = canViewClassData(role)
  const [page, setPage] = useState(1)
  const records = useAiReadings(page, PAGE_SIZE)
  const total = records.data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const items = records.data?.items ?? []

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className='w-full gap-0 sm:max-w-md'>
        <SheetHeader className='border-b'>
          <SheetTitle className='flex items-center gap-2'>
            <History className='size-4' />
            判读记录
          </SheetTitle>
          <SheetDescription>
            {showStudent ? '全部用户' : '我'}的 AI 判读记录，共 {total} 条
          </SheetDescription>
        </SheetHeader>

        <div className='min-h-0 flex-1 space-y-2 overflow-y-auto p-4'>
          {items.map((r) => {
            const st = r.agreement ? agreementStyle[r.agreement] : null
            return (
              <div key={r.id} className='flex gap-3 rounded-lg border p-2.5'>
                <div className='size-16 shrink-0 overflow-hidden rounded-md bg-black'>
                  {r.imageUrl && (
                    <img
                      src={r.imageUrl}
                      alt=''
                      className='size-full object-cover'
                    />
                  )}
                </div>
                <div className='min-w-0 flex-1 space-y-1'>
                  <div className='flex items-center justify-between gap-2 text-sm'>
                    <span className='truncate font-medium'>
                      {showStudent && r.student ? `${r.student} · ` : ''}
                      {r.sample}
                    </span>
                    <span className='shrink-0 text-xs text-muted-foreground tabular-nums'>
                      {dateFmt.format(new Date(r.createdAt))}
                    </span>
                  </div>
                  <p
                    className='line-clamp-2 text-xs leading-relaxed text-muted-foreground'
                    title={r.result.impression}
                  >
                    {r.isDemo && (
                      <Badge
                        variant='outline'
                        className='me-1 px-1 py-0 text-[10px]'
                      >
                        演示
                      </Badge>
                    )}
                    {r.result.impression}
                  </p>
                  <p
                    className={cn(
                      'flex items-center gap-1 text-xs',
                      st ? st.text : 'text-muted-foreground'
                    )}
                  >
                    {st && <st.icon className='size-3.5' />}
                    {r.agreement ?? '未自评'}
                  </p>
                </div>
              </div>
            )
          })}
          {records.data && items.length === 0 && (
            <p className='py-16 text-center text-sm text-muted-foreground'>
              还没有判读记录。
            </p>
          )}
        </div>

        {totalPages > 1 && (
          <div className='flex shrink-0 items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground'>
            <span>
              第 {page} / {totalPages} 页
            </span>
            <div className='flex gap-1'>
              <Button
                size='icon'
                variant='outline'
                className='size-7'
                aria-label='上一页'
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                <ChevronLeft />
              </Button>
              <Button
                size='icon'
                variant='outline'
                className='size-7'
                aria-label='下一页'
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
