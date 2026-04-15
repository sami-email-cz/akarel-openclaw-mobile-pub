import { getSecureItem, setSecureItem } from './storage-safe';

const SCHEDULER_STATE_KEY = 'OPENCLAW_SCHEDULER_STATE_V1';

export type ScheduleInterval = '15m' | '30m' | '1h' | '3h' | '6h' | '12h' | '24h';

export type ScheduledActionType =
  | 'health_summary'
  | 'weather_brief'
  | 'market_watch'
  | 'web_search'
  | 'notify';

export type ScheduledAction = {
  type: ScheduledActionType;
  query?: string;
  message?: string;
};

export type ScheduledJob = {
  id: string;
  title: string;
  agentId: string;
  collaborators: string[];
  interval: ScheduleInterval;
  intervalMinutes: number;
  action: ScheduledAction;
  context?: string;
  createdAt: string;
  nextRunAt: string;
  lastRunAt?: string;
  runCount: number;
  enabled: boolean;
};

type SchedulerState = {
  jobs: ScheduledJob[];
  agentContexts: Record<string, string>;
};

export type JobExecutionContext = {
  agentContext: string;
  collaboratorContexts: Record<string, string>;
};

export type JobExecutor = (job: ScheduledJob, context: JobExecutionContext) => Promise<string>;

const DEFAULT_STATE: SchedulerState = { jobs: [], agentContexts: {} };

const INTERVAL_TO_MINUTES: Record<ScheduleInterval, number> = {
  '15m': 15,
  '30m': 30,
  '1h': 60,
  '3h': 180,
  '6h': 360,
  '12h': 720,
  '24h': 1440,
};

function nowIso() {
  return new Date().toISOString();
}

function generateJobId() {
  return `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function loadState(): Promise<SchedulerState> {
  try {
    const raw = await getSecureItem(SCHEDULER_STATE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as SchedulerState;
    return {
      jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
      agentContexts: parsed.agentContexts || {},
    };
  } catch {
    return DEFAULT_STATE;
  }
}

async function saveState(state: SchedulerState): Promise<void> {
  await setSecureItem(SCHEDULER_STATE_KEY, JSON.stringify(state));
}

function clampInterval(interval: ScheduleInterval): number {
  return INTERVAL_TO_MINUTES[interval] || 60;
}

export function getIntervalOptions(): ScheduleInterval[] {
  return Object.keys(INTERVAL_TO_MINUTES) as ScheduleInterval[];
}

export async function scheduleAgentJob(input: {
  title: string;
  agentId: string;
  collaborators?: string[];
  interval: ScheduleInterval;
  action: ScheduledAction;
  context?: string;
  startAt?: string;
}): Promise<ScheduledJob> {
  const state = await loadState();
  const intervalMinutes = clampInterval(input.interval);
  const createdAt = nowIso();
  const nextRunAt = input.startAt || new Date(Date.now() + intervalMinutes * 60 * 1000).toISOString();

  const job: ScheduledJob = {
    id: generateJobId(),
    title: input.title,
    agentId: input.agentId,
    collaborators: input.collaborators || [],
    interval: input.interval,
    intervalMinutes,
    action: input.action,
    context: input.context,
    createdAt,
    nextRunAt,
    runCount: 0,
    enabled: true,
  };

  state.jobs.push(job);
  if (input.context) {
    state.agentContexts[input.agentId] = input.context;
  }
  await saveState(state);
  return job;
}

export async function listAgentJobs(): Promise<ScheduledJob[]> {
  const state = await loadState();
  return [...state.jobs].sort((a, b) => a.nextRunAt.localeCompare(b.nextRunAt));
}

export async function cancelAgentJob(jobId: string): Promise<boolean> {
  const state = await loadState();
  const before = state.jobs.length;
  state.jobs = state.jobs.filter(j => j.id !== jobId);
  await saveState(state);
  return state.jobs.length < before;
}

export async function setAgentContext(agentId: string, context: string): Promise<void> {
  const state = await loadState();
  state.agentContexts[agentId] = context;
  await saveState(state);
}

export async function getAgentContext(agentId: string): Promise<string> {
  const state = await loadState();
  return state.agentContexts[agentId] || '';
}

export async function runDueAgentJobs(executor: JobExecutor): Promise<string[]> {
  const state = await loadState();
  const now = Date.now();
  const due = state.jobs
    .filter(j => j.enabled && new Date(j.nextRunAt).getTime() <= now)
    .sort((a, b) => a.nextRunAt.localeCompare(b.nextRunAt));

  const summaries: string[] = [];

  for (const job of due) {
    const collaboratorContexts: Record<string, string> = {};
    for (const c of job.collaborators) {
      collaboratorContexts[c] = state.agentContexts[c] || '';
    }

    const output = await executor(job, {
      agentContext: state.agentContexts[job.agentId] || job.context || '',
      collaboratorContexts,
    });

    const mergedContext = [
      state.agentContexts[job.agentId] || job.context || '',
      output,
    ]
      .filter(Boolean)
      .join('\n')
      .slice(-3000);

    state.agentContexts[job.agentId] = mergedContext;
    job.lastRunAt = nowIso();
    job.runCount += 1;
    job.nextRunAt = new Date(Date.now() + job.intervalMinutes * 60 * 1000).toISOString();

    summaries.push(`[${job.agentId}] ${job.title}: ${output}`);
  }

  await saveState(state);
  return summaries;
}
