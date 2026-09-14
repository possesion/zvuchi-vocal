import Link from 'next/link';
import { Header } from '@/components';
import { Footer } from '@/components/layout/footer';
import { ChevronLeft } from 'lucide-react';
import { getNewsById, incrementNewsViews } from '@/lib/db-prisma';
import { NewsArticle } from '@/components/sections/news/news-article';
import notFound from './not-found';
import { auth } from '@/auth';
import { canEdit } from '@/lib/roles';

interface WikiTermPageProps {
    params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: WikiTermPageProps) {
    const { id } = await params;
    const newsId = Number(decodeURIComponent(id));
    const news = await getNewsById(newsId);
    
    if (!news) {
        return {
            title: 'Новость не найдена | Звучи',
            description: 'Запрашиваемая новость не найдена',
        };
    }

    return {
        title: `${news.title} | Звучи - Вокальная студия`,
        description: news.summary || news.content.substring(0, 160),
        openGraph: {
            title: news.title,
            description: news.summary || news.content.substring(0, 160),
            type: 'article',
            publishedTime: news.publishedAt,
            images: news.coverUrl ? [{ url: news.coverUrl }] : [],
        },
        twitter: {
            card: 'summary_large_image',
            title: news.title,
            description: news.summary || news.content.substring(0, 160),
            images: news.coverUrl ? [news.coverUrl] : [],
        },
    };
}

export default async function NewsArticlePage({ params }: WikiTermPageProps) {
    const { id } = await params;
    const newsId = Number(decodeURIComponent(id));

    if (!Number.isInteger(newsId)) notFound();
    const news = await getNewsById(newsId);
    if (!news) notFound();
    await incrementNewsViews(newsId);

    const session = await auth();
    const isAuthorized = canEdit(session?.user?.role);

    return (
        <div className="relative min-h-screen font-exo2">
            <Header />
            <main className="w-full flex-1 primary-bg overflow-x-hidden">
                <section className="relative main-bg min-h-screen py-12 text-white">
                    <div className="absolute inset-0 bg-black/70" />
                    <div className="relative z-10 container mx-auto px-4">
                        <Link
                            href="/"
                            className="mb-6 inline-flex items-center gap-2 text-gray-300 transition-colors hover:text-white"
                        >
                            <ChevronLeft className="h-5 w-5" />
                            Назад
                        </Link>

                        <div className="mx-auto max-w-4xl rounded-sm">
                            {news && (
                                <NewsArticle 
                                  post={news}
                                  isAuthorized={isAuthorized}
                            />)}
                        </div>
                    </div>
                </section>
            </main>
            <Footer />
        </div>
    );
}
