import {
  BuildPhase4D,
  BuildPhaseId,
  ComponentCostRow,
  Model4D5DSummary,
  Params5D,
  SpacecraftSpec,
  SubsystemCategory,
} from '../types/spacecraft';

export const DEFAULT_PARAMS_5D: Params5D = {
  laborRateUsdHr: 185,
  launchCostUsdKg: 1450,
  contingencyPct: 18,
  shifts: 2,
  automationOffsetPct: 22,
};

const SUBSYSTEM_COST_MULT: Record<SubsystemCategory, number> = {
  Propulsion: 1.85,
  Structure: 0.72,
  Power: 1.35,
  Thermal: 1.15,
  Habitation: 1.25,
  Avionics: 2.35,
  Docking: 1.48,
  Cargo: 0.65,
  Cryogenics: 1.18,
};

const SUBSYSTEM_PHASE_MAP: Record<SubsystemCategory, BuildPhaseId> = {
  Structure: 'structure',
  Cargo: 'habitation',
  Habitation: 'habitation',
  Propulsion: 'propulsion',
  Cryogenics: 'propulsion',
  Power: 'power_thermal',
  Thermal: 'power_thermal',
  Avionics: 'avionics_dock',
  Docking: 'avionics_dock',
};

export function getComponentPhaseId(subsystem: SubsystemCategory): BuildPhaseId {
  return SUBSYSTEM_PHASE_MAP[subsystem] ?? 'structure';
}

export function getPhaseOrder(phaseId: BuildPhaseId): number {
  switch (phaseId) {
    case 'structure':
      return 1;
    case 'habitation':
      return 2;
    case 'propulsion':
      return 3;
    case 'power_thermal':
      return 4;
    case 'avionics_dock':
      return 5;
    case 'flight_test':
      return 6;
  }
}

