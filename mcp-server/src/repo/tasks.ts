import { env } from '../env.js';
import { fromQuadrant, Quadrant, toQuadrant } from '../quadrant.js';
import { resolveGoal } from './goals.js';
import { resolveRole } from './roles.js';
import { supabase } from '../supabase.js';

export type TaskStatus = 'open' | 'completed' | 'archived' | 'all';
export type Period = 'today' | 'week' | 'month';

export type TaskRow = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  is_urgent: boolean;
  is_important: boolean;
  completed: boolean;
  completed_at: string | null;
  due_date: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ItemResult<T> = { id: string; success: boolean; error?: string; data?: T };

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function periodWindowDays(period: Period): number {
  if (period === 'today') return 0;
  if (period === 'week') return 7;
  return 30;
}

function quadrantOrFilter(quadrants: Quadrant[]): string {
  return quadrants
    .map((q) => {
      const { is_urgent, is_important } = fromQuadrant(q);
      return `and(is_urgent.eq.${is_urgent},is_important.eq.${is_important})`;
    })
    .join(',');
}

function sanitizeSearchTerm(term: string): string {
  return term.replace(/[,()%_]/g, ' ').trim();
}

async function taskIdsWithRole(roleIdentifier: string): Promise<string[]> {
  const role = await resolveRole(roleIdentifier);
  const { data, error } = await supabase.from('task_roles').select('task_id').eq('role_id', role.id);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => r.task_id);
}

async function taskIdsWithGoal(goalIdentifier: string): Promise<string[]> {
  const goal = await resolveGoal(goalIdentifier);
  const { data, error } = await supabase.from('task_goals').select('task_id').eq('goal_id', goal.id);
  if (error) throw new Error(error.message);
  return (data ?? []).map((g) => g.task_id);
}

async function attachRelations(tasks: TaskRow[]) {
  if (tasks.length === 0) return [];
  const taskIds = tasks.map((t) => t.id);

  const [taskRolesRes, taskGoalsRes] = await Promise.all([
    supabase.from('task_roles').select('task_id, role_id, roles(id, name)').in('task_id', taskIds),
    supabase.from('task_goals').select('task_id, goal_id, goals(id, title)').in('task_id', taskIds),
  ]);
  if (taskRolesRes.error) throw new Error(taskRolesRes.error.message);
  if (taskGoalsRes.error) throw new Error(taskGoalsRes.error.message);

  type RoleJoinRow = { task_id: string; roles: { id: string; name: string } | null };
  type GoalJoinRow = { task_id: string; goals: { id: string; title: string } | null };

  const roleRows = (taskRolesRes.data ?? []) as unknown as RoleJoinRow[];
  const goalRows = (taskGoalsRes.data ?? []) as unknown as GoalJoinRow[];

  return tasks.map((task) => ({
    id: task.id,
    title: task.title,
    notes: task.description || '',
    quadrant: toQuadrant(task.is_urgent, task.is_important),
    completed: task.completed,
    completed_at: task.completed_at,
    due_date: task.due_date,
    archived: !!task.archived_at,
    archived_at: task.archived_at,
    created_at: task.created_at,
    updated_at: task.updated_at,
    roles: roleRows.filter((r) => r.task_id === task.id && r.roles).map((r) => r.roles!),
    goals: goalRows.filter((g) => g.task_id === task.id && g.goals).map((g) => g.goals!),
  }));
}

export async function getOverview(period: Period) {
  const { data: tasks, error } = await supabase
    .from('tasks')
    .select('id, is_urgent, is_important, completed, due_date, archived_at')
    .eq('user_id', env.userId)
    .is('archived_at', null)
    .eq('completed', false);
  if (error) throw new Error(error.message);

  const open = tasks ?? [];
  const today = todayStr();
  const windowEnd = addDays(today, periodWindowDays(period));

  const byQuadrant: Record<Quadrant, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const task of open) {
    byQuadrant[toQuadrant(task.is_urgent, task.is_important)] += 1;
  }

  const overdue = open.filter((t) => t.due_date && t.due_date < today).length;
  const dueSoon = open.filter((t) => t.due_date && t.due_date >= today && t.due_date <= windowEnd).length;

  const taskIds = open.map((t) => t.id);
  const { data: roles, error: rolesError } = await supabase
    .from('roles')
    .select('id, name')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });
  if (rolesError) throw new Error(rolesError.message);

  let byRole: { role_id: string; role_name: string; open_count: number }[] = [];
  if (taskIds.length > 0 && roles && roles.length > 0) {
    const { data: taskRoles, error: taskRolesError } = await supabase
      .from('task_roles')
      .select('role_id, task_id')
      .in('task_id', taskIds);
    if (taskRolesError) throw new Error(taskRolesError.message);

    byRole = roles.map((role) => ({
      role_id: role.id,
      role_name: role.name,
      open_count: (taskRoles ?? []).filter((tr) => tr.role_id === role.id).length,
    }));
  }

  return {
    period,
    generated_at: new Date().toISOString(),
    open_task_count: open.length,
    by_quadrant: [1, 2, 3, 4].map((q) => ({
      quadrant: q,
      count: byQuadrant[q as Quadrant],
    })),
    by_role: byRole,
    overdue_count: overdue,
    due_soon_count: dueSoon,
  };
}

