import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
  Database,
  RefreshCw,
  Search,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  Circle,
  Table2,
  AlertTriangle,
} from 'lucide-react';

type TableKey = 'tasks' | 'goals' | 'shopping_items' | 'weekly_plans';

type TableRow = Record<string, unknown>;

const TABLES: { key: TableKey; label: string; description: string; preferredColumns: string[] }[] = [
  {
    key: 'tasks',
    label: 'Tasks',
    description: 'Every task with its quadrant, completion status and due date',
    preferredColumns: [
      'title',
      'description',
      'quadrant',
      'completed',
      'completed_at',
      'due_date',
      'created_at',
      'updated_at',
      'id',
      'user_id',
    ],
  },
  {
    key: 'goals',
    label: 'Goals',
    description: 'Your goals and whether each one is still active',
    preferredColumns: [
      'title',
      'description',
      'is_active',
      'created_at',
      'updated_at',
      'id',
      'user_id',
    ],
  },
  {
    key: 'shopping_items',
    label: 'Shopping List',
    description: 'Items on your shopping list, purchased or not',
    preferredColumns: [
      'name',
      'quantity',
      'unit',
      'category',
      'notes',
      'purchased',
      'purchased_at',
      'created_at',
      'updated_at',
      'id',
      'user_id',
    ],
  },
  {
    key: 'weekly_plans',
    label: 'Weekly Plans',
    description: 'Completed weekly planning sessions and their notes',
    preferredColumns: [
      'week_start_date',
      'completed_at',
      'notes',
      'created_at',
      'id',
      'user_id',
    ],
  },
];

const QUADRANT_LABELS: Record<string, string> = {
  '1': 'Q1 · Urgent & Important',
  '2': 'Q2 · Not Urgent & Important',
  '3': 'Q3 · Urgent & Not Important',
  '4': 'Q4 · Not Urgent & Not Important',
};