export function compute4D5DModel(
  vessel: SpacecraftSpec,
  params: Params5D,
  playheadProgress: number
): Model4D5DSummary {
  const dryT = vessel.mass.dryTonnes;
  const wetT = vessel.mass.dryTonnes + vessel.mass.propellantTonnes + vessel.mass.payloadTonnes;

  // Scale factors driven by real vessel complexity & 5D economic levers
  const shiftAccel = params.shifts === 1 ? 1.22 : params.shifts === 2 ? 1.0 : 0.82;
  const shiftPenalty = params.shifts === 3 ? 1.08 : params.shifts === 1 ? 0.96 : 1.0;
  const autoMult = Math.max(0.55, 1 - params.automationOffsetPct / 100);
  const laborScale = (params.laborRateUsdHr / 185) * autoMult * shiftPenalty;
  const complexity =
    1 +
    (vessel.hasCentrifuge ? 0.28 : 0) +
    (vessel.archetype === 'fusion_courier' ? 0.42 : 0) +
    (vessel.archetype === 'science_frigate' ? 0.24 : 0) +
    Math.min(vessel.decks.length * 0.04, 0.24);

  const customD = params.customDurations ?? {};
  const baseDefs: Array<{
    id: BuildPhaseId;
    name: string;
    shortLabel: string;
    baseMonths: number;
    massShare: number;
    costShare: number;
    baseRisk: number;
    critical: boolean;
    subsystems: SubsystemCategory[];
    deliverable: string;
    colorHex: string;
  }> = [
    {
      id: 'structure',
      name: 'Phase 1 — Keel & Primary Spine',
      shortLabel: 'Structure',
      baseMonths: Math.max(4, Math.round((4 + dryT * 0.025) * shiftAccel)),
      massShare: 0.28,
      costShare: 0.14,
      baseRisk: 22,
      critical: true,
      subsystems: ['Structure'],
      deliverable: 'Al-Li orthogrid spine, thrust bulkhead & mating jigs',
      colorHex: '#64748b',
    },
    {
      id: 'habitation',
      name: 'Phase 2 — Decks, Hab & Cargo Bays',
      shortLabel: 'Hab / Cargo',
      baseMonths: Math.max(4, Math.round((4 + vessel.decks.length * 1.4) * shiftAccel)),
      massShare: 0.22,
      costShare: 0.21,
      baseRisk: vessel.hasCentrifuge ? 44 : 26,
      critical: true,
      subsystems: ['Habitation', 'Cargo'],
      deliverable: `${vessel.decks.length} deck modules, pressure shells & bay doors`,
      colorHex: '#38bdf8',
    },
    {
      id: 'propulsion',
      name: 'Phase 3 — Propulsion & Cryo Tanks',
      shortLabel: 'Propulsion',
      baseMonths: Math.max(5, Math.round((5 + (vessel.archetype === 'fusion_courier' ? 6 : 3)) * shiftAccel)),
      massShare: 0.26,
      costShare: 0.28,
      baseRisk: vessel.archetype === 'fusion_courier' ? 68 : 42,
      critical: true,
      subsystems: ['Propulsion', 'Cryogenics'],
      deliverable: `${vessel.propulsion.engineType} & propellant manifolds`,
      colorHex: '#f59e0b',
    },
    {
      id: 'power_thermal',
      name: 'Phase 4 — Power & Radiator Wings',
      shortLabel: 'Power / Thermal',
      baseMonths: Math.max(3, Math.round((3 + vessel.power.reactorMw * 0.15) * shiftAccel)),
      massShare: 0.16,
      costShare: 0.17,
      baseRisk: vessel.power.radiatorMw > 12 ? 48 : 30,
      critical: false,
      subsystems: ['Power', 'Thermal'],
      deliverable: `${vessel.power.reactorMw.toFixed(1)} MW bus & ${vessel.power.radiatorMw.toFixed(1)} MW radiators`,
      colorHex: '#fb7185',
    },
    {
      id: 'avionics_dock',
      name: 'Phase 5 — Avionics & UDC-18 Integration',
      shortLabel: 'Avionics / Dock',
      baseMonths: Math.max(3, Math.round(4 * shiftAccel)),
      massShare: 0.08,
      costShare: 0.12,
      baseRisk: 28,
      critical: true,
      subsystems: ['Avionics', 'Docking'],
      deliverable: '40 Gbps TSN optical bus, lidar & 1800 mm docking collars',
      colorHex: '#22d3ee',
    },
    {
      id: 'flight_test',
      name: 'Phase 6 — Verification & Flight Test',
      shortLabel: 'Flight Test',
      baseMonths: Math.max(2, Math.round(3 * shiftAccel)),
      massShare: 0,
      costShare: 0.08,
      baseRisk: 38,
      critical: true,
      subsystems: ['Propulsion', 'Avionics', 'Thermal'],
      deliverable: 'Wet dress rehearsal, hot-fire, gimbal sweep & acceptance',
      colorHex: '#34d399',
    },
  ];

  // Baseline unit manufacturing cost ($M) scaled to dry mass & complexity
  const baseDesignBuildUsdM = Number((dryT * 4.8 * complexity * laborScale).toFixed(1));
  const launchCostUsdM = Number(((dryT + vessel.mass.payloadTonnes * 0.5) * 1000 * params.launchCostUsdKg / 1e6).toFixed(1));
  const contingencyUsdM = Number(((baseDesignBuildUsdM + launchCostUsdM) * (params.contingencyPct / 100)).toFixed(1));
  const totalCapexUsdM = Number((baseDesignBuildUsdM + launchCostUsdM + contingencyUsdM).toFixed(1));
  const annualOpsUsdM = Number((dryT * 0.34 + vessel.crew * 1.45 + vessel.power.reactorMw * 0.85).toFixed(1));

  // Sequential schedule with overlapping power/thermal work for realism
  let cursor = 0;
  const rawPhases = baseDefs.map((def, idx) => {
    const durationMonths = Math.max(1, Math.round(customD[def.id] ?? def.baseMonths));
    let startMonth = cursor;
    if (def.id === 'power_thermal') {
      // Runs partly parallel with Phase 3 propulsion
      startMonth = Math.max(0, cursor - Math.round(durationMonths * 0.55));
    }
    const endMonth = startMonth + durationMonths;
    if (def.id !== 'power_thermal') {
      cursor = endMonth;
    } else {
      cursor = Math.max(cursor, endMonth - 1);
    }
    return {
      def,
      order: idx + 1,
      startMonth,
      durationMonths,
      endMonth,
    };
  });

  const totalDurationMonths = Math.max(
    1,
    Math.max(...rawPhases.map((p) => p.endMonth))
  );

  const phases: BuildPhase4D[] = rawPhases.map(({ def, order, startMonth, durationMonths, endMonth }) => ({
    id: def.id,
    order,
    name: def.name,
    shortLabel: def.shortLabel,
    startMonth,
    durationMonths,
    progressStart: startMonth / totalDurationMonths,
    progressEnd: endMonth / totalDurationMonths,
    costUsdM: Number((baseDesignBuildUsdM * def.costShare).toFixed(1)),
    massTonnes: Number((dryT * def.massShare).toFixed(1)),
    riskScore: Math.min(
      98,
      Math.round(def.baseRisk + (params.shifts === 3 ? 6 : 0) - params.contingencyPct * 0.3)
    ),
    criticalPath: def.critical,
    subsystems: def.subsystems,
    deliverable: def.deliverable,
    colorHex: def.colorHex,
  }));

  // Monthly S-curve for 5D Cost & Mass accumulation
  const sCurve: Model4D5DSummary['sCurve'] = [];
  let peakMonthlyBurnUsdM = 0;
  for (let m = 0; m <= totalDurationMonths; m++) {
    let cumCost = 0;
    let cumMass = 0;
    let monthBurn = 0;
    phases.forEach((p) => {
      const elapsed = Math.max(0, Math.min(p.durationMonths, m - p.startMonth));
      const frac = elapsed / Math.max(p.durationMonths, 1);
      cumCost += p.costUsdM * frac;
      cumMass += p.massTonnes * frac;
      if (m > p.startMonth && m <= p.startMonth + p.durationMonths) {
        monthBurn += p.costUsdM / Math.max(p.durationMonths, 1);
      }
    });
    // Add orbital launch & contingency ramp in final 25%
    const launchFrac = Math.max(0, (m / totalDurationMonths - 0.72) / 0.28);
    const totalCumCost = cumCost + (launchCostUsdM + contingencyUsdM) * Math.min(1, launchFrac);
    peakMonthlyBurnUsdM = Math.max(peakMonthlyBurnUsdM, monthBurn);
    sCurve.push({
      month: m,
      progress: m / totalDurationMonths,
      cumCostUsdM: Number(totalCumCost.toFixed(1)),
      cumMassTonnes: Number(cumMass.toFixed(1)),
      burnUsdM: Number(monthBurn.toFixed(1)),
    });
  }

  // Per-component 5D Cost/Mass/Risk breakdown
  const componentRows: ComponentCostRow[] = vessel.components.map((c) => {
    const mult = SUBSYSTEM_COST_MULT[c.subsystem] ?? 1.0;
    const matCost = (c.massKg * 0.0028 * mult);
    const laborCost = matCost * 1.45 * laborScale;
    const launch = (c.massKg * params.launchCostUsdKg) / 1e6;
    const risk = Math.min(
      95,
      Math.max(
        10,
        Math.round(
          (c.validationStatus === 'warn' ? 62 : c.validationStatus === 'pending' ? 48 : 24) +
            Math.max(0, (1.75 - c.safetyFactor) * 45)
        )
      )
    );
    return {
      componentId: c.id,
      code: c.code,
      name: c.name,
      subsystem: c.subsystem,
      phaseId: getComponentPhaseId(c.subsystem),
      massKg: c.massKg,
      materialCostUsdM: Number(matCost.toFixed(2)),
      mfgLaborUsdM: Number(laborCost.toFixed(2)),
      launchCostUsdM: Number(launch.toFixed(2)),
      totalUsdM: Number((matCost + laborCost + launch).toFixed(2)),
      riskScore: risk,
      safetyFactor: c.safetyFactor,
    };
  });

  const overallRiskScore = Math.round(
    phases.reduce((acc, p) => acc + p.riskScore, 0) / phases.length
  );

  // Earned Value snapshot at current playhead
  const clampedP = Math.max(0, Math.min(1, playheadProgress));
  const activePhase =
    phases.find((p) => clampedP >= p.progressStart && clampedP <= p.progressEnd) ??
    phases[phases.length - 1];
  const pvUsdM = Number((totalCapexUsdM * clampedP).toFixed(1));
  const spi = Number(
    (
      0.96 +
      (params.automationOffsetPct - 20) * 0.004 -
      (overallRiskScore > 45 ? 0.05 : 0)
    ).toFixed(2)
  );
  const cpi = Number(
    (
      1.0 +
      (params.contingencyPct - 18) * 0.003 -
      (params.shifts === 3 ? 0.06 : 0)
    ).toFixed(2)
  );
  const evUsdM = Number(Math.min(totalCapexUsdM, pvUsdM * spi).toFixed(1));
  const acUsdM = Number((evUsdM / Math.max(cpi, 0.5)).toFixed(1));

  return {
    phases,
    totalDurationMonths,
    totalCapexUsdM,
    baseDesignBuildUsdM,
    launchCostUsdM,
    contingencyUsdM,
    annualOpsUsdM,
    peakMonthlyBurnUsdM: Number(peakMonthlyBurnUsdM.toFixed(1)),
    dryMassTonnes: dryT,
    wetMassTonnes: wetT,
    costPerKgDryUsd: Math.round((totalCapexUsdM * 1e6) / Math.max(dryT * 1000, 1)),
    overallRiskScore,
    spi,
    cpi,
    evUsdM,
    pvUsdM,
    acUsdM,
    activePhase,
    componentRows,
    sCurve,
  };
}

