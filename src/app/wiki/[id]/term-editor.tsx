'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Pencil, X, Check, Trash2 } from 'lucide-react';
import { WikiTermForm, type WikiTermFormData } from '@/components/wiki/wiki-term-form';
import { WikiCoverUploader } from '@/components/wiki/wiki-cover-uploader';
import { endpoints } from '@/lib/api-endpoints';
import { useApiMutation } from '@/lib/api-mutations';
import { ApiError } from '@/lib/api-client';
import type { WikiTermRow, WikiCategoryRow, Instructor } from '@/lib/types';

interface TermEditorProps {
    term: WikiTermRow;
    categories: WikiCategoryRow[];
    instructors: Instructor[];
}

export function TermEditor({ term, categories, instructors }: TermEditorProps) {
    const { id, coverUrl, title, description, category, author } = term;
    const router = useRouter();
    const [isEditing, setIsEditing] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [formData, setFormData] = useState<WikiTermFormData>({
        title,
        description,
        category,
        author: author ?? '',
    });
    const [error, setError] = useState('');

    const { trigger: saveTerm, isMutating: saving } = useApiMutation<WikiTermFormData>(
        endpoints.wikiTerm(id),
        { method: 'PATCH' },
    );
    const { trigger: deleteTerm, isMutating: deleting } = useApiMutation(
        endpoints.wikiTerm(id),
        { method: 'DELETE' },
    );

    const handleSave = async () => {
        setError('');
        try {
            await saveTerm(formData);
            setIsEditing(false);
            router.refresh();
        } catch (err) {
            setError(err instanceof ApiError ? err.message : 'Ошибка сохранения');
        }
    };

    const handleCancel = () => {
        setFormData({ title, description, category, author: author ?? '' });
        setIsEditing(false);
        setError('');
    };

    const handleDelete = async () => {
        try {
            await deleteTerm();
            router.push('/wiki');
            router.refresh();
        } catch {
            // Ошибка уже отрепортена глобальным onError (Sentry + notify).
        } finally {
            setConfirmDelete(false);
        }
    };

    if (!isEditing) {
        return (
            <div className="flex items-center gap-3">
                <button
                    onClick={() => setIsEditing(true)}
                    className="inline-flex items-center gap-2 rounded-sm bg-white/10 px-4 py-2 text-sm text-white transition-all hover:bg-white/20"
                >
                    <Pencil className="h-4 w-4" /> Редактировать
                </button>
                {confirmDelete ? (
                    <div className="flex items-center gap-2">
                        <span className="text-sm text-white/70">Удалить статью?</span>
                        <button onClick={handleDelete} disabled={deleting} className="rounded-sm bg-red-600 px-3 py-2 text-sm text-white hover:bg-red-700 disabled:opacity-50">
                            {deleting ? '...' : 'Да'}
                        </button>
                        <button onClick={() => setConfirmDelete(false)} className="rounded-sm bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/20">
                            Нет
                        </button>
                    </div>
                ) : (
                    <button onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-2 rounded-sm bg-white/10 px-4 py-2 text-sm text-white transition-all hover:bg-red-600/80">
                        <Trash2 className="h-4 w-4" /> Удалить
                    </button>
                )}
            </div>
        );
    }

    return (
        <div className="rounded-sm bg-white/10 backdrop-blur-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-white">Редактирование</h2>
                <button onClick={handleCancel} className="text-gray-400 hover:text-white transition-colors">
                    <X className="h-5 w-5" />
                </button>
            </div>

            <WikiTermForm value={formData} onChange={setFormData} categories={categories} instructors={instructors} />
            <WikiCoverUploader termId={id} currentUrl={coverUrl ?? ''} onChanged={() => router.refresh()} />
            {error && <p className="text-sm text-red-400">{error}</p>}

            <div className="flex gap-3">
                <button onClick={handleSave} disabled={saving} className="inline-flex items-center gap-2 rounded-sm bg-brand px-5 py-2 font-bold text-white hover:bg-brand/90 disabled:opacity-50">
                    <Check className="h-4 w-4" />
                    {saving ? 'Сохранение...' : 'Сохранить'}
                </button>
                <button onClick={handleCancel} className="inline-flex items-center gap-2 rounded-sm border border-white/20 px-5 py-2 text-white hover:bg-white/10">
                    Отмена
                </button>
            </div>
        </div>
    );
}
