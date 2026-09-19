import { describe, it, expect } from 'vitest';
import { endpoints } from './api-endpoints';

describe('api-endpoints registry', () => {
    it('exposes static string paths', () => {
        expect(endpoints.shorts).toBe('/api/v1/shorts');
        expect(endpoints.contest).toBe('/api/v1/contest');
        expect(endpoints.concertPhotos).toBe('/api/v1/concert-photos');
        expect(endpoints.payments).toBe('/api/payments');
    });

    it('builds parametric numeric paths', () => {
        expect(endpoints.contestant(5)).toBe('/api/v1/contest/contestants/5');
        expect(endpoints.contestantPhoto(5)).toBe('/api/v1/contest/contestants/5/photo');
        expect(endpoints.newsCover(12)).toBe('/api/v1/news/12/cover');
        expect(endpoints.instructorPhoto(7)).toBe('/api/v1/instructors/7/photo');
    });

    it('encodes string identifiers in parametric paths', () => {
        expect(endpoints.wikiTerm('a b')).toBe('/api/v1/wiki/a%20b');
        expect(endpoints.wikiCover('a/b')).toBe('/api/v1/wiki/a%2Fb/cover');
        expect(endpoints.paymentStatus('abc123')).toBe('/api/payments/abc123/status');
    });
});
