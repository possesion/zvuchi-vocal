import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { UsersTable } from './users-table';
import type { AppUser } from '@/lib/types';

const patchTrigger = vi.fn().mockResolvedValue({});
const deleteTrigger = vi.fn().mockResolvedValue({});
const refresh = vi.fn();

vi.mock('next/navigation', () => ({
    useRouter: () => ({ refresh, push: vi.fn() }),
}));

vi.mock('@/lib/api-mutations', () => ({
    useApiMutation: (_key: string, options: { method?: string }) => ({
        trigger: options.method === 'DELETE' ? deleteTrigger : patchTrigger,
        isMutating: false,
        error: undefined,
        reset: vi.fn(),
    }),
}));

function makeUser(over: Partial<AppUser>): AppUser {
    return {
        id: 1,
        email: 'a@b.c',
        passwordHash: '',
        name: null,
        phone: null,
        phoneVerified: false,
        phoneVerifyCode: null,
        phoneCodeExpires: null,
        avatarUrl: null,
        role: 'client',
        emailVerified: true,
        verificationToken: null,
        tokenExpiresAt: null,
        resetToken: null,
        resetTokenExpires: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        ...over,
    };
}

describe('UsersTable', () => {
    beforeEach(() => {
        patchTrigger.mockClear();
        deleteTrigger.mockClear();
        refresh.mockClear();
    });

    it('changes a user role via the PATCH mutation and refreshes', async () => {
        const users = [makeUser({ id: 2, email: 'user@ex.com', role: 'client' })];
        render(<UsersTable users={users} currentUserId="99" />);

        fireEvent.change(screen.getByRole('combobox'), { target: { value: 'manager' } });

        await waitFor(() => expect(patchTrigger).toHaveBeenCalledWith({ role: 'manager' }));
        await waitFor(() => expect(refresh).toHaveBeenCalled());
    });

    it('deletes a user after confirming and refreshes', async () => {
        const users = [makeUser({ id: 2, email: 'user@ex.com', role: 'client' })];
        render(<UsersTable users={users} currentUserId="99" />);

        fireEvent.click(screen.getByRole('button', { name: /Удалить/ }));
        const confirmButtons = screen.getAllByRole('button', { name: 'Удалить' });
        fireEvent.click(confirmButtons[confirmButtons.length - 1]);

        await waitFor(() => expect(deleteTrigger).toHaveBeenCalled());
        await waitFor(() => expect(refresh).toHaveBeenCalled());
    });
});
