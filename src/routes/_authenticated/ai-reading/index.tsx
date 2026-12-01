import { z } from 'zod'
import { createFileRoute } from '@tanstack/react-router'
import { AiReading } from '@/features/ai-reading'

const searchSchema = z.object({
  /** case：病例训练；不填为单图判读 */
  mode: z.enum(['case']).optional().catch(undefined),
})

export const Route = createFileRoute('/_authenticated/ai-reading/')({
  validateSearch: searchSchema,
  component: AiReading,
})
