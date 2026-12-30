import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ShoppingCategory, ShoppingItem } from '../types';
import { Plus, CreditCard as Edit2, Trash2, Check, ShoppingCart, X, ListChecks } from 'lucide-react';

const CATEGORIES: { value: ShoppingCategory; label: string }[] = [
  { value: 'produce', label: 'Produce' },
  { value: 'dairy', label: 'Dairy' },
  { value: 'meat', label: 'Meat & Seafood' },
  { value: 'bakery', label: 'Bakery' },
  { value: 'frozen', label: 'Frozen' },
  { value: 'pantry', label: 'Pantry' },
  { value: 'household', label: 'Household' },
  { value: 'other', label: 'Other' },
];

function formatQuantity(item: ShoppingItem): string {
  const qty = Number(item.quantity) === 1 ? '' : `${item.quantity} `;
  return `${qty}${item.unit}`.trim();
}

export function ShoppingList() {
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [quickAddText, setQuickAddText] = useState('');
  const [isAddingDetailed, setIsAddingDetailed] = useState(false);
  const [editingItem, setEditingItem] = useState<ShoppingItem | null>(null);
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('');
  const [category, setCategory] = useState<ShoppingCategory>('other');
  const [notes, setNotes] = useState('');
  const [showPurchased, setShowPurchased] = useState(false);

  useEffect(() => {
    loadItems();
  }, []);

  async function loadItems() {
    try {
      const { data, error } = await supabase
        .from('shopping_items')
        .select('*')
        .is('archived_at', null)
        .order('created_at', { ascending: true });

      if (error) throw error;
      setItems((data || []) as ShoppingItem[]);
    } catch (error) {
      console.error('Error loading shopping items:', error);
    } finally {
      setLoading(false);
    }
  }

  function resetForm() {
    setName('');
    setQuantity('1');
    setUnit('');
    setCategory('other');
    setNotes('');
    setIsAddingDetailed(false);
    setEditingItem(null);
  }

  async function handleQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = quickAddText.trim();
    if (!trimmed) return;

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { error } = await supabase.from('shopping_items').insert([
        { user_id: user.id, name: trimmed, quantity: 1, unit: '', category: 'other', notes: '' },
      ]);
      if (error) throw error;

      setQuickAddText('');
      loadItems();
    } catch (error) {
      console.error('Error adding shopping item:', error);
    }
  }

  async function handleDetailedSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;

    const parsedQuantity = Number(quantity);
    const payload = {
      name: name.trim(),
      quantity: Number.isFinite(parsedQuantity) && parsedQuantity > 0 ? parsedQuantity : 1,
      unit: unit.trim(),
      category,
      notes: notes.trim(),
    };

    try {
      if (editingItem) {
        const { error } = await supabase
          .from('shopping_items')
          .update(payload)
          .eq('id', editingItem.id);
        if (error) throw error;
      } else {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        const { error } = await supabase.from('shopping_items').insert([{ ...payload, user_id: user.id }]);
        if (error) throw error;
      }

      resetForm();
      loadItems();
    } catch (error) {
      console.error('Error saving shopping item:', error);
    }
  }

  function startEdit(item: ShoppingItem) {
    setEditingItem(item);
    setName(item.name);
    setQuantity(String(item.quantity));
    setUnit(item.unit);
    setCategory(item.category);
    setNotes(item.notes);
    setIsAddingDetailed(true);
  }

  async function togglePurchased(item: ShoppingItem) {
    try {
      const purchased = !item.purchased;
      const { error } = await supabase
        .from('shopping_items')
        .update({ purchased, purchased_at: purchased ? new Date().toISOString() : null })
        .eq('id', item.id);
      if (error) throw error;
      loadItems();
    } catch (error) {
      console.error('Error updating shopping item:', error);
    }
  }

  async function deleteItem(id: string) {
    try {
      const { error } = await supabase.from('shopping_items').delete().eq('id', id);
      if (error) throw error;
      loadItems();
    } catch (error) {
      console.error('Error deleting shopping item:', error);
    }
  }

  async function clearPurchased() {
    const purchasedIds = items.filter((i) => i.purchased).map((i) => i.id);
    if (purchasedIds.length === 0) return;
    if (!confirm(`Remove ${purchasedIds.length} purchased item${purchasedIds.length === 1 ? '' : 's'} from the list?`)) {
      return;
    }

    try {
      const { error } = await supabase.from('shopping_items').delete().in('id', purchasedIds);
      if (error) throw error;
      loadItems();
    } catch (error) {
      console.error('Error clearing purchased items:', error);
    }
  }

  const openItems = useMemo(() => items.filter((i) => !i.purchased), [items]);
  const purchasedItems = useMemo(() => items.filter((i) => i.purchased), [items]);

  const groupedOpenItems = useMemo(() => {
    const groups = new Map<ShoppingCategory, ShoppingItem[]>();
    for (const item of openItems) {
      const list = groups.get(item.category) ?? [];
      list.push(item);
      groups.set(item.category, list);
    }
    return CATEGORIES.map((c) => ({ category: c.value, label: c.label, items: groups.get(c.value) ?? [] })).filter(
      (g) => g.items.length > 0
    );
  }, [openItems]);

  if (loading) {
    return <div className="text-center py-8 text-gray-500">Loading shopping list...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <ShoppingCart className="w-6 h-6 text-blue-600" />
          <h2 className="text-2xl font-bold text-gray-900">Shopping List</h2>
        </div>
        {openItems.length > 0 && (
          <span className="text-sm text-gray-500">
            {openItems.length} item{openItems.length === 1 ? '' : 's'} left
          </span>
        )}
      </div>

      <form onSubmit={handleQuickAdd} className="flex gap-2">
        <input
          type="text"
          value={quickAddText}
          onChange={(e) => setQuickAddText(e.target.value)}
          placeholder="Add an item, e.g. Milk"
          aria-label="Add an item"
          className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        />
        <button
          type="submit"
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add
        </button>
        <button
          type="button"
          onClick={() => (isAddingDetailed ? resetForm() : setIsAddingDetailed(true))}
          className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors border border-gray-300"
        >
          {isAddingDetailed ? 'Cancel' : 'Details'}
        </button>
      </form>

      {isAddingDetailed && (
        <form onSubmit={handleDetailedSubmit} className="bg-white p-6 rounded-lg shadow-sm border-2 border-blue-200">
          <h3 className="text-lg font-semibold mb-4">{editingItem ? 'Edit Item' : 'Add Item with Details'}</h3>
          <div className="space-y-4">
            <div>
              <label htmlFor="item-name" className="block text-sm font-medium text-gray-700 mb-1">
                Item *
              </label>
              <input
                type="text"
                id="item-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="item-quantity" className="block text-sm font-medium text-gray-700 mb-1">
                  Quantity
                </label>
                <input
                  type="number"
                  id="item-quantity"
                  min="0.01"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
              <div>
                <label htmlFor="item-unit" className="block text-sm font-medium text-gray-700 mb-1">
                  Unit (optional)
                </label>
                <input
                  type="text"
                  id="item-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="e.g. lbs, boxes"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
            </div>
            <div>
              <label htmlFor="item-category" className="block text-sm font-medium text-gray-700 mb-1">
                Category
              </label>
              <select
                id="item-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ShoppingCategory)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="item-notes" className="block text-sm font-medium text-gray-700 mb-1">
                Notes (optional)
              </label>
              <input
                type="text"
                id="item-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. brand, size"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                {editingItem ? 'Save Changes' : 'Add Item'}
              </button>
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      )}

      {openItems.length === 0 && purchasedItems.length === 0 && (
        <div className="text-center py-12 bg-gray-50 rounded-lg border-2 border-dashed border-gray-300">
          <ShoppingCart className="w-12 h-12 text-gray-400 mx-auto mb-3" />
          <p className="text-gray-600 mb-2">Your shopping list is empty</p>
          <p className="text-sm text-gray-500">Add an item above to get started</p>
        </div>
      )}

      {groupedOpenItems.map((group) => (
        <div key={group.category}>
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-2">{group.label}</h3>
          <div className="space-y-2">
            {group.items.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 bg-white p-3 rounded-lg shadow-sm border border-gray-200 group"
              >
                <button
                  onClick={() => togglePurchased(item)}
                  className="flex-shrink-0 w-5 h-5 rounded border-2 border-gray-300 hover:border-green-500 flex items-center justify-center transition-colors"
                  title="Mark as purchased"
                  aria-label={`Mark ${item.name} as purchased`}
                >
                  <Check className="w-3.5 h-3.5 text-transparent" />
                </button>
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="font-medium text-gray-900">{item.name}</span>
                    {formatQuantity(item) && (
                      <span className="text-sm text-gray-500">{formatQuantity(item)}</span>
                    )}
                  </div>
                  {item.notes && <p className="text-xs text-gray-500 mt-0.5">{item.notes}</p>}
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => startEdit(item)}
                    className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                    title="Edit item"
                    aria-label={`Edit ${item.name}`}
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => deleteItem(item.id)}
                    className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                    title="Delete item"
                    aria-label={`Delete ${item.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      {purchasedItems.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <button
              onClick={() => setShowPurchased((v) => !v)}
              className="flex items-center gap-2 text-sm font-semibold text-gray-500 hover:text-gray-700 transition-colors"
            >
              <ListChecks className="w-4 h-4" />
              {showPurchased ? 'Hide' : 'Show'} purchased ({purchasedItems.length})
            </button>
            <button
              onClick={clearPurchased}
              className="flex items-center gap-1 text-sm text-red-600 hover:text-red-700 transition-colors"
            >
              <X className="w-4 h-4" />
              Clear purchased
            </button>
          </div>

          {showPurchased && (
            <div className="space-y-2">
              {purchasedItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 bg-gray-50 p-3 rounded-lg border border-gray-200 group"
                >
                  <button
                    onClick={() => togglePurchased(item)}
                    className="flex-shrink-0 w-5 h-5 rounded border-2 border-green-500 bg-green-500 flex items-center justify-center transition-colors"
                    title="Mark as not purchased"
                    aria-label={`Mark ${item.name} as not purchased`}
                  >
                    <Check className="w-3.5 h-3.5 text-white" />
                  </button>
                  <div className="flex-1 min-w-0">
                    <span className="text-gray-500 line-through">{item.name}</span>
                    {formatQuantity(item) && (
                      <span className="text-sm text-gray-400 line-through ml-2">{formatQuantity(item)}</span>
                    )}
                  </div>
                  <button
                    onClick={() => deleteItem(item.id)}
                    className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors opacity-0 group-hover:opacity-100"
                    title="Delete item"
                    aria-label={`Delete ${item.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