export async function listTasks(filter: {
  quadrant?: Quadrant[];
  role?: string;
  goal?: string;
  status?: TaskStatus;
  due_before?: string;
  query?: string;
  limit?: number;
  cursor?: string;
}) {
  const status = filter.status ?? 'open';
  const limit = Math.min(Math.max(filter.limit ?? 20, 1), 100);
  const offset = filter.cursor ? Number(Buffer.from(filter.cursor, 'base64').toString('utf8')) : 0;

  let query = supabase.from('tasks').select('*').eq('user_id', env.userId);

  if (status === 'open') {
    query = query.eq('completed', false).is('archived_at', null);
  } else if (status === 'completed') {
    query = query.eq('completed', true).is('archived_at', null);
  } else if (status === 'archived') {
    query = query.not('archived_at', 'is', null);
  }
  // 'all' applies no completed/archived filter.

  if (filter.quadrant && filter.quadrant.length > 0) {
    query = query.or(quadrantOrFilter(filter.quadrant));
  }
  if (filter.due_before) {
    query = query.lte('due_date', filter.due_before);
  }
  if (filter.query) {
    const term = sanitizeSearchTerm(filter.query);
    if (term) {
      query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
    }
  }

  if (filter.role) {
    const ids = await taskIdsWithRole(filter.role);
    if (ids.length === 0) return { tasks: [], next_cursor: null };
    query = query.in('id', ids);
  }
  if (filter.goal) {
    const ids = await taskIdsWithGoal(filter.goal);
    if (ids.length === 0) return { tasks: [], next_cursor: null };
    query = query.in('id', ids);
  }

  const { data, error } = await query
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw new Error(error.message);

  const tasks = await attachRelations((data ?? []) as TaskRow[]);
  const nextCursor = (data ?? []).length === limit ? Buffer.from(String(offset + limit)).toString('base64') : null;

  return { tasks, next_cursor: nextCursor };
}

