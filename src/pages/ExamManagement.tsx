import { useState } from 'react';
import { Navigation } from '@/components/Navigation';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ExamScheduling } from '@/components/exam/ExamScheduling';
import { HallTicketGeneration } from '@/components/exam/HallTicketGeneration';
import { ExamWorkflows } from '@/components/exam/ExamWorkflows';
import { GradingInterface } from '@/components/exam/GradingInterface';
import { ResultPublishing } from '@/components/exam/ResultPublishing';
import { ExamRegistrationSeating } from '@/components/exam/ExamRegistrationSeating';
import { RevaluationSupplementary } from '@/components/exam/RevaluationSupplementary';
import { GradeScaleAndGpa } from '@/components/exam/GradeScaleAndGpa';
import { ExamAnalytics } from '@/components/exam/ExamAnalytics';
import {
  Award,
  Calendar,
  ClipboardEdit,
  GitBranch,
  GraduationCap,
  LayoutGrid,
  RotateCcw,
  Scale,
  Ticket,
  TrendingUp,
} from 'lucide-react';

const EXAM_TABS = [
  {
    value: 'scheduling',
    label: 'Scheduling',
    desc: 'Create examinations, configure date sheets and publish timetables',
    icon: Calendar,
  },
  {
    value: 'hall-tickets',
    label: 'Hall Tickets',
    desc: 'Generate, verify and release student examination hall tickets',
    icon: Ticket,
  },
  {
    value: 'workflows',
    label: 'Progress',
    desc: 'Track exam lifecycle stages, readiness checks and approvals',
    icon: GitBranch,
  },
  {
    value: 'grading',
    label: 'Marks Entry',
    desc: 'Enter, validate and update subject-wise student marks',
    icon: ClipboardEdit,
  },
  {
    value: 'results',
    label: 'Results',
    desc: 'Review grade sheets, publish results and lock transcripts',
    icon: Award,
  },
  {
    value: 'seating',
    label: 'Seating',
    desc: 'Manage candidate registrations, rooms and seating plans',
    icon: LayoutGrid,
  },
  {
    value: 'reval',
    label: 'Revaluation',
    desc: 'Handle revaluation requests, scrutiny and supplementary exams',
    icon: RotateCcw,
  },
  {
    value: 'gpa',
    label: 'Grades & GPA',
    desc: 'Configure institutional grade scales, credits and GPA rules',
    icon: Scale,
  },
  {
    value: 'analytics',
    label: 'Analytics',
    desc: 'Monitor pass rates, score distributions and department performance',
    icon: TrendingUp,
  },
] as const;

