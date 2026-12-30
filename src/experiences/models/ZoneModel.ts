import { ZoneId } from '@/constants/ZoneId';
import BoatModel from '@/models/BoatModel';
import LighthouseModel from '@/models/LighthouseModel';
import { Action } from '@benjos/cookware';
import { MathUtils } from 'three';
import type { FolderApi } from 'tweakpane';

interface ZoneRing {
    zone: ZoneId;
    inner: number;
    outer: number;
}

interface ZoneParams {
    forcedZone: ZoneId | null;
    blendWidth: number;
    krakenRadius: number;
    fogInnerRadius: number;
    fogRadius: number;
    rocksInnerRadius: number;
    rocksRadius: number;
    rockDensities: Record<ZoneId, number>;
}

class ZoneModel {
    private static readonly _DEBUG_MAP_OPTION: string = 'MAP';
    private static readonly _DEFAULT_PARAMS: ZoneParams = {
        forcedZone: null,
        blendWidth: 15,
        krakenRadius: 95,
        fogInnerRadius: 145,
        fogRadius: 300,
        rocksInnerRadius: 335,
        rocksRadius: 545,
        rockDensities: {
            [ZoneId.NEUTRAL]: 0,
            [ZoneId.FOG]: 0.35,
            [ZoneId.ROCKS]: 3.5,
            [ZoneId.KRAKEN]: 0,
        },
    };

    private readonly _params: ZoneParams = structuredClone(ZoneModel._DEFAULT_PARAMS);
    private readonly _rings: ZoneRing[] = [
        { zone: ZoneId.KRAKEN, inner: 0, outer: 0 },
        { zone: ZoneId.FOG, inner: 0, outer: 0 },
        { zone: ZoneId.ROCKS, inner: 0, outer: 0 },
    ];
    private readonly _boatWeights: Record<ZoneId, number> = {
        [ZoneId.NEUTRAL]: 1,
        [ZoneId.FOG]: 0,
        [ZoneId.ROCKS]: 0,
        [ZoneId.KRAKEN]: 0,
    };
    private _radius = 1;
    private _sampledZone: ZoneId = ZoneId.NEUTRAL;
    private _sampledWeight = 0;
    private _currentZone: ZoneId = ZoneId.NEUTRAL;
    private readonly _debugForcedZone = { zone: ZoneModel._DEBUG_MAP_OPTION };
    private _forcedZoneBinding: ReturnType<FolderApi['addBinding']> | null = null;
    public readonly onGenerate = new Action();
    public readonly onZoneChange = new Action<[ZoneId]>();
    public readonly onForcedZoneChange = new Action();
    public readonly onGenerationChange = new Action();

    public generate(radius: number): void {
        this._radius = radius;
        this._updateRings();
        this.onGenerate.execute();
    }

    private _updateRings(): void {
        const { krakenRadius, fogInnerRadius, fogRadius, rocksInnerRadius, rocksRadius } = this._params;
        this._setRing(ZoneId.KRAKEN, 0, krakenRadius);
        this._setRing(ZoneId.FOG, fogInnerRadius, fogRadius);
        this._setRing(ZoneId.ROCKS, rocksInnerRadius, Math.min(rocksRadius, this._radius));
    }

    private _setRing(zone: ZoneId, inner: number, outer: number): void {
        const ring = this._rings.find((item) => item.zone === zone);
        if (!ring) throw new Error(`[ZoneModel]: no ring for the zone '${zone}'`);
        ring.inner = inner;
        ring.outer = outer;
    }

    public reset(): void {
        this._updateBoatWeights();
        this._currentZone = this.getZoneAt(BoatModel.x, BoatModel.z);
    }

    private _getRingWeight(ring: ZoneRing, distance: number): number {
        const { blendWidth } = this._params;
        const rise = ring.inner > 0 ? MathUtils.smoothstep(distance, ring.inner, ring.inner + blendWidth) : 1;
        return rise * (1 - MathUtils.smoothstep(distance, ring.outer - blendWidth, ring.outer));
    }

    private _sample(x: number, z: number): void {
        const { forcedZone } = this._params;
        if (forcedZone !== null) {
            this._sampledZone = forcedZone;
            this._sampledWeight = forcedZone === ZoneId.NEUTRAL ? 0 : 1;
            return;
        }
        const distance = Math.hypot(x - LighthouseModel.x, z - LighthouseModel.z);
        this._sampledZone = ZoneId.NEUTRAL;
        this._sampledWeight = 0;
        for (const ring of this._rings) {
            const weight = this._getRingWeight(ring, distance);
            if (weight <= this._sampledWeight) continue;
            this._sampledZone = ring.zone;
            this._sampledWeight = weight;
        }
    }

