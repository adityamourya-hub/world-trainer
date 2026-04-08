import {
  AdvancedH2State,
  CoupledPhysicsState,
  EconomicRiskLevel,
  HonestyReport as UniversalHonestyReport,
  IndustrialDomain,
  KBrainForecast,
  MetallurgyInversion,
  PhysicsState,
  SensorPacket as UniversalSensorPacket,
  SpectroscopicAssay,
  UniversalPhysicsKernel,
  Vector3
} from "../../universe";

export type {
  HyperspectralPeak,
  SpectroscopicAssay,
  KBrainForecast,
  AdvancedH2State,
  MetallurgyInversion,
  EconomicRiskLevel,
  Vector3
} from "../../universe";

export enum GameDomain {
  SPACESHIP_FUSION = "SPACESHIP_FUSION",
  PLASMA_SHIELDS = "PLASMA_SHIELDS",
  ATMOSPHERIC_REENTRY = "ATMOSPHERIC_REENTRY",
  LIFE_SUPPORT = "LIFE_SUPPORT",
  ASTEROID_MINING = "ASTEROID_MINING",
  ORBITAL_REFINERY = "ORBITAL_REFINERY",
  STAR_HARVESTING = "STAR_HARVESTING",
  AI_NAVIGATION = "AI_NAVIGATION",
  SIG_VER_V1 = "SIG_VER_V1"
}

export interface ShipState {
  domain: GameDomain;
  primaryValue: number;
  secondaryValue: number;
  thermalState: number;
  stabilityIndex: number;
  energeticIntensity?: number;
  coherenceScore?: number;
  qcSignature?: string;
  timestamp: number;
  coupledDomains?: GameDomain[];
  interactionFactor?: number;
}

export interface CoupledShipState extends ShipState {
  coupledDomains: GameDomain[];
  interactionFactor: number;
}

export type SensorPacket = UniversalSensorPacket;

export interface HonestyReport {
  residual: number;
  antiCheatResidual: number;
  isHonest: boolean;
  tWarn: number;
  energyDrift: number;
  conserved: boolean;
}

export interface ActuationCommand {
  domain: GameDomain;
  target: string;
  value: number;
  reason: string;
  deviceId: string;
  issuedAt: number;
}

export interface ActuationResult {
  state: ShipState;
  chiCredits: number;
  command?: ActuationCommand;
  honesty: HonestyReport;
}

export type IntegratorMethod = "Verlet" | "SymplecticEuler";

const GAME_TO_INDUSTRIAL: Record<GameDomain, IndustrialDomain> = {
  [GameDomain.SPACESHIP_FUSION]: IndustrialDomain.FUSION_SMC,
  [GameDomain.PLASMA_SHIELDS]: IndustrialDomain.SEMI_ETCH,
  [GameDomain.ATMOSPHERIC_REENTRY]: IndustrialDomain.AERO_HYPERSONIC,
  [GameDomain.LIFE_SUPPORT]: IndustrialDomain.BIOSPHERE,
  [GameDomain.ASTEROID_MINING]: IndustrialDomain.GEOLOGY_PROSPECTING,
  [GameDomain.ORBITAL_REFINERY]: IndustrialDomain.LITHIUM_REFINERY,
  [GameDomain.STAR_HARVESTING]: IndustrialDomain.SOLAR_HYDROGEN,
  [GameDomain.AI_NAVIGATION]: IndustrialDomain.AI_COMPUTE,
  [GameDomain.SIG_VER_V1]: IndustrialDomain.SIG_VER_V1
};

function toIndustrialDomain(domain: GameDomain): IndustrialDomain {
  return GAME_TO_INDUSTRIAL[domain];
}

function toGameDomain(domain: IndustrialDomain): GameDomain {
  switch (domain) {
    case IndustrialDomain.FUSION_SMC:
      return GameDomain.SPACESHIP_FUSION;
    case IndustrialDomain.SEMI_ETCH:
      return GameDomain.PLASMA_SHIELDS;
    case IndustrialDomain.AERO_HYPERSONIC:
      return GameDomain.ATMOSPHERIC_REENTRY;
    case IndustrialDomain.BIOSPHERE:
      return GameDomain.LIFE_SUPPORT;
    case IndustrialDomain.GEOLOGY_PROSPECTING:
      return GameDomain.ASTEROID_MINING;
    case IndustrialDomain.LITHIUM_REFINERY:
      return GameDomain.ORBITAL_REFINERY;
    case IndustrialDomain.SOLAR_HYDROGEN:
      return GameDomain.STAR_HARVESTING;
    case IndustrialDomain.AI_COMPUTE:
      return GameDomain.AI_NAVIGATION;
    case IndustrialDomain.SIG_VER_V1:
      return GameDomain.SIG_VER_V1;
  }
}

