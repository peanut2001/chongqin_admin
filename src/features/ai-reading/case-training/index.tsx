import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpenCheck,
  BrainCircuit,
  Check,
  Columns3,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Contrast,
  Eye,
  EyeOff,
  FileText,
  Flag,
  LoaderCircle,
  Lock,
  ImageOff,
  Maximize,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PenLine,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react'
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
import { useSidebar } from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { CapybaraLoader } from '@/components/capybara-loader'
import { GoBackButton } from '@/components/go-back-button'
import { GradientTooltip } from '@/components/gradient-tooltip'
import { useAiSamples } from '../api'
import {
  EngineStatus,
  FittedImage,
  ModeSwitch,
  PageTitle,
  Thumb,
  ToolButton,
  WORKSPACE_H,
  type Annotation,
} from '../components/workspace'
import {
  useStartTraining,
  useSubmitAnswer,
  useTrainingAttempt,
  useTrainingCases,
} from './api'
import { CompareDialog } from './compare-dialog'
import { AnswerReview, VerdictBadge } from './feedback'
import { TrainingRecordsSheet } from './records-sheet'
import type { TrainingAttempt, TrainingCaseItem } from './types'

// 右侧点评区文字较多，随屏幕加宽
const GRID =
  'grid gap-4 lg:grid-cols-[minmax(0,1fr)_440px] xl:grid-cols-[minmax(0,1fr)_500px] 2xl:grid-cols-[minmax(0,1fr)_560px]'

/** 点评返回后，进度条停在 100% 的时长，再显示结果 */
const REVEAL_DELAY_MS = 600

