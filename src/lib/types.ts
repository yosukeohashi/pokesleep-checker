// アプリ全体で使う型

export type Specialty = 'berry' | 'ingredient' | 'skill' | 'all';
export type EvalType = Specialty;
export type StatKey = 'speed' | 'ing' | 'skill' | 'energy' | 'exp';
export type SubRank = 'gold' | 'blue' | 'white';

export interface IngAmount { n: string; a: number }
export interface SkillData { name: string; max: number; rp: number[]; str?: number[]; berry?: number[] }
export interface PokemonEv {
  freq: number; ing: number; skill: number; carry: number; evos: number;
  berry: string; berryVal: number; pity: number; sk: SkillData; slots: IngAmount[][];
}
export interface Pokemon {
  prov?: string; name: string; dex?: number; type: Specialty; ings: string[];
  skill: string; cat: string; ev?: PokemonEv;
}
export type EvPoke = Pokemon & { ev: PokemonEv };
export interface SubSkill { name: string; rank: SubRank; w: number[]; tag?: 'rate' | 'level' | '' }
export interface Nature { name: string; up?: StatKey | ''; down?: StatKey | '' }
export interface Recipe { type: string; name: string; value: number; ings: IngAmount[] }
export interface Island { name: string; berries: string[]; note?: string; th: number[] }
export interface Rank { rank: string; min: number; label: string }
export interface PlayStyle { key: string; label: string; adopt: number; compromise: number }
export interface Option { key: string; label: string; default: boolean; desc: string }
export interface KeyLabel { key: string; label: string; desc?: string }
export interface SkillCat { label: string; rate: number; level: number; note: string }
export interface ItemAdviceDef { label: string; star3: number; star2: number; supply: string }

export interface Master {
  pokemon: Pokemon[];
  evolution: Record<string, string[]>;
  ev: {
    nature: Record<'speed' | 'ing' | 'skill' | 'energy', [number, number]>;
    sub: Record<string, number>;
    speedFloor: number; levelSpeed: number; carryPerEvolution: number;
    sleepMinutes: number; dayMinutes: number;
    energyBands: { min: number; factor: number }[];
    ingEnergy: Record<string, number>;
    samples: number; levelTableSamples: number;
  };
  energyModes: KeyLabel[]; defaultEnergyMode: string;
  skillAssumes: KeyLabel[]; defaultSkillAssume: string;
  blend: { weight: number; ev: number };
  itemAdvice: Record<'main' | 'sub' | 'mint', ItemAdviceDef>;
  subSeedUpgrade: Record<string, string>;
  options: Option[];
  goldBonus: { S: number; M: number };
  skillCats: Record<string, SkillCat>;
  natures: Nature[];
  natureWeight: Record<EvalType, Record<StatKey, number>>;
  subskills: SubSkill[];
  levels: { lv: number; mult: number }[];
  caps: { lv: number; label: string }[]; defaultCap: number;
  simulation: { samples: number; rarity: Record<SubRank, number> };
  medals: { slots: number; label: string }[];
  playStyles: PlayStyle[]; defaultPlayStyle: string;
  tags: string[];
  verdicts: Record<VerdictKey, { label: string; note: string }>;
  ingredientEval: { label: string; rule: string; w: number[] }[];
  formula: { base: number; subMult: number; natureMult: number };
  comment: { hi: number; lo: number; natureGood: number; natureBad: number; otherTypeGap: number };
  ranks: Rank[];
  sources: { label: string; url: string; note: string }[];
  extra: {
    recipes: Recipe[]; recipeBonus: number[]; recipeTypes: string[];
    pot: { base: number; campTicket: number };
    islands: Island[]; rankNames: string[];
    favoredBerry: number; teamHelpBonus: number;
    expTable: number[]; shardTable: number[]; expTableMax: number; lv65to70Candies: number;
    candyExp: [number, number][]; candyNature: { up: number; down: number };
    expTypes: { key: number; label: string }[]; expTypeAuto: Record<string, number>;
    recordStatus: string[]; glossary: [string, string][];
  };
}

export type VerdictKey = 'adopt' | 'compromise' | 'reselect';
export type Options = Record<string, boolean>;

// 判定の入力
export interface Ctx {
  pk: Pokemon | null;
  inputPk: Pokemon | null;
  type: Specialty;
  plan: 'auto' | EvalType;
  cap: number;
  style: string;
  medal: number;
  evos: number;
  seeds: number;
  energy: string;
  skillAssume: string;
  opts: Options;
  nature: Nature;
  subs: (SubSkill | null)[];
  sel: number[];
  target: string;
  curLv: number | null;
  nick: string;
}

// 期待値計算の入力・結果
export interface EvEvent { on?: boolean; name?: string; ingPlus: number; skillMult: number; berryMult: number; cookMult: number }
export interface EvInput {
  pk: Pokemon; level: number; nature: Nature; names: Set<string>; evos: number; sel: number[];
  seeds: number; mode: string; target: string; maxSkill: boolean; side?: boolean;
  teamHB?: number; berryMult?: number; event?: EvEvent | null;
}
export type EvBase = Omit<EvInput, 'nature' | 'names'>;
export interface EvResult {
  freq: number; helpsDay: number; helpsNight: number; ingP: number; skillP: number;
  carry: number; nFull: number; nightSneak: number; perBerry: number; bp: number;
  berries: number; berryE: number; ingCount: number; ingE: number; target: number;
  procs: number; skillLv: number; rp: number; strPer: number; skillE: number; skillRP: number;
  R: number; ingBreak: Record<string, number>;
  metric: Record<EvalType, number>;
}
export interface Ideal { value: number; nature: Nature; subs: (SubSkill | null)[]; neutral: number }
export interface Evaluation {
  type: EvalType; level: number; wIdeal: number; wRaw: number;
  ev: EvResult | null; evScore: number | null; ideal: Ideal | null; total: number;
}
export interface Dist { tot: Float64Array; evs: Float64Array | null }

// 保存した個体（GAS版のスプレッドシートと同じ項目）
export type Num = number | '';
export interface SavedRecord {
  id: string; date: string; ts: number; upd?: number;
  pokemon: string; inputName: string; memo: string;
  type?: EvalType; typeLabel: string; specialtyLabel: string;
  optionText: string; capLabel: string;
  topPct: Num; idealPct: Num; relative: Num;
  styleLabel: string; verdict: string; medalLabel: string;
  nature: string; subs: string[];
  ing30: string; ing60: string; target: string;
  scores: { berry: Num; ingredient: Num; skill: Num; all: Num };
  main: Num; rank: string; total: Num; evScore: Num; weightIdeal: Num;
  evValue: Num; evTop: Num; evos: Num; seeds: Num; energyLabel: string; curLv: Num;
  tags: string[]; status: string;
  /** まっしろミントを使った（性格の補正がない）。nature はゲームの表示どおり元の名前のまま */
  minted?: boolean;
}
export type RecordDraft = Omit<SavedRecord, 'id' | 'date' | 'ts' | 'upd' | 'tags' | 'status'>;
