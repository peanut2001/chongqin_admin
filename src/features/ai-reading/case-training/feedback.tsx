import {
  BookOpenCheck,
  CircleCheck,
  CircleDashed,
  CircleX,
  Lightbulb,
  ListChecks,
  Sparkles,
  TriangleAlert,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { TrainingAnswer, Verdict } from './types'

const verdictStyle: Record<Verdict, string> = {
  到位: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  基本到位:
    'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  需加强: 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300',
}

export function VerdictBadge({
  verdict,
  className,
}: {
  verdict: Verdict
  className?: string
}) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium',
        verdictStyle[verdict],
        className
      )}
    >
      {verdict}
    </span>
  )
}

type PointStatus = 'hit' | 'missed' | 'unknown'

/** 去掉空白与标点后比较，容忍模型对要点原文的细微改动 */
function normalize(text: string) {
  return text.replace(/[\s，。、；：:,.;（）()「」“”"'/·-]/g, '').toLowerCase()
}

function matches(a: string, b: string) {
  const x = normalize(a)
  const y = normalize(b)
  if (!x || !y) return false
  return x.includes(y) || y.includes(x) || x.slice(0, 8) === y.slice(0, 8)
}

/**
 * 把点评的「答到 / 遗漏」对应回每一条参考要点：参考要点即标准，点评只是给每条打勾或打叉，
 * 两者合成一张对照清单。模型改写过、对不上的要点标为 unknown（不判定）。
 */
function pointStatuses(answer: TrainingAnswer): [string, PointStatus][] {
  const { hits, missed } = answer.feedback
  return answer.reference.points.map((p) => [
    p,
    hits.some((h) => matches(h, p))
      ? 'hit'
      : missed.some((m) => matches(m, p))
        ? 'missed'
        : 'unknown',
  ])
}

const statusIcon: Record<PointStatus, React.ReactNode> = {
  hit: <CircleCheck className='mt-[3px] size-4 shrink-0 text-emerald-600' />,
  missed: <CircleX className='mt-[3px] size-4 shrink-0 text-rose-500' />,
  unknown: (
    <CircleDashed className='mt-[3px] size-4 shrink-0 text-muted-foreground' />
  ),
}

/** 参考答案卡片（对照复盘与训练记录中使用） */
export function ReferenceAnswer({
  answer,
  className,
}: {
  answer: TrainingAnswer
  className?: string
}) {
  const ref = answer.reference
  return (
    <div
      className={cn(
        'space-y-2 rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-4',
        className
      )}
    >
      <p className='flex flex-wrap items-center gap-x-1.5 text-sm font-medium'>
        <BookOpenCheck className='size-4 text-emerald-600' />
        参考答案
        {ref.annotations.length > 0 && (
          <span className='text-xs font-normal text-muted-foreground'>
            · 图像上已标出参考标注
          </span>
        )}
      </p>
      <p className='text-sm leading-7 whitespace-pre-line'>{ref.answer}</p>
    </div>
  )
}

/**
 * AI 点评卡片：点评、参考要点逐条对照（答到打勾、遗漏打叉）、追问。
 * bare：去掉边框、底色与标题行（对照复盘中栏目已有标题与评价）。
 */
export function FeedbackCard({
  answer,
  bare = false,
}: {
  answer: TrainingAnswer
  bare?: boolean
}) {
  const fb = answer.feedback
  const isModel = answer.source === 'model'
  const points = pointStatuses(answer)
  const hitCount = points.filter(([, s]) => s === 'hit').length
  return (
    <div
      className={cn(
        !bare && 'overflow-hidden rounded-lg border border-primary/30'
      )}
    >
      {/* 点评 */}
      <div className={cn('space-y-4', !bare && 'bg-primary/5 p-4')}>
        <div
          className={cn(
            'flex items-center justify-between gap-2',
            bare && 'hidden'
          )}
        >
          <p className='flex min-w-0 items-center gap-1.5 text-sm font-medium'>
            {isModel ? (
              <Sparkles className='size-4 shrink-0 text-primary' />
            ) : (
              <ListChecks className='size-4 shrink-0 text-primary' />
            )}
            <span className='truncate'>
              {isModel
                ? `AI 带教点评 · ${answer.modelName ?? ''}`
                : '参考要点比对'}
            </span>
          </p>
          <VerdictBadge verdict={fb.verdict} />
        </div>
        {answer.notice && (
          <p className='flex items-center gap-1.5 text-xs text-amber-600'>
            <TriangleAlert className='size-3.5 shrink-0' />
            {answer.notice}
          </p>
        )}
        <p className='text-sm leading-7'>{fb.comment}</p>

        {/* 参考要点逐条对照：答到打勾，遗漏打叉 */}
        <div className='space-y-2'>
          <p className='text-xs font-medium text-muted-foreground'>
            参考要点对照 · 答到 {hitCount} / {points.length}
          </p>
          <ul className='space-y-2 text-sm leading-relaxed'>
            {points.map(([text, status]) => (
              <li key={text} className='flex gap-2.5'>
                {statusIcon[status]}
                <span
                  className={cn(
                    status === 'missed' && 'font-medium text-foreground',
                    status === 'hit' && 'text-muted-foreground'
                  )}
                >
                  {text}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {fb.followUp && (
          <p className='flex gap-2.5 rounded-md bg-amber-500/5 px-3.5 py-3 text-sm leading-7 ring-1 ring-amber-500/20'>
            <Lightbulb className='mt-1.5 size-4 shrink-0 text-amber-500' />
            <span>
              <span className='font-medium'>想一想：</span>
              {fb.followUp}
            </span>
          </p>
        )}
      </div>
    </div>
  )
}

/**
 * 我的思考 → 点评。showReference：在点评下方显示参考答案原文（训练记录用）。
 */
export function AnswerReview({
  answer,
  answerLabel = '我的思考',
  showReference = false,
}: {
  answer: TrainingAnswer
  /** 教师查看学生记录时为「学生的思考」 */
  answerLabel?: string
  showReference?: boolean
}) {
  return (
    <div className='space-y-4'>
      <div className='space-y-1.5'>
        <p className='text-xs font-medium text-muted-foreground'>
          {answerLabel}
        </p>
        <p className='rounded-lg border bg-background px-4 py-3 text-sm leading-7 whitespace-pre-line'>
          {answer.answer}
        </p>
      </div>
      <FeedbackCard answer={answer} />
      {showReference && <ReferenceAnswer answer={answer} />}
    </div>
  )
}