/** 病例训练：按阶段给出临床资料与图像，学生每阶段先写思考，再看 AI 带教点评与参考答案 */
export function CaseTraining() {
  const { data: meta } = useAiSamples()
  const engineModel = meta?.engine.mode === 'model' ? meta.engine.model : null
  const cases = useTrainingCases()
  const items = cases.data ?? []
  const [pickedCaseId, setPickedCaseId] = useState<string>()
  const current = items.find((c) => c.id === pickedCaseId) ?? items[0]
  const [attemptId, setAttemptId] = useState<string | null>(null)
  const attemptQuery = useTrainingAttempt(attemptId)
  const attempt =
    attemptQuery.data && attemptQuery.data.case.id === current?.id
      ? attemptQuery.data
      : undefined
  const start = useStartTraining()
  const [showRecords, setShowRecords] = useState(false)
  useCollapseNav(!!attempt)

  const begin = (restart: boolean) => {
    if (!current) return
    start.mutate(
      { caseId: current.id, restart },
      { onSuccess: (a) => setAttemptId(a.id) }
    )
  }

  return (
    <>
      {/* ===== 标题栏 ===== */}
      <div className='flex flex-wrap items-center gap-x-6 gap-y-3'>
        {attempt && current ? (
          // 训练中：返回按钮（回到病例介绍）+ 病例标题
          <div className='flex max-w-xl min-w-0 items-center gap-4'>
            <GoBackButton
              onClick={() => setAttemptId(null)}
              label='返回病例介绍'
            />
            <div className='min-w-0'>
              <p className='truncate text-lg leading-tight font-semibold'>
                病例 {items.indexOf(current) + 1} · {attempt.case.title}
              </p>
              <p className='truncate text-xs text-muted-foreground'>
                {attempt.case.summary}
              </p>
            </div>
          </div>
        ) : (
          <PageTitle subtitle='结合临床资料与图像分阶段推理，AI 带教点评诊断思路' />
        )}
        <ModeSwitch />
        {items.length > 1 && (
          <Select
            value={current?.id}
            onValueChange={(id) => {
              setPickedCaseId(id)
              setAttemptId(null)
            }}
          >
            <SelectTrigger className='w-56'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {items.map((c, i) => (
                <SelectItem key={c.id} value={c.id}>
                  病例 {i + 1} · {c.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <div className='ms-auto flex items-center gap-2'>
          {meta && <EngineStatus model={engineModel} />}
          <Button variant='outline' onClick={() => setShowRecords(true)}>
            <ClipboardList />
            训练记录
          </Button>
        </div>
      </div>

      {cases.isLoading || (attemptId && attemptQuery.isLoading) ? (
        <div className={cn(GRID, WORKSPACE_H)}>
          <Skeleton className='h-[60vh] lg:h-full' />
          <Skeleton className='h-[40vh] lg:h-full' />
        </div>
      ) : !current ? (
        <Card className='items-center gap-2 py-16 text-center'>
          <Stethoscope className='size-8 text-muted-foreground' />
          <p className='font-medium'>暂无训练病例</p>
          <p className='text-sm text-muted-foreground'>
            病例由管理员通过 flask training import 导入。
          </p>
        </Card>
      ) : attempt ? (
        <TrainingWorkspace
          key={attempt.id}
          attempt={attempt}
          engineModel={engineModel}
          restarting={start.isPending}
          onRestart={() => begin(true)}
        />
      ) : (
        <CaseIntro
          item={current}
          index={items.indexOf(current)}
          pending={start.isPending}
          onStart={() => begin(false)}
          onRestart={() => begin(true)}
          onReview={() => setAttemptId(current.progress?.attemptId ?? null)}
        />
      )}

      <TrainingRecordsSheet open={showRecords} onOpenChange={setShowRecords} />
    </>
  )
}

/**
 * 进入训练工作区时收起左侧导航，给三栏腾出空间；离开工作区（返回介绍、切换模式、离开页面）时恢复。
 * 进入前导航本来就是收起的则不处理；手机上导航是抽屉，不处理。
 */
function useCollapseNav(active: boolean) {
  const { open, setOpen, isMobile } = useSidebar()
  // setOpen 依赖 open，每次开合都会换引用，不能放进依赖（否则收起 → 换引用 → 清理时展开 → 再收起，死循环）。
  // 用 ref 拿到最新的 open / setOpen；在 effect 中同步，避免渲染期间写 ref
  const latest = useRef({ open, setOpen })
  useEffect(() => {
    latest.current = { open, setOpen }
  })
  useEffect(() => {
    if (!active || isMobile || !latest.current.open) return
    const restore = () => latest.current.setOpen(true)
    latest.current.setOpen(false)
    // 导航开合状态记在 cookie 里；刷新或关闭页面时 React 清理不会执行，
    // 在 pagehide 时先写回展开，否则之后打开任何页面导航都是收起的
    window.addEventListener('pagehide', restore)
    return () => {
      window.removeEventListener('pagehide', restore)
      restore()
    }
  }, [active, isMobile])
}

/* ===================== 病例介绍 ===================== */

const FLOW: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: FileText,
    title: '阅读本阶段资料',
    text: '每个阶段只给出当时能获得的临床资料或图像，后续检查结果不会提前透露。',
  },
  {
    icon: PenLine,
    title: '写下自己的思考',
    text: '先独立给出初步考虑、超声所见、诊断与鉴别或下一步检查，再看点评。',
  },
  {
    icon: Sparkles,
    title: 'AI 带教点评',
    text: '指出已答到与遗漏的要点，并用追问引导你补全思路；未接入模型时按参考要点自动比对。',
  },
  {
    icon: BookOpenCheck,
    title: '对照参考，进入下一阶段',
    text: '查看参考答案与图像上的参考标注；全部完成后揭晓病理，复盘整个诊断过程。',
  },
]

function CaseIntro({
  item,
  index,
  pending,
  onStart,
  onRestart,
  onReview,
}: {
  item: TrainingCaseItem
  index: number
  pending: boolean
  onStart: () => void
  onRestart: () => void
  onReview: () => void
}) {
  const p = item.progress
  return (
    <div className={cn(GRID, 'lg:min-h-[600px]')}>
      <Card className='gap-5 p-6'>
        <div className='flex flex-wrap items-center gap-2'>
          {item.chapter && <Badge variant='secondary'>{item.chapter}</Badge>}
          <Badge variant='outline'>{item.difficulty}</Badge>
          <span className='text-xs text-muted-foreground'>{item.source}</span>
        </div>
        <div className='space-y-2'>
          <h2 className='text-xl font-semibold'>
            病例 {index + 1} · {item.title}
          </h2>
          <p className='leading-relaxed text-muted-foreground'>
            {item.summary}
          </p>
        </div>
        <div className='space-y-3'>
          <h3 className='text-sm font-medium'>
            训练阶段（共 {item.outline.length} 个，其中 {item.questionCount}{' '}
            个需要作答）
          </h3>
          <ol className='grid gap-2 sm:grid-cols-2'>
            {item.outline.map((s, i) => (
              <li
                key={s.title}
                className='flex items-center gap-3 rounded-lg border bg-muted/30 px-3 py-2.5 text-sm'
              >
                <span className='flex size-6 shrink-0 items-center justify-center rounded-full bg-background text-xs font-semibold text-primary shadow-sm'>
                  {i + 1}
                </span>
                {s.title}
                {s.hasQuestion ? (
                  <PenLine className='ms-auto size-4 text-muted-foreground/60' />
                ) : (
                  <Flag className='ms-auto size-4 text-muted-foreground/60' />
                )}
              </li>
            ))}
          </ol>
        </div>
      </Card>

      <Card className='gap-5 p-6'>
        <h3 className='flex items-center gap-2 font-semibold'>
          <BrainCircuit className='size-5 text-primary' />
          AI 辅助诊断思维训练怎么做
        </h3>
        <ol className='space-y-4'>
          {FLOW.map((f, i) => (
            <li key={f.title} className='flex gap-3'>
              <span className='flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary'>
                <f.icon className='size-4' />
              </span>
              <div className='space-y-0.5'>
                <p className='text-sm font-medium'>
                  {i + 1}. {f.title}
                </p>
                <p className='text-sm leading-relaxed text-muted-foreground'>
                  {f.text}
                </p>
              </div>
            </li>
          ))}
        </ol>
        <div className='mt-auto space-y-2'>
          {p && !p.finished && p.answered > 0 ? (
            <Button
              size='lg'
              className='w-full'
              disabled={pending}
              onClick={onStart}
            >
              <Play />
              继续训练（已完成 {p.answered}/{item.questionCount}）
            </Button>
          ) : p?.finished ? (
            <div className='grid grid-cols-2 gap-2'>
              <Button size='lg' variant='outline' onClick={onReview}>
                <BookOpenCheck />
                查看上次训练
              </Button>
              <Button size='lg' disabled={pending} onClick={onRestart}>
                <RotateCcw />
                重新训练
              </Button>
            </div>
          ) : (
            <Button
              size='lg'
              className='w-full'
              disabled={pending}
              onClick={onStart}
            >
              {pending ? <LoaderCircle className='animate-spin' /> : <Play />}
              开始训练
            </Button>
          )}
          <p className='text-center text-xs text-muted-foreground'>
            每阶段的思考与点评会保存在「训练记录」中，带教老师可查看
          </p>
        </div>
      </Card>
    </div>
  )
}

/* ===================== 训练工作区 ===================== */

function TrainingWorkspace({
  attempt,
  engineModel,
  restarting,
  onRestart,
}: {
  attempt: TrainingAttempt
  engineModel: string | null
  restarting: boolean
  onRestart: () => void
}) {
  const submit = useSubmitAnswer()
  const stages = attempt.stages
  // 默认停在最新解锁的阶段
  const [view, setView] = useState(stages.length - 1)
  const stage = stages[Math.min(view, stages.length - 1)]
  const answerOf = (i: number) => attempt.answers.find((a) => a.stage === i)
  const answer = answerOf(stage.index)
  const [drafts, setDrafts] = useState<Record<number, string>>({})
  const draft = drafts[stage.index] ?? ''
  // 中间查看器：截至当前阶段已解锁的全部图像（没有新图的阶段也能回看前面的图）
  const gallery = stages
    .slice(0, stage.index + 1)
    .flatMap((s) =>
      s.images.map((im) => ({ ...im, stage: s.index, stageTitle: s.title }))
    )
  // 所选图像（病例图片序号）带上阶段序号，换阶段后回到默认：本阶段第一张，本阶段没有图时为最近一张
  const [picked, setPicked] = useState({ stage: -1, image: 0 })
  const image =
    gallery.find(
      (g) => picked.stage === stage.index && g.index === picked.image
    ) ??
    gallery.find((g) => g.index === stage.images[0]?.index) ??
    gallery[gallery.length - 1]
  const [panels, setPanels] = usePanels()
  const [showRef, setShowRef] = useState(true)
  const [invert, setInvert] = useState(false)
  const viewerRef = useRef<HTMLDivElement>(null)
  // 点评已返回、进度条走到 100% 的短暂停留阶段
  const [revealing, setRevealing] = useState<number | null>(null)
  // 对照复盘弹窗对应的阶段（点评返回后自动打开）
  const [compareStage, setCompareStage] = useState<number | null>(null)
  // 正在等待点评（或刚返回、停留在 100%）的阶段
  const reviewing =
    (submit.isPending && submit.variables?.stage === stage.index) ||
    revealing === stage.index

  // 参考标注属于图像所在阶段，该阶段作答后才显示
  const owner = image ? answerOf(image.stage) : undefined
  const refAnnotations =
    owner && image
      ? owner.reference.annotations.filter((a) => a.image === image.index)
      : []
  const annotations: Annotation[] = showRef
    ? refAnnotations.map((a, i) => ({ index: i, tag: a.label, box: a.box }))
    : []

  const questionCount = attempt.case.outline.filter((s) => s.hasQuestion).length
  // 作答模板：本阶段输入框的示例去掉开头的「例如：」（标题栏魔法棒一键填入）
  const template = stage.placeholder.replace(/^例如[:：]\s*/, '')
  // 只填了模板、一字未改时不能提交（填入后误按回车会把空模板交上去）
  const untouched =
    !!template && draft.replace(/\s/g, '') === template.replace(/\s/g, '')
  const canSubmit =
    stage.question !== null &&
    !answer &&
    stage.index === attempt.nextStage &&
    draft.trim().length >= 2 &&
    !untouched &&
    !submit.isPending

  const doSubmit = () => {
    if (!canSubmit) return
    submit.mutate(
      { attemptId: attempt.id, stage: stage.index, answer: draft.trim() },
      {
        onSuccess: () => {
          setDrafts((d) => {
            const rest = { ...d }
            delete rest[stage.index]
            return rest
          })
          setRevealing(stage.index)
          setTimeout(() => {
            setRevealing(null)
            setCompareStage(stage.index)
          }, REVEAL_DELAY_MS)
        },
      }
    )
  }

  const answerRef = useRef<HTMLTextAreaElement>(null)
  const canFill =
    !!stage.question &&
    !answer &&
    !reviewing &&
    stage.index === attempt.nextStage &&
    !!template
  const fillHint = canFill
    ? '填入作答模板'
    : !stage.question
      ? '本阶段无需作答'
      : answer
        ? '本阶段已作答'
        : '请先完成前面的阶段'
  const fillTemplate = () => {
    if (!canFill) return
    // 已有内容时不覆盖，模板接在后面另起一行
    const head = draft.replace(/\s+$/, '')
    const next = head ? `${head}\n${template}` : template
    setDrafts((d) => ({ ...d, [stage.index]: next }))
    // 聚焦输入框并选中模板里第一个「……」，直接输入即可替换
    requestAnimationFrame(() => {
      const el = answerRef.current
      if (!el) return
      el.focus()
      const at = next.indexOf('……', next.length - template.length)
      if (at >= 0) el.setSelectionRange(at, at + 2)
      else el.setSelectionRange(next.length, next.length)
    })
  }

  const fullscreen = () => {
    const el = viewerRef.current
    if (!el) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void el.requestFullscreen?.()
  }

  return (
    <div
      className={cn('relative flex flex-col gap-4 lg:flex-row', WORKSPACE_H)}
    >
      {/* ===== 左：病例资料（可收起） ===== */}
      <SidePanel
        side='left'
        title='病例资料'
        icon={FileText}
        open={panels.left}
        onOpenChange={(left) => setPanels({ ...panels, left })}
        className='lg:w-72 2xl:w-80'
      >
        <div className='min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4'>
          <div className='space-y-2'>
            <p className='font-semibold'>
              阶段 {stage.index + 1} · {stage.title}
            </p>
            {stage.goal && (
              <p className='rounded-md bg-primary/5 px-3 py-2 text-xs leading-relaxed text-primary'>
                本阶段目标：{stage.goal}
              </p>
            )}
          </div>
          {stage.materials.map((m) => (
            <div key={m.title} className='space-y-1'>
              <p className='text-sm font-medium'>{m.title}</p>
              <p className='text-sm leading-relaxed whitespace-pre-line text-muted-foreground'>
                {m.body}
              </p>
            </div>
          ))}
        </div>
      </SidePanel>

      {/* ===== 中：图像 ===== */}
      {/* 不裁剪溢出：步骤条的悬浮提示会伸出卡片顶部 */}
      <Card className='min-h-0 min-w-0 flex-1 gap-0 border-zinc-800 bg-zinc-950 py-0 text-zinc-100 lg:flex lg:flex-col'>
        {/* 工具栏三段：图像说明 | 阶段进度（居中）| 查看工具 */}
        <div className='grid min-h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-white/10 px-3 py-2'>
          <div className='flex min-w-0 items-center gap-2'>
            {image && (
              <>
                <Badge className='shrink-0 border-0 bg-white/10 text-zinc-100'>
                  图 {image.index}
                </Badge>
                <span className='min-w-0 truncate text-sm'>
                  {image.caption}
                </span>
              </>
            )}
          </div>
          <StageStepper
            attempt={attempt}
            selected={stage.index}
            onSelect={setView}
          />
          <div className='flex items-center justify-end gap-1'>
            {image && (
              <>
                <ToolButton
                  label={showRef ? '隐藏参考标注' : '显示参考标注'}
                  active={showRef && refAnnotations.length > 0}
                  disabled={refAnnotations.length === 0}
                  onClick={() => setShowRef((v) => !v)}
                >
                  {showRef ? <Eye /> : <EyeOff />}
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
              </>
            )}
          </div>
        </div>
        {image ? (
          <>
            <div
              ref={viewerRef}
              className='relative flex h-[55vh] min-h-0 bg-black lg:h-auto lg:flex-1'
            >
              <FittedImage
                url={image.url}
                label={image.caption}
                annotations={annotations}
                invert={invert}
              />
              <div className='pointer-events-none absolute inset-x-3 top-2 flex justify-between text-[11px] leading-relaxed text-zinc-300/90 tabular-nums'>
                <span>
                  {image.stageTitle}
                  <br />图 {gallery.indexOf(image) + 1} / {gallery.length}
                </span>
                <span className='text-end'>
                  {invert ? '反色' : '常规'}
                  <br />
                  {refAnnotations.length
                    ? `参考标注 ${refAnnotations.length} 处${showRef ? '' : '（已隐藏）'}`
                    : ''}
                </span>
              </div>
              <span className='pointer-events-none absolute right-3 bottom-2 text-[11px] text-zinc-300/90'>
                仅供教学
              </span>
            </div>
            {gallery.length > 1 && (
              <div className='flex shrink-0 gap-2 overflow-x-auto border-t border-white/10 p-2.5'>
                {gallery.map((im) => (
                  <Thumb
                    key={im.index}
                    active={im.index === image.index}
                    url={im.url}
                    title={`图 ${im.index} · ${im.stageTitle}`}
                    subtitle={im.caption}
                    onClick={() =>
                      setPicked({ stage: stage.index, image: im.index })
                    }
                  />
                ))}
              </div>
            )}
          </>
        ) : (
          <div className='flex h-[40vh] flex-col items-center justify-center gap-3 px-6 text-center lg:h-auto lg:flex-1'>
            <span className='flex size-14 items-center justify-center rounded-2xl bg-white/10'>
              <ImageOff className='size-7 text-zinc-400' />
            </span>
            <div className='space-y-1'>
              <p className='font-medium'>本阶段暂无图像</p>
              <p className='text-sm text-zinc-400'>
                阅读左侧病例资料，在右侧写下你的思考；超声图像会在后续阶段给出。
              </p>
            </div>
            {!panels.left && (
              <Button
                variant='secondary'
                size='sm'
                onClick={() => setPanels({ ...panels, left: true })}
              >
                <PanelLeftOpen />
                展开病例资料
              </Button>
            )}
          </div>
        )}
      </Card>

      {/* ===== 右：诊断思维时间线（可收起） ===== */}
      <SidePanel
        side='right'
        title='诊断思维训练'
        icon={BrainCircuit}
        open={panels.right}
        onOpenChange={(right) => setPanels({ ...panels, right })}
        className='lg:w-[380px] xl:w-[420px] 2xl:w-[480px]'
        extra={
          <>
            <GradientTooltip label={fillHint}>
              <button
                type='button'
                onClick={fillTemplate}
                disabled={!canFill}
                aria-label={fillHint}
                className='flex size-7 items-center justify-center rounded-md text-primary transition hover:bg-primary/10 disabled:cursor-not-allowed disabled:text-muted-foreground/40 disabled:hover:bg-transparent'
              >
                <WandSparkles className='size-4' />
              </button>
            </GradientTooltip>
            <span className='text-xs text-muted-foreground tabular-nums'>
              已作答 {attempt.answers.length} / {questionCount}
            </span>
          </>
        }
        handleNote={`${attempt.answers.length}/${questionCount}`}
      >
        {/* 只显示当前选中阶段的内容；按阶段重新挂载，切换阶段时滚动回到顶部 */}
        <div
          key={`content-${stage.index}`}
          className='min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5'
        >
          <div className='flex items-start justify-between gap-3'>
            <div className='min-w-0'>
              <p className='text-xs text-muted-foreground tabular-nums'>
                阶段 {stage.index + 1} / {attempt.case.outline.length}
              </p>
              <h3 className='text-base font-semibold'>{stage.title}</h3>
            </div>
            {answer && !reviewing ? (
              <VerdictBadge verdict={answer.feedback.verdict} />
            ) : stage.index === attempt.nextStage ? (
              <span className='shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary'>
                待作答
              </span>
            ) : null}
          </div>

          {answer && !reviewing && (
            <Button
              variant='outline'
              className='w-full border-emerald-500/40 bg-emerald-500/5 hover:bg-emerald-500/10'
              onClick={() => setCompareStage(stage.index)}
            >
              <Columns3 className='text-emerald-600' />
              并排对照复盘：我的思考 · 点评 · 参考答案
            </Button>
          )}

          {stage.question ? (
            <>
              <p className='rounded-lg border-s-4 border-primary bg-primary/5 px-4 py-3 text-sm leading-7 font-medium'>
                {stage.question}
              </p>
              {reviewing ? (
                <ReviewLoading done={!submit.isPending} />
              ) : answer ? (
                <AnswerReview answer={answer} />
              ) : (
                <>
                  <Textarea
                    ref={answerRef}
                    rows={6}
                    maxLength={2000}
                    placeholder={stage.placeholder}
                    className='min-h-36 resize-none text-sm leading-7'
                    value={draft}
                    onChange={(e) =>
                      setDrafts((d) => ({
                        ...d,
                        [stage.index]: e.target.value,
                      }))
                    }
                    // Enter 提交，Shift + Enter 换行；输入法选词时的回车不触发
                    onKeyDown={(e) => {
                      if (
                        e.key !== 'Enter' ||
                        e.shiftKey ||
                        e.nativeEvent.isComposing
                      )
                        return
                      e.preventDefault()
                      doSubmit()
                    }}
                  />
                  <Button
                    size='lg'
                    className='w-full'
                    disabled={!canSubmit}
                    onClick={doSubmit}
                  >
                    <Sparkles />
                    提交思考，查看 AI 点评
                  </Button>
                  <p className='text-center text-xs text-muted-foreground'>
                    先独立思考再提交，提交后不能修改 · Enter 提交，Shift + Enter
                    换行
                  </p>
                </>
              )}
            </>
          ) : (
            <FinalReview
              attempt={attempt}
              restarting={restarting}
              onRestart={onRestart}
            />
          )}
        </div>

        {/* 下一阶段按钮固定在底部，不必翻到点评末尾 */}
        {answer && !reviewing && stage.index + 1 < stages.length && (
          <div className='shrink-0 border-t px-5 py-3'>
            <Button className='w-full' onClick={() => setView(stage.index + 1)}>
              进入下一阶段：{stages[stage.index + 1].title}
              <ArrowRight />
            </Button>
          </div>
        )}

        <p className='flex shrink-0 items-center gap-1.5 border-t px-4 py-2 text-[11px] text-muted-foreground'>
          <ShieldAlert className='size-3.5 shrink-0' />
          {engineModel
            ? 'AI 点评可能有误，仅供教学参考，请以参考答案和带教老师意见为准。'
            : '当前未启用 AI 模型，点评为按参考要点的自动比对。'}
        </p>
      </SidePanel>

      {compareStage !== null && answerOf(compareStage) && (
        <CompareDialog
          open
          onOpenChange={(open) => !open && setCompareStage(null)}
          stageNo={compareStage + 1}
          stageTitle={stages[compareStage].title}
          question={stages[compareStage].question ?? ''}
          answer={answerOf(compareStage)!}
          next={
            compareStage + 1 < stages.length
              ? {
                  title: stages[compareStage + 1].title,
                  onGo: () => {
                    setCompareStage(null)
                    setView(compareStage + 1)
                  },
                }
              : undefined
          }
        />
      )}
    </div>
  )
}

/* ===================== 阶段步骤条 ===================== */

/**
 * 阶段步骤条（紧凑版，居中于中间查看器工具栏）：已完成为绿色打勾（评价见右栏），
 * 已解锁未作答为白色圆环，未解锁为灰色锁；悬停时显示渐变提示（阶段名与状态），点击切换阶段。
 */
function StageStepper({
  attempt,
  selected,
  onSelect,
}: {
  attempt: TrainingAttempt
  selected: number
  onSelect: (index: number) => void
}) {
  const unlocked = attempt.stages.length
  return (
    <ol className='flex shrink-0 items-center' aria-label='训练阶段'>
      {attempt.case.outline.map((o, i) => {
        const done = attempt.answers.find((a) => a.stage === i)
        const open = i < unlocked
        const isSelected = i === selected
        const status = done
          ? ` · ${done.feedback.verdict}`
          : !open
            ? ' · 未解锁'
            : i === attempt.nextStage
              ? ' · 待作答'
              : ''
        const label = `阶段 ${i + 1} · ${o.title}${status}`
        return (
          <li key={o.title} className='flex items-center'>
            {i > 0 && (
              <span
                aria-hidden
                className={cn(
                  'h-0.5 w-3 xl:w-5',
                  open ? 'bg-white/35' : 'bg-zinc-700'
                )}
              />
            )}
            <GradientTooltip label={label}>
              <button
                type='button'
                disabled={!open}
                onClick={() => onSelect(i)}
                aria-label={label}
                aria-current={isSelected ? 'step' : undefined}
                className={cn(
                  'flex size-6 items-center justify-center rounded-full border-2 text-[11px] font-semibold transition disabled:cursor-not-allowed',
                  done
                    ? 'border-emerald-500 bg-emerald-500 text-white'
                    : open
                      ? 'border-white bg-zinc-950 text-white'
                      : 'border-zinc-700 bg-zinc-800 text-zinc-500',
                  isSelected
                    ? 'ring-[3px] ring-white/30'
                    : open && 'hover:ring-[3px] hover:ring-white/10'
                )}
              >
                {done ? (
                  <Check className='size-3.5' strokeWidth={3} />
                ) : !open ? (
                  <Lock className='size-3' />
                ) : !o.hasQuestion ? (
                  <Flag className='size-3' />
                ) : (
                  i + 1
                )}
              </button>
            </GradientTooltip>
          </li>
        )
      })}
    </ol>
  )
}

/* ===================== 侧边面板 ===================== */

const PANELS_KEY = 'ai-training-panels'

type Panels = { left: boolean; right: boolean }

/** 两侧面板的展开状态，记在本机，下次进入保持 */
function usePanels() {
  const [panels, setPanels] = useState<Panels>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PANELS_KEY) ?? '{}')
      return { left: saved.left !== false, right: saved.right !== false }
    } catch {
      return { left: true, right: true }
    }
  })
  const update = (next: Panels) => {
    setPanels(next)
    localStorage.setItem(PANELS_KEY, JSON.stringify(next))
  }
  return [panels, update] as const
}

