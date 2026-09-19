'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { ROLE_LABELS, ROLE_COLORS } from '@/lib/roles'
import { UserRole, AppUser } from '@/lib/types'
import { endpoints } from '@/lib/api-endpoints'
import { useApiMutation } from '@/lib/api-mutations'
import { USER_FIELDS } from './constants'

interface RoleSelectProps {
    userId: number
    role: UserRole
    onChanged: () => void
}

// Per-row компонент: собственный ключ мутации endpoints.user(id) для смены роли.
function RoleSelect({ userId, role, onChanged }: RoleSelectProps) {
    const { trigger, isMutating } = useApiMutation<{ role: UserRole }>(endpoints.user(userId), {
        method: 'PATCH',
    })

    const handleChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
        try {
            await trigger({ role: e.target.value as UserRole })
            onChanged()
        } catch {
            // Ошибка уже отрепортена глобальным onError (Sentry + notify).
        }
    }

    return (
        <select
            value={role}
            disabled={isMutating}
            onChange={handleChange}
            className="rounded bg-zinc-800 px-2 py-0.5 text-xs text-white ring-1 ring-white/10 focus:outline-none focus:ring-purple-500 disabled:opacity-50"
        >
            <option value="client">Клиент</option>
            <option value="manager">Менеджер</option>
            <option value="admin">Администратор</option>
        </select>
    )
}

interface UsersTableProps {
    users: AppUser[]
    currentUserId: string
}

export function UsersTable({ users, currentUserId }: UsersTableProps) {
    const router = useRouter()
    const [deleteTarget, setDeleteTarget] = useState<{ id: number, email: string } | null>(null)

    const { trigger: deleteUser, isMutating: deleting } = useApiMutation(
        deleteTarget ? endpoints.user(deleteTarget.id) : endpoints.users,
        { method: 'DELETE' },
    )

    const handleDelete = async () => {
        if (!deleteTarget) return
        try {
            await deleteUser()
            setDeleteTarget(null)
            router.refresh()
        } catch {
            // Ошибка уже отрепортена глобальным onError (Sentry + notify).
        }
    }

    return (
        <>
            <div className="overflow-x-auto rounded-lg bg-zinc-900 shadow-xl">
                <table className="w-full text-sm text-white">
                    <thead>
                        <tr className="border-b border-white/10 text-white/50">
                            {USER_FIELDS.map((field) => <th key={field} className="px-4 py-3 text-left">{field}</th>)}
                        </tr>
                    </thead>
                    <tbody>
                        {users.map(({ id, createdAt, email, emailVerified, role }) => {
                            const currentUser = String(id) === currentUserId

                            return (
                                <tr
                                    key={id}
                                    className="border-b border-white/5 hover:bg-white/5 transition-colors"
                                >
                                    <td className="px-4 py-3">{email}</td>
                                    <td className="px-4 py-3">
                                        {currentUser ? (
                                            <span className={`rounded px-2 py-0.5 text-xs font-medium ${ROLE_COLORS[role]}`}>
                                                {ROLE_LABELS[role]}
                                            </span>
                                        ) : (
                                            <RoleSelect
                                                userId={id}
                                                role={role}
                                                onChanged={() => router.refresh()}
                                            />
                                        )}
                                    </td>
                                    <td className="px-4 py-3">
                                        {emailVerified ? (
                                            <span className="text-green-400">✓ Подтверждён</span>
                                        ) : (
                                            <span className="text-yellow-400">⏳ Ожидает</span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3 text-white/50">
                                        {new Date(createdAt).toLocaleDateString('ru-RU')}
                                    </td>
                                    <td className="px-4 py-3">
                                        <button
                                            onClick={() => setDeleteTarget({ id, email })}
                                            disabled={currentUser}
                                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-red-400 hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-30 transition-colors"
                                            title={currentUser ? 'Нельзя удалить собственный аккаунт' : 'Удалить'}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                            Удалить
                                        </button>
                                    </td>
                                </tr>
                            )
                        })}
                    </tbody>
                </table>

                {users.length === 0 && (
                    <p className="px-4 py-8 text-center text-white/40">Пользователей нет</p>
                )}
            </div>

            {/* Диалог подтверждения удаления */}
            {deleteTarget && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
                    <div className="mx-4 w-full max-w-sm rounded-lg bg-zinc-900 p-6 text-white shadow-xl">
                        <p className="mb-2 text-lg font-semibold">Удалить пользователя?</p>
                        <p className="mb-1 text-sm text-white/60">
                            <span className="font-medium text-white">{deleteTarget.email}</span>
                        </p>
                        <p className="mb-6 text-sm text-white/60">Это действие нельзя отменить.</p>
                        <div className="flex justify-end gap-3">
                            <button
                                onClick={() => setDeleteTarget(null)}
                                disabled={deleting}
                                className="rounded-sm px-4 py-2 text-sm text-white/70 hover:text-white transition-colors"
                            >
                                Отмена
                            </button>
                            <button
                                onClick={handleDelete}
                                disabled={deleting}
                                className="rounded-sm bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 transition-colors"
                            >
                                {deleting ? 'Удаление...' : 'Удалить'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    )
}
