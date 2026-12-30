import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider } from '../../contexts/AuthContext';
import { ShoppingList } from '../../components/ShoppingList';

vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      signUp: vi.fn(),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
      getSession: vi.fn(),
      getUser: vi.fn(),
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
    },
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn(),
      single: vi.fn(),
    })),
  },
}));

const { supabase: mockSupabaseClient } = await import('../../lib/supabase');

const mockUser = {
  id: 'test-user-id',
  email: 'test@example.com',
};

describe('Shopping List Operations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: { user: mockUser } },
      error: null,
    });
    mockSupabaseClient.auth.getUser.mockResolvedValue({
      data: { user: mockUser },
      error: null,
    });
  });

  it('should fetch and display open shopping items grouped by category', async () => {
    const mockItems = [
      {
        id: '1',
        user_id: mockUser.id,
        name: 'Milk',
        quantity: 2,
        unit: 'gallons',
        category: 'dairy',
        notes: '',
        purchased: false,
        purchased_at: null,
        archived_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];

    mockSupabaseClient.from.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: mockItems, error: null }),
    });

    render(
      <AuthProvider>
        <ShoppingList />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Milk')).toBeInTheDocument();
    });
    expect(screen.getByText('Dairy')).toBeInTheDocument();
    expect(screen.getByText('2 gallons')).toBeInTheDocument();
  });

  it('should quick-add a new item', async () => {
    mockSupabaseClient.from.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: [], error: null }),
      insert: vi.fn().mockResolvedValue({ data: null, error: null }),
    });

    render(
      <AuthProvider>
        <ShoppingList />
      </AuthProvider>
    );

    const input = await screen.findByPlaceholderText('Add an item, e.g. Milk');
    await userEvent.type(input, 'Eggs');
    await userEvent.click(screen.getByRole('button', { name: /^add$/i }));

    await waitFor(() => {
      expect(mockSupabaseClient.from).toHaveBeenCalledWith('shopping_items');
    });
  });

  it('should show an empty state when there are no items', async () => {
    mockSupabaseClient.from.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: [], error: null }),
    });

    render(
      <AuthProvider>
        <ShoppingList />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Your shopping list is empty')).toBeInTheDocument();
    });
  });
});