/**
 * 侧边面板（抽屉）：大屏可收起，收起后面板完全让出空间，只在中间图像边缘留一个小拉手，点击展开；
 * 小屏上下排列、始终展开（不显示收起按钮与拉手）。外层容器需为 relative，拉手相对它定位。
 */
function SidePanel({
  side,
  title,
  icon: Icon,
  open,
  onOpenChange,
  className,
  extra,
  handleNote,
  children,
}: {
  side: 'left' | 'right'
  title: string
  icon: LucideIcon
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 展开时的宽度 */
  className?: string
  extra?: React.ReactNode
  /** 收起后拉手上的简短信息（如作答进度） */
  handleNote?: string
  children: React.ReactNode
}) {
  const left = side === 'left'
  const CloseIcon = left ? PanelLeftClose : PanelRightClose
  const Chevron = left ? ChevronRight : ChevronLeft
  return (
    <>
      <Card
        className={cn(
          // 不裁剪溢出：标题栏按钮的悬浮提示会伸出卡片顶部；各内容区自行滚动
          'min-h-0 shrink-0 gap-0 py-0 lg:flex lg:flex-col',
          open
            ? cn(
                className,
                'animate-in duration-300 fade-in-0',
                left ? 'slide-in-from-left-4' : 'slide-in-from-right-4'
              )
            : 'lg:hidden'
        )}
      >
        <div className='flex shrink-0 items-center gap-2 border-b px-4 py-3'>
          <Icon className='size-4 shrink-0 text-primary' />
          <h2 className='truncate font-semibold'>{title}</h2>
          <div className='ms-auto flex shrink-0 items-center gap-2'>
            {extra}
            <button
              type='button'
              onClick={() => onOpenChange(false)}
              aria-label={`收起${title}`}
              title={`收起${title}`}
              className='hidden size-7 items-center justify-center rounded-md text-muted-foreground transition hover:bg-accent hover:text-foreground lg:flex'
            >
              <CloseIcon className='size-4' />
            </button>
          </div>
        </div>
        {children}
      </Card>

      {!open && (
        <button
          type='button'
          onClick={() => onOpenChange(true)}
          aria-label={`展开${title}`}
          title={`展开${title}`}
          className={cn(
            // 拉手贴在深色图像区边缘，配色与查看器一致（深色半透明）
            'group absolute top-1/2 z-20 hidden -translate-y-1/2 flex-col items-center gap-2.5 border border-white/10 bg-zinc-800/85 py-4 text-zinc-400 shadow-lg shadow-black/40 backdrop-blur-sm transition-all duration-200 hover:bg-zinc-700/90 hover:text-zinc-100 lg:flex',
            left
              ? 'left-0 rounded-e-2xl border-s-0 ps-1.5 pe-2 hover:pe-3'
              : 'right-0 rounded-s-2xl border-e-0 ps-2 pe-1.5 hover:ps-3'
          )}
        >
          <span className='flex size-7 items-center justify-center rounded-lg bg-white/10 text-zinc-100'>
            <Icon className='size-4' />
          </span>
          <span className='text-xs font-medium tracking-[0.3em] text-zinc-100 [writing-mode:vertical-rl]'>
            {title}
          </span>
          {handleNote && (
            <span className='rounded-full bg-primary px-1.5 py-0.5 text-[10px] leading-none font-semibold text-primary-foreground tabular-nums'>
              {handleNote}
            </span>
          )}
          <Chevron
            className={cn(
              'size-4 transition-transform',
              left
                ? 'group-hover:translate-x-0.5'
                : 'group-hover:-translate-x-0.5'
            )}
          />
        </button>
      )}
    </>
  )
}

