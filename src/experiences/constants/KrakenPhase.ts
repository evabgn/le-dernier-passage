export const KrakenPhase = {
    DORMANT: 'DORMANT',
    WATCH: 'WATCH',
    GONE: 'GONE',
} as const;

export type KrakenPhase = (typeof KrakenPhase)[keyof typeof KrakenPhase];
