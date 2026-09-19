import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import type { ImgHTMLAttributes, ReactNode } from 'react';
import { NewsArticle } from './news-article';
import type { NewsArticle as NewsArticleType } from '@/lib/types';

const fireAndForgetMock = vi.fn();

vi.mock('@/lib/fire-and-forget', () => ({
    fireAndForget: (...args: unknown[]) => fireAndForgetMock(...args),
}));

vi.mock('next/image', () => ({
    default: (props: ImgHTMLAttributes<HTMLImageElement>) => {
        // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
        return <img {...props} />;
    },
}));

vi.mock('react-markdown', () => ({
    default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('remark-gfm', () => ({ default: {} }));

const post: NewsArticleType = {
    id: 15,
    title: 'Заголовок',
    summary: 'Кратко',
    content: 'Текст',
    coverUrl: '',
    publishedAt: '2026-01-01T00:00:00.000Z',
    views: 3,
};

describe('NewsArticle', () => {
    beforeEach(() => {
        fireAndForgetMock.mockClear();
    });

    it('fires a single view increment on mount', () => {
        render(<NewsArticle post={post} />);
        expect(fireAndForgetMock).toHaveBeenCalledTimes(1);
        expect(fireAndForgetMock).toHaveBeenCalledWith('/api/v1/news/15/view', { method: 'POST' });
    });
});
