import { isUuid, supabase } from '../supabase.js';

export type Role = {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  sort_order: number;
  is_active: boolean;
};

// Roles are shared, predefined system data (not scoped to one user) — see
// the "Anyone can view roles" policy in the roles migration. upsert_role
// therefore edits a table every QuadrantLife user reads from.
export async function resolveRole(identifier: string): Promise<Role> {
  const query = isUuid(identifier)
    ? supabase.from('roles').select('*').eq('id', identifier).maybeSingle()
    : supabase.from('roles').select('*').ilike('name', identifier).maybeSingle();

  const { data, error } = await query;
  if (error) throw new Error(`Failed to resolve role "${identifier}": ${error.message}`);
  if (!data) throw new Error(`No role found matching "${identifier}"`);
  return data as Role;
}

export async function listRolesWithOpenCounts(includeArchived: boolean) {
  let rolesQuery = supabase.from('roles').select('*').order('sort_order', { ascending: true });
  if (!includeArchived) {
    rolesQuery = rolesQuery.eq('is_active', true);
  }

  const { data: roles, error: rolesError } = await rolesQuery;
  if (rolesError) throw new Error(rolesError.message);
  if (!roles || roles.length === 0) return [];

  const roleIds = roles.map((r) => r.id);
  const { data: taskRoles, error: taskRolesError } = await supabase
    .from('task_roles')
    .select('role_id, task_id')
    .in('role_id', roleIds);
  if (taskRolesError) throw new Error(taskRolesError.message);

  const taskIds = [...new Set((taskRoles ?? []).map((tr) => tr.task_id))];
  const tasksResult = taskIds.length
    ? await supabase.from('tasks').select('id, completed, archived_at').in('id', taskIds)
    : { data: [] as { id: string; completed: boolean; archived_at: string | null }[], error: null };
  if (tasksResult.error) throw new Error(tasksResult.error.message);

  const openTaskIds = new Set(
    (tasksResult.data ?? []).filter((t) => !t.completed && !t.archived_at).map((t) => t.id)
  );

  return roles.map((role) => ({
    id: role.id,
    name: role.name,
    description: role.description,
    is_active: role.is_active,
    open_task_count: (taskRoles ?? []).filter((tr) => tr.role_id === role.id && openTaskIds.has(tr.task_id))
      .length,
  }));
}

export async function upsertRole(input: { id?: string; name: string; description: string }): Promise<Role> {
  if (input.id) {
    const { data, error } = await supabase
      .from('roles')
      .update({ name: input.name, description: input.description })
      .eq('id', input.id)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error(`No role found with id "${input.id}"`);
    return data as Role;
  }

  const { data: existing, error: findError } = await supabase
    .from('roles')
    .select('*')
    .ilike('name', input.name)
    .maybeSingle();
  if (findError) throw new Error(findError.message);

  if (existing) {
    const { data, error } = await supabase
      .from('roles')
      .update({ description: input.description })
      .eq('id', existing.id)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data as Role;
  }

  const { data: maxRow, error: maxError } = await supabase
    .from('roles')
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (maxError) throw new Error(maxError.message);

  const { data, error } = await supabase
    .from('roles')
    .insert({
      name: input.name,
      description: input.description,
      icon: 'Circle',
      color: '#6B7280',
      sort_order: (maxRow?.sort_order ?? 0) + 1,
      is_active: true,
    })
    .select()
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as Role;
}
