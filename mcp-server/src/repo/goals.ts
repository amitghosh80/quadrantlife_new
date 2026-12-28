import { env } from '../env.js';
import { resolveRole } from './roles.js';
import { isUuid, supabase } from '../supabase.js';

export type GoalStatus = 'active' | 'completed' | 'archived';

export type Goal = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  role_id: string | null;
  target_date: string | null;
  status: GoalStatus;
  is_active: boolean;
};

export async function resolveGoal(identifier: string): Promise<Goal> {
  const query = isUuid(identifier)
    ? supabase.from('goals').select('*').eq('id', identifier).eq('user_id', env.userId).maybeSingle()
    : supabase.from('goals').select('*').eq('user_id', env.userId).ilike('title', identifier).maybeSingle();

  const { data, error } = await query;
  if (error) throw new Error(`Failed to resolve goal "${identifier}": ${error.message}`);
  if (!data) throw new Error(`No goal found matching "${identifier}"`);
  return data as Goal;
}

export async function listGoalsWithProgress(filter: { role?: string; status?: GoalStatus | 'all' }) {
  let query = supabase.from('goals').select('*').eq('user_id', env.userId).order('created_at', { ascending: true });

  if (filter.status && filter.status !== 'all') {
    query = query.eq('status', filter.status);
  }
  if (filter.role) {
    const role = await resolveRole(filter.role);
    query = query.eq('role_id', role.id);
  }

  const { data: goals, error } = await query;
  if (error) throw new Error(error.message);
  if (!goals || goals.length === 0) return [];

  const goalIds = goals.map((g) => g.id);
  const { data: taskGoals, error: taskGoalsError } = await supabase
    .from('task_goals')
    .select('goal_id, task_id')
    .in('goal_id', goalIds);
  if (taskGoalsError) throw new Error(taskGoalsError.message);

  const taskIds = [...new Set((taskGoals ?? []).map((tg) => tg.task_id))];
  const tasksResult = taskIds.length
    ? await supabase.from('tasks').select('id, completed, archived_at').in('id', taskIds)
    : { data: [] as { id: string; completed: boolean; archived_at: string | null }[], error: null };
  if (tasksResult.error) throw new Error(tasksResult.error.message);

  const taskById = new Map((tasksResult.data ?? []).map((t) => [t.id, t]));

  return goals.map((goal) => {
    const linkedTaskIds = (taskGoals ?? []).filter((tg) => tg.goal_id === goal.id).map((tg) => tg.task_id);
    const linkedTasks = linkedTaskIds.map((id) => taskById.get(id)).filter((t) => t && !t.archived_at) as {
      id: string;
      completed: boolean;
    }[];
    const total = linkedTasks.length;
    const done = linkedTasks.filter((t) => t.completed).length;

    return {
      id: goal.id,
      title: goal.title,
      description: goal.description,
      role_id: goal.role_id,
      target_date: goal.target_date,
      status: goal.status as GoalStatus,
      task_count: total,
      completed_task_count: done,
      progress_percent: total > 0 ? Math.round((done / total) * 100) : null,
    };
  });
}

export async function upsertGoal(input: {
  id?: string;
  role?: string;
  title: string;
  target_date?: string | null;
  status?: GoalStatus;
}): Promise<Goal> {
  let roleId: string | null | undefined;
  if (input.role) {
    const role = await resolveRole(input.role);
    roleId = role.id;
  }

  if (input.id) {
    const update: Record<string, unknown> = { title: input.title };
    if (roleId !== undefined) update.role_id = roleId;
    if (input.target_date !== undefined) update.target_date = input.target_date;
    if (input.status) update.status = input.status;

    const { data, error } = await supabase
      .from('goals')
      .update(update)
      .eq('id', input.id)
      .eq('user_id', env.userId)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error(`No goal found with id "${input.id}"`);
    return data as Goal;
  }

  const { data, error } = await supabase
    .from('goals')
    .insert({
      user_id: env.userId,
      title: input.title,
      role_id: roleId ?? null,
      target_date: input.target_date ?? null,
      status: input.status ?? 'active',
    })
    .select()
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as Goal;
}
