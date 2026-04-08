import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";

type Vec3 = {
  x: number;
  y: number;
  z: number;
};

const DOMAINS = [
  "SPACESHIP_FUSION",
  "PLASMA_SHIELDS",
  "ATMOSPHERIC_REENTRY",
  "LIFE_SUPPORT",
  "ASTEROID_MINING",
  "ORBITAL_REFINERY",
  "STAR_HARVESTING",
  "SPACESHIP_FUSION",
  "PLASMA_SHIELDS",
  "STAR_HARVESTING"
] as const;

type DomainName = (typeof DOMAINS)[number];

type SensorEntity = {
  entityId: number;
  domain: DomainName;
  position: Vec3;
  velocity: Vec3;
  externalForce: Vec3;
};

type ActuationCommand = {
  target: string;
  value: number;
  reason: string;
  enabled: boolean;
};

type EntityTickResult = {
  entityId: number;
  domain: DomainName;
  sensorInput: number;
  temperature: number;
  stabilityIndex: number;
  command: ActuationCommand;
  nextPosition: Vec3;
  nextVelocity: Vec3;
};

type LoopResult = {
  mode: "ts-only" | "go-native";
  tick: number;
  entities: EntityTickResult[];
};

const TICK_DT = 0.25;

function buildScenario(): SensorEntity[] {
  return DOMAINS.map((domain, index) => {
    const entityId = index + 1;
    const direction = index % 2 === 0 ? 1 : -1;

    return {
      entityId,
      domain,
      position: {
        x: 10 + index * 1.75,
        y: direction * (index * 0.4 + 0.15),
        z: 0.2 * index
      },
      velocity: {
        x: 0.3 * (index + 1),
        y: -0.12 * index,
        z: 0.05 * ((index % 3) - 1)
      },
      externalForce: {
        x: 0.02 * index,
        y: 0.01 * (index % 4),
        z: -0.015 * (index % 2)
      }
    };
  });
}

function runLoop(mode: LoopResult["mode"]): LoopResult {
  const entities = buildScenario().map((entity) => runTick(entity));
  return { mode, tick: 1, entities };
}

function runTick(entity: SensorEntity): EntityTickResult {
  const speed = magnitude(entity.velocity);
  const forceMagnitude = magnitude(entity.externalForce);

  const sensorInput = round6(
    entity.position.x * 0.12 +
      entity.position.y * 0.4 +
      speed * 1.75 +
      forceMagnitude * 8 +
      entity.entityId * 0.1
  );

  const temperature = round6(290 + entity.position.z * 2 + speed * 6 + forceMagnitude * 25);
  const stabilityIndex = round6(clamp01(1 - Math.abs(temperature - targetTemperature(entity.domain)) / 250 - forceMagnitude * 0.05));

  const target = entity.domain === "STAR_HARVESTING" ? "current_setpoint" : "motor_rpm";
  const value = round6(sensorInput * domainGain(entity.domain) + (1 - stabilityIndex) * 12 - speed * 0.25);
  const reason = stabilityIndex < 0.75 ? `reduced power for ${entity.domain}` : `stabilized throttle for ${entity.domain}`;

  const nextVelocity = {
    x: round6(entity.velocity.x + entity.externalForce.x * TICK_DT + value * 0.01),
    y: round6(entity.velocity.y + entity.externalForce.y * TICK_DT),
    z: round6(entity.velocity.z + entity.externalForce.z * TICK_DT)
  };

  const nextPosition = {
    x: round6(entity.position.x + nextVelocity.x * TICK_DT),
    y: round6(entity.position.y + nextVelocity.y * TICK_DT),
    z: round6(entity.position.z + nextVelocity.z * TICK_DT)
  };

  return {
    entityId: entity.entityId,
    domain: entity.domain,
    sensorInput,
    temperature,
    stabilityIndex,
    command: {
      target,
      value,
      reason,
      enabled: true
    },
    nextPosition,
    nextVelocity
  };
}

function domainGain(domain: DomainName): number {
  switch (domain) {
    case "SPACESHIP_FUSION":
      return 1.12;
    case "PLASMA_SHIELDS":
      return 1.08;
    case "ATMOSPHERIC_REENTRY":
      return 1.14;
    case "LIFE_SUPPORT":
      return 0.96;
    case "ASTEROID_MINING":
      return 1.02;
    case "ORBITAL_REFINERY":
      return 1.18;
    case "STAR_HARVESTING":
      return 1.24;
    default:
      return 1.0;
  }
}

function targetTemperature(domain: DomainName): number {
  switch (domain) {
    case "STAR_HARVESTING":
      return 338;
    case "ORBITAL_REFINERY":
      return 345;
    case "ATMOSPHERIC_REENTRY":
      return 410;
    case "PLASMA_SHIELDS":
      return 360;
    case "LIFE_SUPPORT":
      return 298;
    case "ASTEROID_MINING":
      return 305;
    case "SPACESHIP_FUSION":
      return 390;
    default:
      return 320;
  }
}

