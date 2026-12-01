/**
 * 病例训练类型（与后端 /api/training/* 一致）
 *
 * 阶段按顺序解锁：前面的作答阶段都答完，后一阶段才会返回；
 * 参考要点只随作答记录返回，最终诊断在全部作答后揭晓。
 */

export type Verdict = '到位' | '基本到位' | '需加强'

export type TrainingImage = {
  /** 病例图片序号（从 1 开始），参考标注按此对应 */
  index: number
  url: string
  caption: string
  width: number
  height: number
}

export type TrainingStage = {
  index: number
  key: string
  title: string
  goal: string
  materials: { title: string; body: string }[]
  images: TrainingImage[]
  /** 为 null 的阶段只展示资料（如病理揭晓与总结） */
  question: string | null
  placeholder: string
}

export type ReferenceAnnotation = {
  image: number
  label: string
  box: { x: number; y: number; w: number; h: number }
}

export type TrainingFeedback = {
  verdict: Verdict
  hits: string[]
  missed: string[]
  comment: string
  followUp: string | null
  /** 最后一个作答阶段的全程点评（仅 AI 点评时有） */
  overall: string | null
}

export type TrainingAnswer = {
  stage: number
  stageTitle: string
  answer: string
  feedback: TrainingFeedback
  /** model：AI 模型点评；preset：按参考要点自动比对 */
  source: 'model' | 'preset'
  modelName: string | null
  /** AI 点评失败、改用参考要点比对时的提示 */
  notice: string | null
  reference: {
    answer: string
    points: string[]
    annotations: ReferenceAnnotation[]
  }
  at: string
}

export type TrainingCaseBrief = {
  id: string
  title: string
  summary: string
  difficulty: string
  chapter: string | null
  source: string
  outline: { title: string; hasQuestion: boolean }[]
}

export type TrainingCaseItem = TrainingCaseBrief & {
  questionCount: number
  progress: { attemptId: string; answered: number; finished: boolean } | null
}

export type TrainingAttempt = {
  id: string
  student: string | null
  isMine: boolean
  case: TrainingCaseBrief
  stages: TrainingStage[]
  answers: TrainingAnswer[]
  /** 下一个待作答阶段；全部作答完为 null */
  nextStage: number | null
  diagnosis: string | null
  topic: { id: string; title: string } | null
  finishedAt: string | null
  createdAt: string
}

export type TrainingAttemptBrief = {
  id: string
  student: string | null
  caseId: string
  caseTitle: string
  diagnosis: string | null
  answered: number
  total: number
  verdicts: Verdict[]
  finishedAt: string | null
  createdAt: string
}
