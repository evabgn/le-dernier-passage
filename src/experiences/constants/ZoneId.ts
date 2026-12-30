export const ZoneId = {
    NEUTRAL: 'NEUTRAL',
    FOG: 'FOG',
    ROCKS: 'ROCKS',
    KRAKEN: 'KRAKEN',
} as const;

export type ZoneId = (typeof ZoneId)[keyof typeof ZoneId];
