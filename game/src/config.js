'use strict';

window.Solaris = window.Solaris || {};

window.Solaris.CONFIG = {
  TOTAL_LAPS: 3,
  FIXED_DT: 1 / 60,
  MAX_FRAME_DT: 0.05,
  GRID_ROWS: 3,
  GRID_COLS: 2,
  GRID_SPACING_Z: 5.8,
  GRID_SPACING_X: 4.4,
  COUNTDOWN_SECONDS: 3.1,

  // Kart physics parameters (units: meters, seconds)
  BASE_MAX_SPEED: 62,
  BASE_ACCEL: 38,
  BRAKE_DECEL: 58,
  COAST_DRAG: 14,
  OFFROAD_DRAG: 34,
  OFFROAD_SPEED_MULT: 0.62,
  SHORTCUT_SPEED_MULT: 1.07,

  STEER_RATE: 2.15,
  DRIFT_STEER_MULT: 1.48,
  DRIFT_SLIP_ANGLE: 0.34,
  DRIFT_MIN_SPEED: 24,
  DRIFT_TIER_TIMES: [0.35, 0.85, 1.45],
  DRIFT_BOOST_DURATIONS: [0.75, 1.25, 1.85],
  DRIFT_BOOST_SPEEDS: [16, 24, 32],

  PAD_BOOST_DURATION: 1.05,
  PAD_BOOST_SPEED: 26,
  SOLAR_SURGE_DURATION: 1.85,
  SOLAR_SURGE_SPEED: 30,
  COMET_DURATION: 3.2,
  COMET_SPEED: 38,

  SPIN_DURATION: 0.92,
  SPIN_SPEED_KEEP: 0.32,
  INVULN_AFTER_SPIN: 1.4,
  KART_RADIUS: 1.45,
  WALL_BOUNCE_KEEP: 0.72,

  ITEM_POD_RESPAWN: 4.5,
  ROULETTE_DURATION: 0.85,
};

window.Solaris.RACERS = [
  {
    id: 'vega',
    name: 'Vega',
    kartName: 'Crimson Dart',
    role: 'All-Rounder',
    primary: '#ff3b30',
    secondary: '#fff5f2',
    accent: '#ffcf40',
    helmet: '#1e293b',
    visor: '#38bdf8',
    speedStat: 1.01,
    accelStat: 1.02,
    handlingStat: 1.03,
  },
  {
    id: 'kaito',
    name: 'Kaito',
    kartName: 'Cobalt Arrow',
    role: 'Drift Master',
    primary: '#0088ff',
    secondary: '#e0f2fe',
    accent: '#22d3ee',
    helmet: '#0f172a',
    visor: '#facc15',
    speedStat: 1.00,
    accelStat: 1.01,
    handlingStat: 1.08,
  },
  {
    id: 'sola',
    name: 'Sola',
    kartName: 'Sunburst Wasp',
    role: 'Quick Launch',
    primary: '#f5b800',
    secondary: '#1e1b24',
    accent: '#ff6b2b',
    helmet: '#ffffff',
    visor: '#fb7185',
    speedStat: 0.99,
    accelStat: 1.08,
    handlingStat: 1.02,
  },
  {
    id: 'mirei',
    name: 'Mirei',
    kartName: 'Jade Viper',
    role: 'Apex Carver',
    primary: '#00c472',
    secondary: '#ecfdf5',
    accent: '#a3e635',
    helmet: '#064e3b',
    visor: '#fde047',
    speedStat: 0.99,
    accelStat: 1.03,
    handlingStat: 1.07,
  },
  {
    id: 'orin',
    name: 'Orin',
    kartName: 'Violet Comet',
    role: 'Top Speed',
    primary: '#9d4edd',
    secondary: '#f5f3ff',
    accent: '#f472b6',
    helmet: '#2e1065',
    visor: '#22d3ee',
    speedStat: 1.05,
    accelStat: 0.97,
    handlingStat: 0.97,
  },
  {
    id: 'taro',
    name: 'Taro',
    kartName: 'Copper Bull',
    role: 'Heavy Line',
    primary: '#ff7300',
    secondary: '#fff7ed',
    accent: '#fde047',
    helmet: '#431407',
    visor: '#67e8f9',
    speedStat: 1.03,
    accelStat: 0.99,
    handlingStat: 0.98,
  },
];

window.Solaris.ITEMS = {
  solar_surge: {
    id: 'solar_surge',
    name: 'SOLAR SURGE',
    icon: '☀',
    color: '#ffcf40',
    glow: 'rgba(255, 207, 64, 0.75)',
    desc: 'Instant high-energy solar boost',
  },
  ricochet_disc: {
    id: 'ricochet_disc',
    name: 'GYRO DISC',
    icon: '◎',
    color: '#22d3ee',
    glow: 'rgba(34, 211, 238, 0.8)',
    desc: 'Bouncing plasma ring that spins rivals',
  },
  seeker_bolt: {
    id: 'seeker_bolt',
    name: 'SEEKER BOLT',
    icon: '➤',
    color: '#f43f5e',
    glow: 'rgba(244, 63, 94, 0.82)',
    desc: 'Homing dart locking onto the racer ahead',
  },
  gel_mine: {
    id: 'gel_mine',
    name: 'GEL MINE',
    icon: '✦',
    color: '#a3e635',
    glow: 'rgba(163, 230, 53, 0.8)',
    desc: 'Drop a glowing hazard pod behind you',
  },
  aegis_pulse: {
    id: 'aegis_pulse',
    name: 'AEGIS PULSE',
    icon: '◈',
    color: '#60a5fa',
    glow: 'rgba(96, 165, 250, 0.82)',
    desc: 'Deflects incoming hits and bursts forward',
  },
  slipstream_comet: {
    id: 'slipstream_comet',
    name: 'COMET RUSH',
    icon: '☄',
    color: '#c084fc',
    glow: 'rgba(192, 132, 252, 0.88)',
    desc: 'Comeback overdrive tearing through the pack',
  },
};

window.Solaris.formatTime = function formatTime(seconds) {
  const safe = Math.max(0, seconds || 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return (
    String(mins).padStart(2, '0') +
    ':' +
    String(secs).padStart(2, '0') +
    '.' +
    String(cs).padStart(2, '0')
  );
};

window.Solaris.ordinalSuffix = function ordinalSuffix(rank) {
  if (rank === 1) return 'ST';
  if (rank === 2) return 'ND';
  if (rank === 3) return 'RD';
  return 'TH';
};