export async function getTaskDetail(id: string) {
  const { data, error } = await supabase.from('tasks').select('*').eq('id', id).eq('user_id', env.userId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error(`No task found with id "${id}"`);

  const [withRelations] = await attachRelations([data as TaskRow]);

  const history: { event: string; at: string }[] = [{ event: 'created', at: data.created_at }];
  if (data.updated_at && data.updated_at !== data.created_at) {
    history.push({ event: 'updated', at: data.updated_at });
  }
  if (data.completed_at) history.push({ event: 'completed', at: data.completed_at });
  if (data.archived_at) history.push({ event: 'archived', at: data.archived_at });
  history.sort((a, b) => a.at.localeCompare(b.at));

  return { ...withRelations, history };
}

export type CreateTaskInput = {
  title: string;
  urgent?: boolean;
  important?: boolean;
  role?: string;
  goal?: string;
  due_date?: string;
  notes?: string;
};

export async function createTasks(inputs: CreateTaskInput[]): Promise<ItemResult<unknown>[]> {
  const results: ItemResult<unknown>[] = [];

  for (const input of inputs) {
    try {
      const { data: task, error } = await supabase
        .from('tasks')
        .insert({
          user_id: env.userId,
          title: input.title,
          description: input.notes ?? '',
          is_urgent: input.urgent ?? false,
          is_important: input.important ?? false,
          due_date: input.due_date ?? null,
        })
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!task) throw new Error('Insert returned no row');

      if (input.role) {
        const role = await resolveRole(input.role);
        const { error: roleError } = await supabase.from('task_roles').insert({ task_id: task.id, role_id: role.id });
        if (roleError) throw new Error(`Task created but failed to attach role: ${roleError.message}`);
      }
      if (input.goal) {
        const goal = await resolveGoal(input.goal);
        const { error: goalError } = await supabase.from('task_goals').insert({ task_id: task.id, goal_id: goal.id });
        if (goalError) throw new Error(`Task created but failed to attach goal: ${goalError.message}`);
      }

      const [detail] = await attachRelations([task as TaskRow]);
      results.push({ id: task.id, success: true, data: detail });
    } catch (err) {
      results.push({ id: '', success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return results;
}

export type UpdateTaskInput = {
  id: string;
  title?: string;
  urgent?: boolean;
  important?: boolean;
  role?: string | null;
  goal?: string | null;
  due_date?: string | null;
  notes?: string;
};

export async function updateTasks(updates: UpdateTaskInput[]): Promise<ItemResult<unknown>[]> {
  const results: ItemResult<unknown>[] = [];

  for (const update of updates) {
    try {
      const patch: Record<string, unknown> = {};
      if (update.title !== undefined) patch.title = update.title;
      if (update.notes !== undefined) patch.description = update.notes;
      if (update.urgent !== undefined) patch.is_urgent = update.urgent;
      if (update.important !== undefined) patch.is_important = update.important;
      if (update.due_date !== undefined) patch.due_date = update.due_date;

      let task;
      if (Object.keys(patch).length > 0) {
        const { data, error } = await supabase
          .from('tasks')
          .update(patch)
          .eq('id', update.id)
          .eq('user_id', env.userId)
          .select()
          .maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) throw new Error(`No task found with id "${update.id}"`);
        task = data;
      } else {
        const { data, error } = await supabase
          .from('tasks')
          .select('*')
          .eq('id', update.id)
          .eq('user_id', env.userId)
          .maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) throw new Error(`No task found with id "${update.id}"`);
        task = data;
      }

      if (update.role !== undefined) {
        const { error: delError } = await supabase.from('task_roles').delete().eq('task_id', update.id);
        if (delError) throw new Error(delError.message);
        if (update.role) {
          const role = await resolveRole(update.role);
          const { error: insError } = await supabase.from('task_roles').insert({ task_id: update.id, role_id: role.id });
          if (insError) throw new Error(insError.message);
        }
      }
      if (update.goal !== undefined) {
        const { error: delError } = await supabase.from('task_goals').delete().eq('task_id', update.id);
        if (delError) throw new Error(delError.message);
        if (update.goal) {
          const goal = await resolveGoal(update.goal);
          const { error: insError } = await supabase.from('task_goals').insert({ task_id: update.id, goal_id: goal.id });
          if (insError) throw new Error(insError.message);
        }
      }

      const [detail] = await attachRelations([task as TaskRow]);
      results.push({ id: update.id, success: true, data: detail });
    } catch (err) {
      results.push({ id: update.id, success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return results;
}

export async function completeTasks(ids: string[], done: boolean): Promise<ItemResult<unknown>[]> {
  const results: ItemResult<unknown>[] = [];

  for (const id of ids) {
    try {
      const { data: existing, error: fetchError } = await supabase
        .from('tasks')
        .select('archived_at')
        .eq('id', id)
        .eq('user_id', env.userId)
        .maybeSingle();
      if (fetchError) throw new Error(fetchError.message);
      if (!existing) throw new Error(`No task found with id "${id}"`);
      if (existing.archived_at) throw new Error('Task is archived; restore it before completing or reopening it');

      const { data, error } = await supabase
        .from('tasks')
        .update({ completed: done, completed_at: done ? new Date().toISOString() : null })
        .eq('id', id)
        .eq('user_id', env.userId)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);

      const [detail] = await attachRelations([data as TaskRow]);
      results.push({ id, success: true, data: detail });
    } catch (err) {
      results.push({ id, success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return results;
}

export async function archiveTasks(ids: string[], restore: boolean): Promise<ItemResult<unknown>[]> {
  const results: ItemResult<unknown>[] = [];

  for (const id of ids) {
    try {
      const { data, error } = await supabase
        .from('tasks')
        .update({ archived_at: restore ? null : new Date().toISOString() })
        .eq('id', id)
        .eq('user_id', env.userId)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error(`No task found with id "${id}"`);

      const [detail] = await attachRelations([data as TaskRow]);
      results.push({ id, success: true, data: detail });
    } catch (err) {
      results.push({ id, success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return results;
}