function toShipState(state: PhysicsState): ShipState {
  return {
    domain: toGameDomain(state.domain),
    primaryValue: state.primaryValue,
    secondaryValue: state.secondaryValue,
    thermalState: state.thermalState,
    stabilityIndex: state.stabilityIndex,
    energeticIntensity: state.energeticIntensity,
    coherenceScore: state.coherenceScore,
    qcSignature: state.qcSignature,
    timestamp: state.timestamp,
    coupledDomains: state.coupledDomains?.map(toGameDomain),
    interactionFactor: state.interactionFactor
  };
}

function toCoupledShipState(state: CoupledPhysicsState): CoupledShipState {
  const ship = toShipState(state);
  return {
    ...ship,
    coupledDomains: state.coupledDomains.map(toGameDomain),
    interactionFactor: state.interactionFactor
  };
}

function toPhysicsState(state: ShipState): PhysicsState {
  return {
    domain: toIndustrialDomain(state.domain),
    primaryValue: state.primaryValue,
    secondaryValue: state.secondaryValue,
    thermalState: state.thermalState,
    stabilityIndex: state.stabilityIndex,
    energeticIntensity: state.energeticIntensity,
    coherenceScore: state.coherenceScore,
    qcSignature: state.qcSignature,
    timestamp: state.timestamp,
    coupledDomains: state.coupledDomains?.map(toIndustrialDomain),
    interactionFactor: state.interactionFactor
  };
}

function toPartialShipState(state: Partial<PhysicsState>): Partial<ShipState> {
  const partial: Partial<ShipState> = {
    primaryValue: state.primaryValue,
    secondaryValue: state.secondaryValue,
    thermalState: state.thermalState,
    stabilityIndex: state.stabilityIndex,
    energeticIntensity: state.energeticIntensity,
    coherenceScore: state.coherenceScore,
    qcSignature: state.qcSignature,
    timestamp: state.timestamp,
    interactionFactor: state.interactionFactor
  };

  if (state.domain !== undefined) {
    partial.domain = toGameDomain(state.domain);
  }

  if (state.coupledDomains !== undefined) {
    partial.coupledDomains = state.coupledDomains.map(toGameDomain);
  }

  return partial;
}

function toHonestyReport(honesty: UniversalHonestyReport): HonestyReport {
  return {
    residual: honesty.residual,
    antiCheatResidual: honesty.eHal,
    isHonest: honesty.isHonest,
    tWarn: honesty.tWarn,
    energyDrift: honesty.energyDrift,
    conserved: honesty.conserved
  };
}

function toActuationCommand(command: { domain: IndustrialDomain; target: string; value: number; reason: string; deviceId: string; issuedAt: number }): ActuationCommand {
  return {
    domain: toGameDomain(command.domain),
    target: command.target,
    value: command.value,
    reason: command.reason,
    deviceId: command.deviceId,
    issuedAt: command.issuedAt
  };
}

function toActuationResult(result: {
  state: PhysicsState;
  chiCredits: number;
  command?: { domain: IndustrialDomain; target: string; value: number; reason: string; deviceId: string; issuedAt: number };
  honesty: UniversalHonestyReport;
}): ActuationResult {
  return {
    state: toShipState(result.state),
    chiCredits: result.chiCredits,
    command: result.command ? toActuationCommand(result.command) : undefined,
    honesty: toHonestyReport(result.honesty)
  };
}

export class GameSimulationKernel {
  private readonly core: UniversalPhysicsKernel;

  constructor() {
    this.core = new UniversalPhysicsKernel();
  }

  public seedDeterminism(seed: string | number): void {
    this.core.seedDeterminism(seed);
  }

  public random(): number {
    return this.core.random();
  }

  public solveFusion(current: number, temp: number): Partial<ShipState> {
    return toPartialShipState(this.core.solveFusion(current, temp));
  }

  public solveSemiconductor(rfPower: number, gasPressure: number): Partial<ShipState> {
    return toPartialShipState(this.core.solveSemiconductor(rfPower, gasPressure));
  }