export function getVessel4DProgressVisibility(
  subsystem: SubsystemCategory | undefined,
  phase4dProgress: number
): boolean {
  if (!subsystem) return true;
  const order = getPhaseOrder(getComponentPhaseId(subsystem));
  const threshold = (order - 1) / 5.4; // 0, 0.185, 0.37, 0.555, 0.74
  return phase4dProgress >= threshold;
}

export function export4D5DCsv(vessel: SpacecraftSpec, model: Model4D5DSummary): string {
  const header = 'Phase,StartMonth,DurationMonths,CriticalPath,CostUsdM,MassTonnes,RiskScore,Deliverable';
  const rows = model.phases.map(
    (p) =>
      `"${p.name}",${p.startMonth},${p.durationMonths},${p.criticalPath ? 'Yes' : 'No'},${p.costUsdM},${p.massTonnes},${p.riskScore},"${p.deliverable}"`
  );
  const compHeader = '\nCode,Component,Subsystem,Phase,MassKg,MaterialUsdM,LaborUsdM,LaunchUsdM,TotalUsdM,RiskScore';
  const compRows = model.componentRows.map(
    (c) =>
      `${c.code},"${c.name}",${c.subsystem},${c.phaseId},${c.massKg},${c.materialCostUsdM},${c.mfgLaborUsdM},${c.launchCostUsdM},${c.totalUsdM},${c.riskScore}`
  );
  return `# ${vessel.designation} ${vessel.name} 4D/5D Export\n${header}\n${rows.join('\n')}${compHeader}\n${compRows.join('\n')}\n`;
}