/**
 * 等待 AI 点评：水豚动画 + 模拟进度。
 * 模型不返回真实进度，按「越往后越慢」的曲线推进，最多到 99%；点评返回（done）后才到 100%。
 * 时间常数 10 秒：5 秒约 40%，10 秒约 63%，30 秒约 94%。
 */
function ReviewLoading({ done }: { done: boolean }) {
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    if (done) return
    const start = performance.now()
    const id = window.setInterval(() => {
      const seconds = (performance.now() - start) / 1000
      setProgress(Math.min(99, Math.floor(99 * (1 - Math.exp(-seconds / 10)))))
    }, 200)
    return () => window.clearInterval(id)
  }, [done])
  const value = done ? 100 : progress

  return (
    <div
      role='status'
      className='flex flex-col items-center gap-4 rounded-lg border border-primary/30 bg-primary/5 px-4 pt-5 pb-4'
    >
      <CapybaraLoader />
      <div className='w-full space-y-2'>
        <div className='flex items-center justify-between gap-2 text-sm'>
          <span className='text-muted-foreground'>
            {done
              ? '点评完成'
              : 'AI 带教老师正在阅读你的思考，通常需要 5～30 秒…'}
          </span>
          <span className='font-medium text-primary tabular-nums'>
            {value}%
          </span>
        </div>
        <div
          className='h-1.5 overflow-hidden rounded-full bg-muted'
          role='progressbar'
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={value}
        >
          <div
            className='h-full rounded-full bg-primary transition-[width] duration-300 ease-out'
            style={{ width: `${value}%` }}
          />
        </div>
      </div>
    </div>
  )
}

