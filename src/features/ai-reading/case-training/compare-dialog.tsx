import type { ReactNode } from 'react'
import {
  ArrowRight,
  BookOpenCheck,
  PenLine,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FeedbackCard, VerdictBadge } from './feedback'
import type { TrainingAnswer } from './types'

/**
 * 对照复盘：我的思考 | AI 带教点评 | 参考答案 三栏并排，几乎占满屏幕、各栏独立滚动，三者完整同时可见。
 * 点评返回时自动打开，也可在右栏「并排对照复盘」随时打开。
 */
export function CompareDialog({
  open,
  onOpenChange,
  stageNo,
  stageTitle,
  question,
  answer,
  next,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  stageNo: number
  stageTitle: string
  question: string
  answer: TrainingAnswer
  /** 有下一阶段时显示「进入下一阶段」 */
  next?: { title: string; onGo: () => void }
}) {
  const ref = answer.reference
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='flex h-[88vh] max-h-[960px] w-[96vw] max-w-[1400px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1400px]'>
        <DialogHeader className='shrink-0 border-b px-6 py-4 pe-12'>
          <DialogTitle className='flex flex-wrap items-center gap-2'>
            对照复盘 · 阶段 {stageNo} · {stageTitle}
            <VerdictBadge verdict={answer.feedback.verdict} />
          </DialogTitle>
          <DialogDescription className='line-clamp-2'>
            {question}
          </DialogDescription>
        </DialogHeader>

        <div className='grid min-h-0 flex-1 grid-cols-1 divide-y overflow-y-auto lg:grid-cols-3 lg:divide-x lg:divide-y-0 lg:overflow-hidden'>
          <Column icon={PenLine} title='我的思考'>
            <p className='text-sm leading-7 whitespace-pre-line'>
              {answer.answer}
            </p>
          </Column>
          <Column
            icon={Sparkles}
            title={
              answer.source === 'model'
                ? `AI 带教点评 · ${answer.modelName ?? ''}`
                : '参考要点比对'
            }
          >
            <FeedbackCard answer={answer} bare />
          </Column>
          <Column
            icon={BookOpenCheck}
            title='参考答案'
            note={ref.annotations.length > 0 ? '图像上已标出参考标注' : ''}
            className='bg-emerald-500/5'
            iconClassName='text-emerald-600'
          >
            <p className='text-sm leading-7 whitespace-pre-line'>
              {ref.answer}
            </p>
          </Column>
        </div>

        <div className='flex shrink-0 justify-end gap-2 border-t px-6 py-3'>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            关闭
          </Button>
          {next && (
            <Button onClick={next.onGo}>
              进入下一阶段：{next.title}
              <ArrowRight />
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Column({
  icon: Icon,
  title,
  note,
  className,
  iconClassName,
  children,
}: {
  icon: LucideIcon
  title: string
  note?: string
  className?: string
  iconClassName?: string
  children: ReactNode
}) {
  return (
    <section className={cn('flex min-h-0 flex-col', className)}>
      <h3 className='flex shrink-0 items-center gap-1.5 px-5 pt-4 pb-2 text-sm font-semibold'>
        <Icon className={cn('size-4 text-primary', iconClassName)} />
        {title}
        {note && (
          <span className='text-xs font-normal text-muted-foreground'>
            · {note}
          </span>
        )}
      </h3>
      <div className='min-h-0 flex-1 px-5 pb-5 lg:overflow-y-auto'>
        {children}
      </div>
    </section>
  )
}