function formatDate(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCell(table: TableKey, column: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (column === 'quadrant') return QUADRANT_LABELS[String(value)] ?? String(value);
  if (column.endsWith('_at') || column.endsWith('_date')) return formatDate(value);
  if (column === 'id' || column === 'user_id') {
    const text = String(value);
    return text.length > 13 ? `${text.slice(0, 13)}…` : text;
  }
  const text = String(value);
  return text.length > 60 ? `${text.slice(0, 60)}…` : text;
}

function orderColumns(rows: TableRow[], preferred: string[]): string[] {
  const seen = new Set<string>();
  rows.forEach((row) => Object.keys(row).forEach((key) => seen.add(key)));
  const ordered = [
    ...preferred.filter((col) => seen.has(col)),
    ...Array.from(seen).filter((col) => !preferred.includes(col)),
  ];
  return ordered;
}

export function DataBrowser() {
  const [activeTable, setActiveTable] = useState<TableKey>('tasks');
  const [rows, setRows] = useState<TableRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  const tableMeta = TABLES.find((t) => t.key === activeTable)!;

  async function loadTable(key: TableKey) {
    setLoading(true);
    setError(null);
    setExpandedRowId(null);
    try {
      const { data, error: fetchError } = await supabase
        .from(key)
        .select('*')
        .order('created_at', { ascending: false })
        .range(0, 999);

      if (fetchError) throw fetchError;
      setRows((data ?? []) as unknown as TableRow[]);
    } catch (err) {
      console.error(`Error loading ${key}:`, err);
      setError('Could not load this data. Please try refreshing.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTable(activeTable);
    setSearch('');
  }, [activeTable]);

  const columns = useMemo(
    () => orderColumns(rows, tableMeta.preferredColumns),
    [rows, tableMeta]
  );

  const filteredRows = useMemo(() => {
    if (!search.trim()) return rows;
    const needle = search.toLowerCase();
    return rows.filter((row) =>
      Object.values(row).some((value) =>
        String(value ?? '').toLowerCase().includes(needle)
      )
    );
  }, [rows, search]);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center">
          <Database className="w-5 h-5 text-blue-600" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900 leading-tight">Data Browser</h1>
          <p className="text-sm text-gray-500">
            Browse the records stored in your account, table by table
          </p>
        </div>
      </div>

      <div
        className="flex flex-col sm:flex-row gap-2 mb-4"
        role="tablist"
        aria-label="Database tables"
      >
        {TABLES.map((table) => (
          <button
            key={table.key}
            role="tab"
            aria-selected={activeTable === table.key}
            onClick={() => setActiveTable(table.key)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-medium text-sm transition-all ${
              activeTable === table.key
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
            }`}
          >
            <Table2 className="w-4 h-4" aria-hidden="true" />
            {table.label}
            {!loading && activeTable === table.key && (
              <span
                className={`text-xs px-1.5 py-0.5 rounded-full ${
                  activeTable === table.key
                    ? 'bg-blue-500 text-white'
                    : 'bg-gray-100 text-gray-500'
                }`}
              >
                {rows.length}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3 border-b border-gray-100">
          <p className="text-sm text-gray-500 flex-1">{tableMeta.description}</p>
          <div className="relative">
            <Search
              className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search rows..."
              aria-label="Search rows"
              className="pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-lg w-full sm:w-56 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
          <button
            onClick={() => loadTable(activeTable)}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
          >
            <RefreshCw
              className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="py-16 text-center text-gray-500">Loading records...</div>
        ) : error ? (
          <div className="py-16 text-center">
            <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto mb-3" aria-hidden="true" />
            <p className="text-gray-700">{error}</p>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="py-16 text-center text-gray-500">
            {search
              ? 'No rows match your search.'
              : 'No records yet. Anything you add in the app will show up here.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th scope="col" className="w-8 px-2 py-2.5" aria-label="Expand row" />
                  {columns.map((col) => (
                    <th
                      key={col}
                      scope="col"
                      className="px-4 py-2.5 text-left font-semibold text-gray-600 whitespace-nowrap"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, index) => {
                  const rowId = String(row.id ?? index);
                  const isExpanded = expandedRowId === rowId;
                  return (
                    <Row
                      key={rowId}
                      row={row}
                      columns={columns}
                      activeTable={activeTable}
                      isExpanded={isExpanded}
                      onToggle={() => setExpandedRowId(isExpanded ? null : rowId)}
                      zebra={index % 2 === 0}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !error && (
          <div className="px-4 py-2.5 border-t border-gray-100 text-xs text-gray-400">
            Showing {filteredRows.length} of {rows.length} rows. Click any row to see all of its
            stored fields.
          </div>
        )}
      </div>
    </section>
  );
}

function Row({
  row,
  columns,
  activeTable,
  isExpanded,
  onToggle,
  zebra,
}: {
  row: TableRow;
  columns: string[];
  activeTable: TableKey;
  isExpanded: boolean;
  onToggle: () => void;
  zebra: boolean;
}) {
  const completed = row.completed === true;
  return (
    <>
      <tr
        onClick={onToggle}
        className={`cursor-pointer transition-colors hover:bg-blue-50 ${
          isExpanded ? 'bg-blue-50' : zebra ? 'bg-white' : 'bg-gray-50/50'
        }`}
      >
        <td className="px-2 py-2.5 text-gray-400">
          {isExpanded ? (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          )}
        </td>
        {columns.map((col) => (
          <td key={col} className="px-4 py-2.5 text-gray-700 max-w-xs">
            {col === 'completed' ? (
              <span className="inline-flex items-center gap-1.5">
                {completed ? (
                  <CheckCircle2 className="w-4 h-4 text-green-600" aria-hidden="true" />
                ) : (
                  <Circle className="w-4 h-4 text-gray-300" aria-hidden="true" />
                )}
                {completed ? 'Done' : 'Open'}
              </span>
            ) : col === 'is_active' ? (
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                  row[col]
                    ? 'bg-green-100 text-green-700'
                    : 'bg-gray-100 text-gray-500'
                }`}
              >
                {row[col] ? 'Active' : 'Archived'}
              </span>
            ) : (
              <span className="block truncate" title={String(row[col] ?? '')}>
                {formatCell(activeTable, col, row[col])}
              </span>
            )}
          </td>
        ))}
      </tr>
      {isExpanded && (
        <tr className="bg-blue-50/50">
          <td colSpan={columns.length + 1} className="px-4 py-4">
            <div className="rounded-lg bg-gray-900 text-gray-100 p-4 overflow-x-auto">
              <p className="text-xs uppercase tracking-wide text-gray-400 mb-2">
                All stored fields
              </p>
              <pre className="text-xs leading-relaxed font-mono">
                {JSON.stringify(row, null, 2)}
              </pre>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