function magnitude(vector: Vec3): number {
  return Math.sqrt(vector.x * vector.x + vector.y * vector.y + vector.z * vector.z);
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function round6(value: number): number {
  return Number(value.toFixed(6));
}

function normalize(result: LoopResult): LoopResult {
  return {
    ...result,
    entities: result.entities.map((entity) => ({
      ...entity,
      sensorInput: round6(entity.sensorInput),
      temperature: round6(entity.temperature),
      stabilityIndex: round6(entity.stabilityIndex),
      command: {
        ...entity.command,
        value: round6(entity.command.value)
      },
      nextPosition: {
        x: round6(entity.nextPosition.x),
        y: round6(entity.nextPosition.y),
        z: round6(entity.nextPosition.z)
      },
      nextVelocity: {
        x: round6(entity.nextVelocity.x),
        y: round6(entity.nextVelocity.y),
        z: round6(entity.nextVelocity.z)
      }
    }))
  };
}

function runGoNative(): LoopResult {
  const goWorkingDirectory = path.resolve(process.cwd(), "go");
  const stdout = execFileSync("go", ["run", "./cmd/sensor-actuation-loop"], {
    cwd: goWorkingDirectory,
    env: {
      ...process.env,
      GOFLAGS: "-tags=deterministic"
    },
    encoding: "utf8"
  });

  return JSON.parse(stdout) as LoopResult;
}

function main(): void {
  const tsOnly = normalize(runLoop("ts-only"));
  const goNative = normalize(runGoNative());

  assertLoopParity(goNative, { ...tsOnly, mode: "go-native" });

  console.log(JSON.stringify({
    tick: tsOnly.tick,
    entities: tsOnly.entities.length,
    commandTargetSample: tsOnly.entities[0]?.command.target,
    commandValueSample: tsOnly.entities[0]?.command.value,
    parity: true
  }, null, 2));
}

main();

function assertLoopParity(actual: LoopResult, expected: LoopResult, epsilon = 1e-5): void {
  assert.equal(actual.mode, expected.mode, "mode mismatch");
  assert.equal(actual.tick, expected.tick, "tick mismatch");
  assert.equal(actual.entities.length, expected.entities.length, "entity count mismatch");

  for (let index = 0; index < actual.entities.length; index++) {
    const actualEntity = actual.entities[index];
    const expectedEntity = expected.entities[index];

    assert.ok(actualEntity, `missing actual entity at index ${index}`);
    assert.ok(expectedEntity, `missing expected entity at index ${index}`);

    assert.equal(actualEntity.entityId, expectedEntity.entityId, `entityId mismatch at index ${index}`);
    assert.equal(actualEntity.domain, expectedEntity.domain, `domain mismatch at entity ${actualEntity.entityId}`);
    assertClose(actualEntity.sensorInput, expectedEntity.sensorInput, epsilon, `sensorInput mismatch at entity ${actualEntity.entityId}`);
    assertClose(actualEntity.temperature, expectedEntity.temperature, epsilon, `temperature mismatch at entity ${actualEntity.entityId}`);
    assertClose(actualEntity.stabilityIndex, expectedEntity.stabilityIndex, epsilon, `stabilityIndex mismatch at entity ${actualEntity.entityId}`);
    assert.equal(actualEntity.command.target, expectedEntity.command.target, `command target mismatch at entity ${actualEntity.entityId}`);
    assertClose(actualEntity.command.value, expectedEntity.command.value, epsilon, `command value mismatch at entity ${actualEntity.entityId}`);
    assert.equal(actualEntity.command.reason, expectedEntity.command.reason, `command reason mismatch at entity ${actualEntity.entityId}`);
    assert.equal(actualEntity.command.enabled, expectedEntity.command.enabled, `command enabled mismatch at entity ${actualEntity.entityId}`);
    assertClose(actualEntity.nextPosition.x, expectedEntity.nextPosition.x, epsilon, `nextPosition.x mismatch at entity ${actualEntity.entityId}`);
    assertClose(actualEntity.nextPosition.y, expectedEntity.nextPosition.y, epsilon, `nextPosition.y mismatch at entity ${actualEntity.entityId}`);
    assertClose(actualEntity.nextPosition.z, expectedEntity.nextPosition.z, epsilon, `nextPosition.z mismatch at entity ${actualEntity.entityId}`);
    assertClose(actualEntity.nextVelocity.x, expectedEntity.nextVelocity.x, epsilon, `nextVelocity.x mismatch at entity ${actualEntity.entityId}`);
    assertClose(actualEntity.nextVelocity.y, expectedEntity.nextVelocity.y, epsilon, `nextVelocity.y mismatch at entity ${actualEntity.entityId}`);
    assertClose(actualEntity.nextVelocity.z, expectedEntity.nextVelocity.z, epsilon, `nextVelocity.z mismatch at entity ${actualEntity.entityId}`);
  }
}

function assertClose(actual: number, expected: number, epsilon: number, message: string): void {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${message}: actual=${actual} expected=${expected}`);
}