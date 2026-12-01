import { useState } from 'react'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
} from 'lucide-react'
import { useAuthStore } from '@/stores/auth-store'
import { canViewClassData } from '@/lib/permissions'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useTrainingAttempt, useTrainingAttempts } from './api'
import { AnswerReview, VerdictBadge } from './feedback'

const PAGE_SIZE = 20

const dateFmt = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

/** 训练记录：学生看自己的；教师 / 管理员可看全部学生，并逐阶段查看其思考与点评 */
export function TrainingRecordsSheet({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const role = useAuthStore((s) => s.auth.user?.role)
  const showStudent = canViewClassData(role)
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string | null>(null)
  const records = useTrainingAttempts(page, PAGE_SIZE)
  const total = records.data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const items = records.data?.items ?? []

  return (
    <Sheet
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v)
        if (!v) setSelected(null)
      }}
    >
      <SheetContent className='w-full gap-0 sm:max-w-lg'>
        <SheetHeader className='border-b'>
          <SheetTitle className='flex items-center gap-2'>
            <ClipboardList className='size-4' />
            训练记录
          </SheetTitle>
          <SheetDescription>
            {showStudent ? '全部学生' : '我'}的病例训练，共 {total}{' '}
            条；点开可逐阶段查看思考过程与点评
          </SheetDescription>
        </SheetHeader>

        {selected ? (
          <AttemptDetail id={selected} onBack={() => setSelected(null)} />
        ) : (
          <>
            <div className='min-h-0 flex-1 space-y-2 overflow-y-auto p-4'>
              {items.map((r) => (
                <button
                  key={r.id}
                  type='button'
                  onClick={() => setSelected(r.id)}
                  className='w-full space-y-1.5 rounded-lg border p-3 text-start transition hover:bg-accent'
                >
                  <div className='flex items-center justify-between gap-2 text-sm'>
                    <span className='truncate font-medium'>
                      {showStudent && r.student ? `${r.student} · ` : ''}
                      {r.caseTitle}
                    </span>
                    <span className='shrink-0 text-xs text-muted-foreground tabular-nums'>
                      {dateFmt.format(new Date(r.createdAt))}
                    </span>
                  </div>
                  <div className='flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground'>
                    <span>
                      {r.finishedAt
                        ? `已完成 · ${r.diagnosis ?? ''}`
                        : `进行中 · ${r.answered}/${r.total}`}
                    </span>
                    {r.verdicts.map((v, i) => (
                      <VerdictBadge
                        key={i}
                        verdict={v}
                        className='px-1.5 py-0 text-[10px]'
                      />
                    ))}
                  </div>
                </button>
              ))}
              {records.data && items.length === 0 && (
                <p className='py-16 text-center text-sm text-muted-foreground'>
                  还没有训练记录。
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
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function AttemptDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { data } = useTrainingAttempt(id)
  return (
    <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4'>
      <Button variant='ghost' size='sm' className='-ms-2' onClick={onBack}>
        <ArrowLeft />
        返回列表
      </Button>
      {!data ? (
        <Skeleton className='h-40 w-full' />
      ) : (
        <>
          <div className='space-y-1'>
            <p className='font-medium'>
              {data.student ? `${data.student} · ` : ''}
              {data.case.title}
            </p>
            <p className='text-xs text-muted-foreground'>
              {data.case.summary}
              {data.diagnosis && ` 最终诊断：${data.diagnosis}`}
            </p>
          </div>
          {data.answers.map((a) => (
            <section key={a.stage} className='space-y-2'>
              <h3 className='text-sm font-semibold'>
                阶段 {a.stage + 1} · {a.stageTitle}
              </h3>
              <AnswerReview
                answer={a}
                answerLabel={data.isMine ? '我的思考' : '学生的思考'}
                showReference
              />
            </section>
          ))}
          {data.answers.length === 0 && (
            <p className='text-sm text-muted-foreground'>尚未作答。</p>
          )}
        </>
      )}
    </div>
  )
}
