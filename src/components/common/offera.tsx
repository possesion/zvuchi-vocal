'use client';

import { FC, ReactNode, useState, useEffect, useRef, useCallback } from 'react';
import useSWR from 'swr';
import { Loader } from 'lucide-react';
import mammoth from 'mammoth';
import { textFetcher } from '@/lib/api-client';
import { PlatformDialog } from '../modals/platform-dialog';

interface OfferaProps {
    children: ReactNode;
    document: string;
    isOpen?: boolean;
}

/** Fetcher для .docx: загружает бинарь и конвертирует в HTML через mammoth. */
async function docxFetcher(url: string): Promise<string> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Ошибка: ${response.status}`);
    const arrayBuffer = await response.arrayBuffer();
    const result = await mammoth.convertToHtml({ arrayBuffer });
    return result.value;
}

export const Offera: FC<OfferaProps> = ({ children, document }) => {
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [, setIsRead] = useState(false);

    const contentContainerRef = useRef<HTMLDivElement>(null);
    const endMarkerRef = useRef<HTMLDivElement>(null);
    const isDocx = document?.toLowerCase().split('.').pop() === 'docx';

    // Ленивое чтение документа через SWR: запрос стартует только при открытии
    // модалки (условный ключ), результат кешируется между открытиями.
    const {
        data: content = '',
        error,
        isLoading,
    } = useSWR<string>(
        isModalOpen && document ? document : null,
        isDocx ? docxFetcher : textFetcher,
    );

    // Функция для проверки прочтения по скроллу
    const checkScrollPosition = useCallback(() => {
        if (!contentContainerRef.current || !endMarkerRef.current) return;
        const container = contentContainerRef.current;

        const isAtBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 10;

        if (isAtBottom) {
            setIsRead(true);
            localStorage.setItem('privacy-agreement', 'true');
        }
    }, []);

    // Проверяем скролл при изменении размера контента
    useEffect(() => {
        if (!content) return;

        const timeoutId = setTimeout(() => {
            checkScrollPosition();
        }, 200);

        return () => clearTimeout(timeoutId);
    }, [content, checkScrollPosition]);

    const renderContent = () => {
        return isDocx ? (<div
            className="bg-white p-6
            [&_p]:mb-4 [&_p]:leading-relaxed
            [&_h1]:mb-4 [&_h1]:mt-6 [&_h1]:text-2xl [&_h1]:font-bold
            [&_h2]:mb-3 [&_h2]:mt-5 [&_h2]:text-xl [&_h2]:font-bold  
            [&_h3]:mb-2 [&_h3]:mt-4 [&_h3]:text-lg [&_h3]:font-bold
            [&_ul]:ml-6 [&_ul]:my-4 [&_ul]:list-disc
            [&_ol]:ml-6 [&_ol]:my-4 [&_ol]:list-decimal
            [&_li]:my-1
            [&_table]:my-4 [&_table]:w-full [&_table]:border-collapse
            [&_td]:border [&_td]:border-gray-300 [&_td]:p-2
            [&_th]:border [&_th]:border-gray-300 [&_th]:bg-gray-100 [&_th]:p-2"
            dangerouslySetInnerHTML={{ __html: content }}
        />)
            : (
                <pre className="whitespace-pre-wrap p-4 text-sm font-sans leading-6">
                    {content}
                </pre>
            )
    }

    return (
        <PlatformDialog
            className="w-[380px] sm:w-[440px] md:w-[600px] lg:w-[800px]"
            trigger={children}
            onOpen={setIsModalOpen}
        >

            <div className="relative flex h-full w-full flex-col">
                {/* Контент документа */}
                <div
                    ref={contentContainerRef}
                    className="max-h-[70vh] min-h-[200px] flex-1 overflow-auto rounded-sm border bg-gray-50"
                    onScroll={checkScrollPosition}
                >
                    {isLoading ? (
                        <div className="flex h-32 items-center justify-center">
                            <Loader className="mr-2 h-8 w-8 animate-spin text-blue-600" />
                            <span>Загрузка документа...</span>
                        </div>
                    ) : error ? (
                        <div className="flex h-32 items-center justify-center text-red-600">
                            ❌ {error instanceof Error ? error.message : 'Ошибка загрузки'}
                        </div>
                    ) : (
                        <div className="relative bg-white text-black">
                            {renderContent()}
                            <div
                                ref={endMarkerRef}
                                className="h-1 opacity-0"
                            />
                        </div>
                    )}
                </div>
            </div>
        </PlatformDialog>
    );
};