const ExamManagement = () => {
  const [activeTab, setActiveTab] = useState<string>('scheduling');
  const activeMeta = EXAM_TABS.find((t) => t.value === activeTab) || EXAM_TABS[0];
  const ActiveIcon = activeMeta.icon;

  return (
    <Navigation className="min-h-screen bg-transparent">
      <main className="exam-desk-root w-full space-y-5 pb-8 min-w-0">
        {/* 1. Premium Academic Hero Banner */}
        <section className="relative overflow-hidden rounded-2xl border border-[#7EB5E4]/45 bg-gradient-to-r from-white via-[#E6F0FA]/70 to-[#7EB5E4]/25 px-5 py-5 sm:px-7 sm:py-6 shadow-xs">
          {/* Subtle academic curves & diploma seal SVG */}
          <svg
            aria-hidden="true"
            viewBox="0 0 600 180"
            preserveAspectRatio="xMaxYMid slice"
            className="pointer-events-none absolute right-0 top-0 h-full w-full sm:w-[60%] opacity-90"
          >
            <path d="M140 180 C260 65, 420 140, 600 22 L600 180 Z" fill="#7EB5E4" fillOpacity="0.2" />
            <path d="M250 180 C360 95, 470 145, 600 70 L600 180 Z" fill="#1E56A0" fillOpacity="0.1" />
            <g transform="translate(385, 32)" fill="none" stroke="#0B2340" strokeOpacity="0.15" strokeWidth="1.6">
              <circle cx="65" cy="58" r="48" />
              <circle cx="65" cy="58" r="36" strokeDasharray="5 5" stroke="#1E56A0" strokeOpacity="0.28" />
              <polygon
                points="65,30 73,48 92,48 77,59 83,77 65,66 47,77 53,59 38,48 57,48"
                fill="#7EB5E4"
                fillOpacity="0.28"
              />
            </g>
            <g transform="translate(275, 48)" fill="none" stroke="#0B2340" strokeOpacity="0.14" strokeWidth="1.6" strokeLinecap="round">
              <rect x="0" y="0" width="76" height="94" rx="8" fill="#E6F0FA" fillOpacity="0.55" />
              <line x1="16" y1="26" x2="60" y2="26" />
              <line x1="16" y1="44" x2="54" y2="44" stroke="#1E56A0" strokeOpacity="0.3" />
              <line x1="16" y1="62" x2="48" y2="62" />
            </g>
          </svg>

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0B2340] to-[#1E56A0] text-[#E6F0FA] shadow-md">
                <GraduationCap className="h-6 w-6 sm:h-7 sm:w-7" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0B2340] truncate">
                  Examination Desk
                </h1>
                <p className="text-xs sm:text-sm text-[#0B2340]/70 mt-0.5">
                  Comprehensive exam scheduling, hall tickets, grading, results &amp; analytics
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-2 rounded-xl border border-[#7EB5E4]/65 bg-white/90 px-3.5 py-2 shadow-2xs shrink-0 w-fit">
              <ActiveIcon className="h-4 w-4 text-[#1E56A0]" />
              <div className="leading-tight">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#0B2340]/55">
                  Active Module
                </span>
                <span className="block text-xs font-bold text-[#0B2340]">
                  {activeMeta.label}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Modern 9-Module Horizontal Pill Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-5">
          <div className="rounded-2xl border border-[#7EB5E4]/40 bg-white/95 p-1.5 shadow-2xs overflow-x-auto sidebar-scroll">
            <TabsList className="inline-flex h-auto w-max min-w-full items-center justify-start gap-1 bg-transparent p-0">
              {EXAM_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.value;
                return (
                  <TabsTrigger
                    key={tab.value}
                    value={tab.value}
                    className={`h-10 px-3.5 rounded-xl flex items-center gap-2 text-xs font-semibold whitespace-nowrap transition-all duration-200 ${
                      isActive
                        ? 'bg-gradient-to-r from-[#0B2340] to-[#1E56A0] text-[#E6F0FA] shadow-sm data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#0B2340] data-[state=active]:to-[#1E56A0] data-[state=active]:text-[#E6F0FA]'
                        : 'text-[#0B2340]/75 hover:bg-[#E6F0FA]/70 hover:text-[#0B2340]'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#7EB5E4]' : 'text-[#1E56A0]/80'}`} />
                    <span>{tab.label}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </div>

          {/* Active Section Context Strip */}
          <div className="flex items-center gap-2.5 px-1">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#E6F0FA] border border-[#7EB5E4]/60 text-[#1E56A0] shrink-0">
              <ActiveIcon className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <span className="text-sm font-bold text-[#0B2340]">{activeMeta.label}</span>
              <span className="mx-2 text-[#0B2340]/30 hidden sm:inline">•</span>
              <span className="block sm:inline text-xs text-[#0B2340]/65">{activeMeta.desc}</span>
            </div>
          </div>

          <TabsContent value="scheduling" className="mt-0">
            <ExamScheduling />
          </TabsContent>

          <TabsContent value="hall-tickets" className="mt-0">
            <HallTicketGeneration />
          </TabsContent>

          <TabsContent value="workflows" className="mt-0">
            <ExamWorkflows />
          </TabsContent>

          <TabsContent value="grading" className="mt-0">
            <GradingInterface />
          </TabsContent>

          <TabsContent value="results" className="mt-0">
            <ResultPublishing />
          </TabsContent>

          <TabsContent value="seating" className="mt-0">
            <ExamRegistrationSeating />
          </TabsContent>

          <TabsContent value="reval" className="mt-0">
            <RevaluationSupplementary />
          </TabsContent>

          <TabsContent value="gpa" className="mt-0">
            <GradeScaleAndGpa />
          </TabsContent>

          <TabsContent value="analytics" className="mt-0">
            <ExamAnalytics />
          </TabsContent>
        </Tabs>
      </main>
    </Navigation>
  );
};

export default ExamManagement;
