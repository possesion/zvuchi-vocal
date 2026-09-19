import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ImgHTMLAttributes } from 'react';
import ContestResultPage from './page';
import type { ContestResult } from '@/lib/types';

// Stub Next.js Image
vi.mock('next/image', () => ({
    default: (props: ImgHTMLAttributes<HTMLImageElement>) => {
        // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
        return <img {...props} />;
    },
}));

// Stub layout components
vi.mock('@/components/layout/header', () => ({ Header: () => <header /> }));
vi.mock('@/components/layout/footer', () => ({ Footer: () => <footer /> }));

// Stub ContestPieChart
vi.mock('@/components/contest/contest-pie-chart', () => ({
    ContestPieChart: () => <div data-testid="pie-chart" />,
}));

const mockGetContestResults = vi.fn();
vi.mock('@/lib/db-prisma', () => ({
    getContestResults: () => mockGetContestResults(),
}));

function makeContestant(over: Partial<ContestResult>): ContestResult {
    return {
        id: 1,
        name: 'Иван',
        song: 'Песня',
        originalArtist: 'Артист',
        photoUrl: '',
        votes: 0,
        ...over,
    };
}

describe('ContestResultPage (Server Component)', () => {
    it('renders without a client fetch — reads via db-prisma', async () => {
        const contestants = [
            makeContestant({ id: 1, name: 'Победитель', votes: 5 }),
            makeContestant({ id: 2, name: 'Второй', votes: 3 }),
        ];
        mockGetContestResults.mockResolvedValue(contestants);

        // Server components are async functions — call directly in tests.
        const { container } = render(await ContestResultPage());

        expect(mockGetContestResults).toHaveBeenCalledTimes(1);
        expect(container).toHaveTextContent('Победитель');
        expect(container).toHaveTextContent('Второй');
        expect(screen.getByTestId('pie-chart')).toBeInTheDocument();
    });

    it('shows winner section for the contestant with most votes', async () => {
        mockGetContestResults.mockResolvedValue([
            makeContestant({ id: 1, name: 'Лидер', votes: 10 }),
            makeContestant({ id: 2, name: 'Участник', votes: 2 }),
        ]);

        render(await ContestResultPage());

        expect(screen.getAllByText('Победитель').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Лидер').length).toBeGreaterThan(0);
    });

    it('shows empty state gracefully when there are no votes', async () => {
        mockGetContestResults.mockResolvedValue([
            makeContestant({ id: 1, name: 'Участник', votes: 0 }),
        ]);

        const { container } = render(await ContestResultPage());

        // No winner section, no pie chart
        expect(screen.queryByText('Победитель')).not.toBeInTheDocument();
        expect(screen.queryByTestId('pie-chart')).not.toBeInTheDocument();
        // Page still renders
        expect(container).toHaveTextContent('Результаты голосования');
    });
});
