import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { api } from '@/lib/api/client'
import type {
  TrainingAttempt,
  TrainingAttemptBrief,
  TrainingCaseItem,
} from './types'

export function useTrainingCases() {
  return useQuery({
    queryKey: ['training-cases'],
    queryFn: async () =>
      (await api.get<{ items: TrainingCaseItem[] }>('/training/cases')).data
        .items,
  })
}

/** 训练详情；图片为 1 小时有效的签名地址，窗口重新聚焦时会刷新 */
export function useTrainingAttempt(id: string | null) {
  return useQuery({
    queryKey: ['training-attempt', id],
    queryFn: async () =>
      (await api.get<TrainingAttempt>(`/training/attempts/${id}`)).data,
    enabled: !!id,
    staleTime: 10 * 60 * 1000,
  })
}

export function useTrainingAttempts(page: number, pageSize: number) {
  return useQuery({
    queryKey: ['training-attempts', page, pageSize],
    queryFn: async () =>
      (
        await api.get<{ items: TrainingAttemptBrief[]; total: number }>(
          '/training/attempts',
          { params: { page, pageSize } }
        )
      ).data,
    placeholderData: keepPreviousData,
  })
}

export function useStartTraining() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      caseId,
      restart = false,
    }: {
      caseId: string
      restart?: boolean
    }) =>
      (
        await api.post<TrainingAttempt>(`/training/cases/${caseId}/attempts`, {
          restart,
        })
      ).data,
    onSuccess: (attempt) => {
      qc.setQueryData(['training-attempt', attempt.id], attempt)
      void qc.invalidateQueries({ queryKey: ['training-cases'] })
    },
  })
}

export function useSubmitAnswer() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      attemptId,
      stage,
      answer,
    }: {
      attemptId: string
      stage: number
      answer: string
    }) =>
      (
        await api.post<TrainingAttempt>(
          `/training/attempts/${attemptId}/answers`,
          { stage, answer }
        )
      ).data,
    onSuccess: (attempt) => {
      qc.setQueryData(['training-attempt', attempt.id], attempt)
      void qc.invalidateQueries({ queryKey: ['training-cases'] })
      void qc.invalidateQueries({ queryKey: ['training-attempts'] })
    },
  })
}
