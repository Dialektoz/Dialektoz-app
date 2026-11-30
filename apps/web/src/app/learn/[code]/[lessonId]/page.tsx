import Link from 'next/link'
import Sidebar from '@/components/layout/Sidebar'
import { getCurrentUser } from '@/utils/supabase/session'
import TopNavigation from '@/components/layout/TopNavigation'
import MobileHeader from '@/components/layout/MobileHeader'
import MobileBottomNav from '@/components/layout/MobileBottomNav'
import { createClient } from '@/utils/supabase/server'
import { ArrowLeft, Clock } from 'lucide-react'
import { notFound, redirect } from 'next/navigation'
import { computeUnlocked } from '@/lib/learning'
import LessonExperience from '@/components/learn/LessonExperience'

export default async function LessonViewPage({
  params,
}: {
  params: Promise<{ code: string; lessonId: string }>
}) {
  const { code: rawCode, lessonId } = await params
  const code = decodeURIComponent(rawCode) // handles custom codes with spaces (%20)
  const supabase = await createClient()

  // Stage 1: who is asking and the lesson itself (independent of each other).
  const [user, { data: lesson }] = await Promise.all([
    getCurrentUser(),
    supabase
      .from('lessons')
      .select('id, title, description, skill_type, duration_minutes, content, quiz, published, level_id, author_name')
      .eq('id', lessonId)
      .single(),
  ])

  if (!lesson || !lesson.published) notFound()

  // Stage 2: the sibling lessons (prev/next and gating) and this user's progress, together.
  // The user's progress rows are few, so one read serves both the gating and this lesson's status.
  const [{ data: siblings }, { data: progressRows }] = await Promise.all([
    supabase
      .from('lessons')
      .select('id')
      .eq('level_id', lesson.level_id)
      .eq('published', true)
      .order('order', { ascending: true }),
    user
      ? supabase.from('user_progress').select('lesson_id, status').eq('user_id', user.id)
      : Promise.resolve({ data: null }),
  ])

  const siblingLessons = siblings ?? []
  const ids = siblingLessons.map((s) => s.id)
  const idx = ids.indexOf(lesson.id)
  const prevLessonId = idx > 0 ? ids[idx - 1] : null
  const nextLessonId = idx >= 0 && idx < ids.length - 1 ? ids[idx + 1] : null

  // Sequential gating: block direct URL access to a locked lesson.
  const rows = (progressRows ?? []) as { lesson_id: string; status: string }[]
  const siblingIds = new Set(ids)
  const completedInLevel = new Set(rows.filter((r) => r.status === 'completed' && siblingIds.has(r.lesson_id)).map((r) => r.lesson_id))
  const unlocked = computeUnlocked(siblingLessons, completedInLevel)
  if (!unlocked.has(lesson.id)) redirect(`/learn/${code.toLowerCase()}`)

  // Current progress status for this user + lesson.
  let initialStatus: 'not_started' | 'in_progress' | 'completed' = 'not_started'
  const mine = rows.find((r) => r.lesson_id === lesson.id)
  if (mine?.status === 'in_progress' || mine?.status === 'completed') initialStatus = mine.status

  const hasContent = Array.isArray(lesson.content) && lesson.content.length > 0

  return (
    <div className="flex w-full h-[100dvh] bg-background overflow-hidden">
      <Sidebar />
      <main className="flex-1 overflow-y-auto px-4 md:px-6 lg:px-10 pb-20 md:pb-6 border-x border-border/50 custom-scrollbar relative">
        <MobileHeader />
        <TopNavigation />

        <div className="max-w-4xl mx-auto py-8">
          <Link
            href={`/learn/${code.toLowerCase()}`}
            className="inline-flex items-center gap-2 text-sm font-semibold text-foreground/60 hover:text-foreground mb-6 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver a lecciones
          </Link>

          <div className="mb-8 pb-6 border-b border-border/50">
            <div className="flex flex-wrap items-center gap-2 mb-3 text-xs">
              <span className="uppercase tracking-wider px-2 py-0.5 rounded-sm bg-primary/10 text-primary font-bold">
                {code.toUpperCase()}
              </span>
              {lesson.skill_type && (
                <>
                  <span className="text-foreground/40">•</span>
                  <span className="uppercase tracking-wider font-bold text-foreground/60">
                    {lesson.skill_type}
                  </span>
                </>
              )}
              {lesson.duration_minutes && (
                <>
                  <span className="text-foreground/40">•</span>
                  <span className="flex items-center gap-1 text-foreground/60">
                    <Clock className="w-3 h-3" />
                    {lesson.duration_minutes} min
                  </span>
                </>
              )}
            </div>
            <h1 className="text-4xl font-bold text-foreground tracking-tight">{lesson.title}</h1>
            {lesson.author_name && (
              <p className="text-foreground/50 mt-2 text-sm">Por {lesson.author_name}</p>
            )}
            {lesson.description && (
              <p className="text-foreground/60 mt-3 text-lg">{lesson.description}</p>
            )}
          </div>

          {!hasContent ? (
            <div className="text-center py-16 text-foreground/50">
              Esta lección aún no tiene contenido.
            </div>
          ) : (
            <LessonExperience
              blocks={lesson.content}
              quiz={lesson.quiz}
              lessonId={lesson.id}
              levelCode={code}
              initialStatus={initialStatus}
              prevLessonId={prevLessonId}
              nextLessonId={nextLessonId}
            />
          )}
        </div>
      </main>
      <MobileBottomNav />
    </div>
  )
}