/** 最后阶段：揭晓诊断 + 全程回顾 */
function FinalReview({
  attempt,
  restarting,
  onRestart,
}: {
  attempt: TrainingAttempt
  restarting: boolean
  onRestart: () => void
}) {
  // 全程点评只在最后一个作答阶段由 AI 给出
  const overall = attempt.answers[attempt.answers.length - 1]?.feedback.overall
  return (
    <div className='space-y-3'>
      <div className='rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3'>
        <p className='text-xs text-muted-foreground'>最终诊断（病理证实）</p>
        <p className='text-lg font-semibold'>{attempt.diagnosis}</p>
        {attempt.topic && (
          <p className='text-xs text-muted-foreground'>
            病种：{attempt.topic.title}
          </p>
        )}
      </div>
      <p className='text-sm leading-relaxed text-muted-foreground'>
        左侧为手术病理、典型超声表现与治疗预后，请对照下面各阶段的点评复盘自己的诊断思路。
      </p>
      {overall && (
        <p className='flex gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm leading-relaxed'>
          <Sparkles className='mt-0.5 size-4 shrink-0 text-primary' />
          <span>
            <span className='font-medium'>AI 全程点评：</span>
            {overall}
          </span>
        </p>
      )}
      <ul className='divide-y rounded-lg border'>
        {attempt.answers.map((a) => {
          const total = a.feedback.hits.length + a.feedback.missed.length
          return (
            <li
              key={a.stage}
              className='flex items-center gap-3 px-3 py-2.5 text-sm'
            >
              <span className='flex-1'>
                {a.stage + 1}. {a.stageTitle}
              </span>
              {total > 0 && (
                <span className='text-xs text-muted-foreground tabular-nums'>
                  要点 {a.feedback.hits.length}/{total}
                </span>
              )}
              <VerdictBadge verdict={a.feedback.verdict} />
            </li>
          )
        })}
      </ul>
      <Button
        variant='outline'
        className='w-full'
        disabled={restarting}
        onClick={onRestart}
      >
        <RotateCcw />
        重新训练
      </Button>
    </div>
  )
}