    private _updateBoatWeights(): void {
        for (const zone of Object.values(ZoneId)) this._boatWeights[zone] = 0;
        this._sample(BoatModel.x, BoatModel.z);
        this._boatWeights[this._sampledZone] = this._sampledWeight;
        this._boatWeights[ZoneId.NEUTRAL] = 1 - this._sampledWeight;
    }

    public getZoneAt(x: number, z: number): ZoneId {
        this._sample(x, z);
        return this._sampledWeight >= 0.5 ? this._sampledZone : ZoneId.NEUTRAL;
    }

    public getRockDensityAt(x: number, z: number): number {
        const densities = this._params.rockDensities;
        this._sample(x, z);
        return MathUtils.lerp(densities[ZoneId.NEUTRAL], densities[this._sampledZone], this._sampledWeight);
    }

    public getBoatWeight(zone: ZoneId): number {
        return this._boatWeights[zone];
    }

    public setForcedZone(zone: ZoneId | null): void {
        if (zone === this._params.forcedZone) return;
        this._params.forcedZone = zone;
        this._debugForcedZone.zone = zone ?? ZoneModel._DEBUG_MAP_OPTION;
        this._forcedZoneBinding?.refresh();
        this.onForcedZoneChange.execute();
    }

    public update(): void {
        this._updateBoatWeights();
        const zone = this.getZoneAt(BoatModel.x, BoatModel.z);
        if (zone === this._currentZone) return;
        this._currentZone = zone;
        this.onZoneChange.execute(zone);
    }

    public setupDebug(folder: FolderApi): void {
        const zoneFolder = folder.addFolder({ title: 'Zone Model', expanded: false });
        zoneFolder.addBinding(this, 'currentZone', { readonly: true });
        this._debugForcedZone.zone = this._params.forcedZone ?? ZoneModel._DEBUG_MAP_OPTION;
        const forcedZoneOptions: Record<string, string> = { map: ZoneModel._DEBUG_MAP_OPTION };
        for (const zone of Object.values(ZoneId)) forcedZoneOptions[zone] = zone;
        this._forcedZoneBinding = zoneFolder
            .addBinding(this._debugForcedZone, 'zone', { label: 'forcedZone', options: forcedZoneOptions })
            .on('change', (event) => {
                this.setForcedZone(Object.values(ZoneId).find((zone) => zone === event.value) ?? null);
            });
        zoneFolder.addBinding(this._params, 'blendWidth', { min: 0, max: 60, step: 1 });
        const generationFolder = zoneFolder.addFolder({ title: 'Generation', expanded: false });
        generationFolder.on('change', (event) => {
            if (event.last) this.onGenerationChange.execute();
        });
        generationFolder.addBinding(this._params, 'krakenRadius', { min: 50, max: 400, step: 5 });
        generationFolder.addBinding(this._params, 'fogInnerRadius', { min: 50, max: 600, step: 5 });
        generationFolder.addBinding(this._params, 'fogRadius', { min: 50, max: 800, step: 5 });
        generationFolder.addBinding(this._params, 'rocksInnerRadius', { min: 50, max: 800, step: 5 });
        generationFolder.addBinding(this._params, 'rocksRadius', { min: 50, max: 1000, step: 5 });
        const rocksFolder = generationFolder.addFolder({ title: 'Rock density', expanded: false });
        for (const zone of Object.values(ZoneId)) {
            rocksFolder.addBinding(this._params.rockDensities, zone, { min: 0, max: 5, step: 0.05 });
        }
    }

    public get currentZone(): ZoneId {
        return this._currentZone;
    }

    public get forcedZone(): ZoneId | null {
        return this._params.forcedZone;
    }

    public get krakenRadius(): number {
        return this._params.krakenRadius;
    }

    public get fogInnerRadius(): number {
        return this._params.fogInnerRadius;
    }

    public get fogRadius(): number {
        return this._params.fogRadius;
    }

    public get rocksInnerRadius(): number {
        return this._params.rocksInnerRadius;
    }

    public get rocksRadius(): number {
        return this._params.rocksRadius;
    }

    public get maxRockDensity(): number {
        return Math.max(...Object.values(this._params.rockDensities));
    }
}

export default new ZoneModel();