  public solveAerospace(mach: number, altitude: number): Partial<ShipState> {
    return toPartialShipState(this.core.solveAerospace(mach, altitude));
  }

  public solveBiosphere(plantDensity: number, speciesCount: number): Partial<ShipState> {
    return toPartialShipState(this.core.solveBiosphere(plantDensity, speciesCount));
  }

  public solveGeology(magneticField: number, spectralDensity: number): Partial<ShipState> {
    return toPartialShipState(this.core.solveGeology(magneticField, spectralDensity));
  }

  public solveAdvancedH2(irradiance: number, temp: number): AdvancedH2State {
    return this.core.solveAdvancedH2(irradiance, temp);
  }

  public async getLivePrices(): Promise<{ electricity_kwh: number; h2_kg: number; lithium_ton: number }> {
    return this.core.getLivePrices();
  }

  public async actuateFromSensor(domain: GameDomain, sensorPacket: SensorPacket): Promise<ActuationResult> {
    const result = await this.core.actuateFromSensor(toIndustrialDomain(domain), sensorPacket);
    return toActuationResult(result);
  }

  public coupleH2LithiumBiosphere(h2State: ShipState, liState: ShipState, bioState: ShipState): CoupledShipState {
    const coupled = this.core.coupleH2LithiumBiosphere(
      toPhysicsState(h2State),
      toPhysicsState(liState),
      toPhysicsState(bioState)
    );
    return toCoupledShipState(coupled);
  }

  public solveAdvancedMetallurgy(assay: SpectroscopicAssay): MetallurgyInversion {
    return this.core.solveAdvancedMetallurgy(assay);
  }

  public solveEconomicRisk(yield_recovery: number, h2_cost: number): EconomicRiskLevel {
    return this.core.solveEconomicRisk(yield_recovery, h2_cost);
  }

  public getDynamicConnectionFactor(confidence: number, efficiency: number, entropy = 0): number {
    return this.core.getDynamicConnectionFactor(confidence, efficiency, entropy);
  }

  public calculateThermodynamicWork(inputPower: number, efficiency: number, durationHr: number): number {
    return this.core.calculateThermodynamicWork(inputPower, efficiency, durationHr);
  }

  public solveValueMapping(domain: GameDomain, output: number, confidence = 0.85): number {
    return this.core.solveValueMapping(toIndustrialDomain(domain), output, confidence);
  }

  public solvePredictiveOdds(stability: number, certainty: number): { yes: number; no: number } {
    return this.core.solvePredictiveOdds(stability, certainty);
  }

  public solveLithiumRefinery(throughput: number, drainageIdx: number): Partial<ShipState> {
    return toPartialShipState(this.core.solveLithiumRefinery(throughput, drainageIdx));
  }

  public solveHydrogenElectrolysis(solarInput: number, cellTemp: number): Partial<ShipState> {
    return toPartialShipState(this.core.solveHydrogenElectrolysis(solarInput, cellTemp));
  }

  public v_boltz_01(v1: number, v2: number): Partial<ShipState> {
    return toPartialShipState(this.core.v_boltz_01(v1, v2));
  }

  public v_pnid_01(j: number, e: number): boolean {
    return this.core.v_pnid_01(j, e);
  }

  public v_rtt_01(r: number, b: number, s: Vector3): boolean {
    return this.core.v_rtt_01(r, b, s);
  }

  public coupleDomains(primary: ShipState, secondary: ShipState, weight = 0.3): CoupledShipState {
    const coupled = this.core.coupleDomains(
      toPhysicsState(primary),
      toPhysicsState(secondary),
      weight
    );
    return toCoupledShipState(coupled);
  }

  public solveKBrain(assay: SpectroscopicAssay, priorCertainty = 0.85): KBrainForecast & { uncertaintyBand: [number, number] } {
    return this.core.solveKBrain(assay, priorCertainty);
  }

  public proveShipState(state: ShipState, privateKey: string): { signature: string; zkHash: string } {
    return this.core.provePhysicsState(toPhysicsState(state), privateKey);
  }

  public v_rtt_zk(r: number, b: number, s: Vector3, proof: string): boolean {
    return this.core.v_rtt_zk(r, b, s, proof);
  }

  public audit(domain: GameDomain, input: number, temp: number): ShipState {
    return toShipState(this.core.audit(toIndustrialDomain(domain), input, temp));
  }
}

export const upk = new GameSimulationKernel();
export { GameSimulationKernel as GameSimulationKernelElite };
export default upk;
