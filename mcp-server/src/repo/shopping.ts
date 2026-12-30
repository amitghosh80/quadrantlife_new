import { env } from '../env.js';
import { supabase } from '../supabase.js';
import type { ItemResult } from './tasks.js';

export type ShoppingCategory = 'produce' | 'dairy' | 'meat' | 'bakery' | 'frozen' | 'pantry' | 'household' | 'other';
export type ShoppingStatus = 'open' | 'purchased' | 'archived' | 'all';

export type ShoppingItemRow = {
  id: string;
  user_id: string;
  name: string;
  quantity: number;
  unit: string;
  category: ShoppingCategory;
  notes: string;
  purchased: boolean;
  purchased_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

function sanitizeSearchTerm(term: string): string {
  return term.replace(/[,()%_]/g, ' ').trim();
}

function toPublicItem(row: ShoppingItemRow) {
  return {
    id: row.id,
    name: row.name,
    quantity: row.quantity,
    unit: row.unit,
    category: row.category,
    notes: row.notes,
    purchased: row.purchased,
    purchased_at: row.purchased_at,
    archived: !!row.archived_at,
    archived_at: row.archived_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function listShoppingItems(filter: {
  status?: ShoppingStatus;
  category?: ShoppingCategory;
  query?: string;
  limit?: number;
  cursor?: string;
}) {
  const status = filter.status ?? 'open';
  const limit = Math.min(Math.max(filter.limit ?? 50, 1), 100);
  const offset = filter.cursor ? Number(Buffer.from(filter.cursor, 'base64').toString('utf8')) : 0;

  let query = supabase.from('shopping_items').select('*').eq('user_id', env.userId);

  if (status === 'open') {
    query = query.eq('purchased', false).is('archived_at', null);
  } else if (status === 'purchased') {
    query = query.eq('purchased', true).is('archived_at', null);
  } else if (status === 'archived') {
    query = query.not('archived_at', 'is', null);
  }
  // 'all' applies no purchased/archived filter.

  if (filter.category) {
    query = query.eq('category', filter.category);
  }
  if (filter.query) {
    const term = sanitizeSearchTerm(filter.query);
    if (term) {
      query = query.or(`name.ilike.%${term}%,notes.ilike.%${term}%`);
    }
  }

  const { data, error } = await query
    .order('created_at', { ascending: true })
    .range(offset, offset + limit - 1);
  if (error) throw new Error(error.message);

  const items = ((data ?? []) as ShoppingItemRow[]).map(toPublicItem);
  const nextCursor = (data ?? []).length === limit ? Buffer.from(String(offset + limit)).toString('base64') : null;

  return { items, next_cursor: nextCursor };
}

export type CreateShoppingItemInput = {
  name: string;
  quantity?: number;
  unit?: string;
  category?: ShoppingCategory;
  notes?: string;
};

export async function createShoppingItems(inputs: CreateShoppingItemInput[]): Promise<ItemResult<unknown>[]> {
  const results: ItemResult<unknown>[] = [];

  for (const input of inputs) {
    try {
      const { data, error } = await supabase
        .from('shopping_items')
        .insert({
          user_id: env.userId,
          name: input.name,
          quantity: input.quantity ?? 1,
          unit: input.unit ?? '',
          category: input.category ?? 'other',
          notes: input.notes ?? '',
        })
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error('Insert returned no row');

      results.push({ id: data.id, success: true, data: toPublicItem(data as ShoppingItemRow) });
    } catch (err) {
      results.push({ id: '', success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return results;
}

export type UpdateShoppingItemInput = {
  id: string;
  name?: string;
  quantity?: number;
  unit?: string;
  category?: ShoppingCategory;
  notes?: string;
};

export async function updateShoppingItems(updates: UpdateShoppingItemInput[]): Promise<ItemResult<unknown>[]> {
  const results: ItemResult<unknown>[] = [];

  for (const update of updates) {
    try {
      const patch: Record<string, unknown> = {};
      if (update.name !== undefined) patch.name = update.name;
      if (update.quantity !== undefined) patch.quantity = update.quantity;
      if (update.unit !== undefined) patch.unit = update.unit;
      if (update.category !== undefined) patch.category = update.category;
      if (update.notes !== undefined) patch.notes = update.notes;

      if (Object.keys(patch).length === 0) {
        const { data, error } = await supabase
          .from('shopping_items')
          .select('*')
          .eq('id', update.id)
          .eq('user_id', env.userId)
          .maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) throw new Error(`No shopping item found with id "${update.id}"`);
        results.push({ id: update.id, success: true, data: toPublicItem(data as ShoppingItemRow) });
        continue;
      }

      const { data, error } = await supabase
        .from('shopping_items')
        .update(patch)
        .eq('id', update.id)
        .eq('user_id', env.userId)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error(`No shopping item found with id "${update.id}"`);

      results.push({ id: update.id, success: true, data: toPublicItem(data as ShoppingItemRow) });
    } catch (err) {
      results.push({ id: update.id, success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return results;
}

export async function completeShoppingItems(ids: string[], purchased: boolean): Promise<ItemResult<unknown>[]> {
  const results: ItemResult<unknown>[] = [];

  for (const id of ids) {
    try {
      const { data: existing, error: fetchError } = await supabase
        .from('shopping_items')
        .select('archived_at')
        .eq('id', id)
        .eq('user_id', env.userId)
        .maybeSingle();
      if (fetchError) throw new Error(fetchError.message);
      if (!existing) throw new Error(`No shopping item found with id "${id}"`);
      if (existing.archived_at) throw new Error('Item is archived; restore it before marking it purchased or not');

      const { data, error } = await supabase
        .from('shopping_items')
        .update({ purchased, purchased_at: purchased ? new Date().toISOString() : null })
        .eq('id', id)
        .eq('user_id', env.userId)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);

      results.push({ id, success: true, data: toPublicItem(data as ShoppingItemRow) });
    } catch (err) {
      results.push({ id, success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return results;
}

export async function archiveShoppingItems(ids: string[], restore: boolean): Promise<ItemResult<unknown>[]> {
  const results: ItemResult<unknown>[] = [];

  for (const id of ids) {
    try {
      const { data, error } = await supabase
        .from('shopping_items')
        .update({ archived_at: restore ? null : new Date().toISOString() })
        .eq('id', id)
        .eq('user_id', env.userId)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error(`No shopping item found with id "${id}"`);

      results.push({ id, success: true, data: toPublicItem(data as ShoppingItemRow) });
    } catch (err) {
      results.push({ id, success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return results;
}
