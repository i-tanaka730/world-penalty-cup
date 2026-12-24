export type Skin = 'light' | 'tan' | 'asian' | 'dark';
export interface Look { model: string; skin: Skin; skinTint?: string; hair?: string; hairColor: string; brow: string; eye: 'brown' | 'blue'; boots: [string, string] }
export interface KickerStats { power: number; accuracy: number; curve: number; composure: number; chip: number }
export interface KeeperStats { reaction: number; dive: number; reach: number; catching: number; prediction: number }
export interface UnlockRule { stat: 'goals' | 'saves' | 'wins' | 'cups' | 'bestStreak' | 'bestSaveStreak' | 'gkBest'; value: number }
interface Person { id: string; name: string; latin: string; nation: string; number: number; bio: string; look: Look; unlock?: UnlockRule }
export interface Kicker extends Person { foot: 'R' | 'L'; stats: KickerStats }
export interface Keeper extends Person { height: number; stats: KeeperStats }

const look = (model: string, skin: Skin, hairColor: string, brow: string, boots: [string, string], o: Partial<Look> = {}): Look => ({ model, skin, hairColor, brow, boots, eye: 'brown', ...o });

export const KICKERS: Kicker[] = [
  { id: 'k01', name: '黒崎 蓮', latin: 'KUROSAKI', nation: 'jpn', number: 10, foot: 'R', bio: '寸分の狂いもない精密機械。迷わないことが最大の武器。', look: look('k01', 'asian', '#17120f', 'eyebrow001', ['#e8f3ff', '#1e6bff'], { hair: 'short02' }), stats: { power: 68, accuracy: 88, curve: 76, composure: 82, chip: 70 } },
  { id: 'k02', name: 'ルアン・タヴァレス', latin: 'TAVARES', nation: 'bra', number: 11, foot: 'L', bio: '左足から描く弧は、キーパーの指先を嘲笑う。', look: look('k02', 'dark', '#120d0a', 'eyebrow006', ['#ffe14a', '#0b8f3c'], { hair: 'short04', skinTint: '#ffeedd' }), stats: { power: 72, accuracy: 76, curve: 92, composure: 70, chip: 80 } },
  { id: 'k03', name: 'ヴィクトル・ハーグ', latin: 'HAAG', nation: 'nor', number: 9, foot: 'R', bio: '北の大砲。触れた手ごとネットに突き刺す。', look: look('k03', 'light', '#c9a166', 'eyebrow003', ['#ff4b2b', '#1a1a1a'], { hair: 'short02', eye: 'blue' }), stats: { power: 94, accuracy: 68, curve: 58, composure: 76, chip: 56 } },
  { id: 'k04', name: 'マテオ・リオス', latin: 'RIOS', nation: 'arg', number: 7, foot: 'L', bio: '大舞台ほど遊び心が顔を出す、チップの魔術師。', look: look('k04', 'tan', '#2b1a10', 'eyebrow009', ['#7fd3ff', '#ffffff'], { hair: 'short04' }), stats: { power: 62, accuracy: 82, curve: 84, composure: 88, chip: 94 }, unlock: { stat: 'goals', value: 15 } },
  { id: 'k05', name: 'イブラヒム・ディオプ', latin: 'DIOP', nation: 'sen', number: 19, foot: 'R', bio: '無回転の軌道は、本人にすら読めない。', look: look('k05', 'dark', '#0d0a08', 'eyebrow010', ['#21e08a', '#101010']), stats: { power: 90, accuracy: 74, curve: 64, composure: 72, chip: 60 }, unlock: { stat: 'wins', value: 3 } },
  { id: 'k06', name: 'レオ・ファン・ローン=森', latin: 'MORI', nation: 'ned', number: 8, foot: 'R', bio: '静かな瞳で最後まで待つ。先に動いた方の負け。', look: look('k06', 'light', '#4a2c18', 'eyebrow002', ['#ff8a1f', '#ffffff'], { hair: 'short02' }), stats: { power: 74, accuracy: 86, curve: 78, composure: 94, chip: 76 }, unlock: { stat: 'bestStreak', value: 7 } },
  { id: 'k07', name: '韓 智勲', latin: 'HAN', nation: 'kor', number: 17, foot: 'R', bio: '両足で鍛え上げた、全方位型のフィニッシャー。', look: look('k07', 'asian', '#1b1512', 'eyebrow004', ['#ff2f6d', '#ffffff'], { hair: 'short04' }), stats: { power: 84, accuracy: 84, curve: 80, composure: 80, chip: 74 }, unlock: { stat: 'wins', value: 8 } },
  { id: 'k08', name: 'カリーム・ベナリ', latin: 'BENALI', nation: 'fra', number: 10, foot: 'R', bio: '頂点に立った者だけが使える、完成されたエース。', look: look('k08', 'dark', '#1a100a', 'eyebrow006', ['#ffd76a', '#0c1d4f'], { hair: 'afro01', skinTint: '#fff2e4' }), stats: { power: 90, accuracy: 88, curve: 88, composure: 90, chip: 86 }, unlock: { stat: 'cups', value: 1 } },
  { id: 'k09', name: 'タイセイ', latin: 'TAISEI', nation: 'jpn', number: 13, foot: 'R', bio: '迷わず振り抜く、力でねじ伏せる本格派。', look: look('k09', 'asian', '#120e0c', 'eyebrow003', ['#ff6a2b', '#ffffff'], { hair: 'short04' }), stats: { power: 88, accuracy: 76, curve: 66, composure: 84, chip: 60 } },
  { id: 'k10', name: 'ハル', latin: 'HARU', nation: 'jpn', number: 9, foot: 'L', bio: '春風のようにやわらかい左足。気づけばボールは隅にある。', look: look('k10', 'asian', '#3a2417', 'eyebrow002', ['#ffb7d0', '#ffffff'], { hair: 'short02' }), stats: { power: 64, accuracy: 84, curve: 88, composure: 76, chip: 84 } },
];
export const KEEPERS: Keeper[] = [
  { id: 'g01', name: '真田 剛', latin: 'SANADA', nation: 'jpn', number: 1, height: 1.88, bio: '研究の鬼。データが導く一歩目の速さ。', look: look('g01', 'asian', '#14100e', 'eyebrow001', ['#ffffff', '#222222'], { hair: 'short04' }), stats: { reaction: 80, dive: 74, reach: 70, catching: 78, prediction: 86 } },
  { id: 'g02', name: 'マクシム・ブラント', latin: 'BRANDT', nation: 'ger', number: 1, height: 1.96, bio: 'ゴールを塞ぐ壁。真正面のボールは絶対に離さない。', look: look('g02', 'light', '#a57b45', 'eyebrow003', ['#111111', '#ffcf33'], { hair: 'short02', eye: 'blue' }), stats: { reaction: 70, dive: 70, reach: 88, catching: 92, prediction: 72 } },
  { id: 'g03', name: 'オスカル・ンゴマ', latin: 'NGOMA', nation: 'cmr', number: 16, height: 1.92, bio: '獣のような反射神経。逆を突かれても諦めない。', look: look('g03', 'dark', '#0d0a08', 'eyebrow010', ['#ff5a1f', '#141414']), stats: { reaction: 94, dive: 86, reach: 78, catching: 66, prediction: 64 }, unlock: { stat: 'saves', value: 12 } },
  { id: 'g04', name: 'ラファエル・コスタ', latin: 'COSTA', nation: 'por', number: 12, height: 1.86, bio: '弾けるバネで四隅へ飛ぶ、空中の芸術家。', look: look('g04', 'tan', '#24150d', 'eyebrow009', ['#e9e9e9', '#c4122f'], { hair: 'short02' }), stats: { reaction: 82, dive: 95, reach: 74, catching: 72, prediction: 74 }, unlock: { stat: 'bestSaveStreak', value: 4 } },
  { id: 'g05', name: 'トール・リンドクヴィスト', latin: 'LINDQVIST', nation: 'swe', number: 1, height: 1.99, bio: '199cmの巨人。腕を伸ばせば、そこはもうポスト。', look: look('g05', 'light', '#d8b878', 'eyebrow008', ['#1f5fff', '#ffe14a'], { hair: 'short04', eye: 'blue' }), stats: { reaction: 72, dive: 78, reach: 97, catching: 82, prediction: 74 }, unlock: { stat: 'gkBest', value: 12 } },
  { id: 'g06', name: 'ダヴィ・モレイラ', latin: 'MOREIRA', nation: 'bra', number: 23, height: 1.90, bio: 'PK戦のためだけに投入される、伝説の切り札。', look: look('g06', 'dark', '#1a100a', 'eyebrow006', ['#ffd76a', '#101010'], { hair: 'afro01', skinTint: '#fff2e4' }), stats: { reaction: 90, dive: 90, reach: 86, catching: 86, prediction: 92 }, unlock: { stat: 'cups', value: 2 } },
];

export type KitPattern = 'plain' | 'stripes' | 'hoops' | 'sash' | 'halves' | 'gradient' | 'chevron' | 'pin' | 'check';
export interface Kit { id: string; name: string; pattern: KitPattern; base: string; alt: string; trim: string; shorts: string; socks: string; number: string; unlock?: UnlockRule }
export interface Nation { id: string; name: string; code: string; flag: [dir: 'h' | 'v' | 'disc' | 'cross' | 'bend', ...colors: string[]]; kit: Kit; keeperKit: Kit; rank: number }
const kit = (id: string, pattern: KitPattern, base: string, alt: string, trim: string, shorts: string, socks: string, number: string, name = ''): Kit => ({ id, name, pattern, base, alt, trim, shorts, socks, number });
const gkKit = (id: string, base: string, alt: string, number = '#ffffff') => kit(`${id}-gk`, 'gradient', base, alt, alt, base, base, number);
const N = (id: string, name: string, code: string, rank: number, flag: Nation['flag'], k: Kit, gk: Kit): Nation => ({ id, name, code, rank, flag, kit: k, keeperKit: gk });
/** All kits are original designs using generic national colours only. */
export const NATIONS: Nation[] = [
  N('jpn', '日本', 'JPN', 78, ['disc', '#ffffff', '#bc002d'], kit('jpn', 'check', '#12235f', '#1c3690', '#e8364a', '#12235f', '#12235f', '#ffffff'), gkKit('jpn', '#e4572e', '#8c1f12')),
  N('bra', 'ブラジル', 'BRA', 92, ['disc', '#009b3a', '#fedf00', '#002776'], kit('bra', 'pin', '#f7d417', '#ecc200', '#0b7a3b', '#1b48a8', '#ffffff', '#0b6b34'), gkKit('bra', '#2ab573', '#0c5a37')),
  N('arg', 'アルゼンチン', 'ARG', 93, ['h', '#74acdf', '#ffffff', '#74acdf'], kit('arg', 'stripes', '#f4f8fc', '#79b7e6', '#1b2440', '#15203c', '#f4f8fc', '#15203c'), gkKit('arg', '#23a36b', '#0b4f35')),
  N('fra', 'フランス', 'FRA', 94, ['v', '#0055a4', '#ffffff', '#ef4135'], kit('fra', 'gradient', '#1a2a6c', '#0d1540', '#e8384f', '#f3f4f8', '#d92b3a', '#ffffff'), gkKit('fra', '#d9a400', '#7b5600')),
  N('ger', 'ドイツ', 'GER', 88, ['h', '#111111', '#dd0000', '#ffce00'], kit('ger', 'chevron', '#f6f6f6', '#1d1d1f', '#d8a417', '#17171a', '#f6f6f6', '#17171a'), gkKit('ger', '#1f8fb8', '#0a3f57')),
  N('eng', 'イングランド', 'ENG', 90, ['cross', '#ffffff', '#ce1124'], kit('eng', 'pin', '#f8f8fa', '#e4e6ee', '#1a2a5c', '#16244f', '#f8f8fa', '#c8102e'), gkKit('eng', '#6fbf3a', '#28611a')),
  N('esp', 'スペイン', 'ESP', 91, ['h', '#aa151b', '#f1bf00', '#aa151b'], kit('esp', 'hoops', '#c0151f', '#a30f18', '#f4c430', '#1a2350', '#1a2350', '#f4c430'), gkKit('esp', '#2f5fd0', '#112a68')),
  N('ned', 'オランダ', 'NED', 86, ['h', '#ae1c28', '#ffffff', '#21468b'], kit('ned', 'gradient', '#ff7a1a', '#e35205', '#101010', '#101010', '#ff7a1a', '#ffffff'), gkKit('ned', '#3b3f9e', '#17194f')),
  N('por', 'ポルトガル', 'POR', 87, ['v', '#046a38', '#da291c', '#da291c'], kit('por', 'halves', '#b3121f', '#7f0d18', '#0f6b3c', '#0f6b3c', '#b3121f', '#f5d76e'), gkKit('por', '#e8e34b', '#8f8b12', '#222222')),
  N('kor', '韓国', 'KOR', 76, ['disc', '#ffffff', '#cd2e3a'], kit('kor', 'chevron', '#e23a4b', '#b51e30', '#111418', '#111418', '#e23a4b', '#ffffff'), gkKit('kor', '#38b6c9', '#115d69')),
  N('nor', 'ノルウェー', 'NOR', 80, ['cross', '#ba0c2f', '#00205b'], kit('nor', 'sash', '#c4142f', '#13275e', '#ffffff', '#ffffff', '#13275e', '#ffffff'), gkKit('nor', '#f0a51e', '#8f5600')),
  N('sen', 'セネガル', 'SEN', 79, ['v', '#00853f', '#fdef42', '#e31b23'], kit('sen', 'chevron', '#f5f5f2', '#1a8f4b', '#e4c51d', '#f5f5f2', '#f5f5f2', '#14723b'), gkKit('sen', '#b04bd0', '#4e1a61')),
  N('cmr', 'カメルーン', 'CMR', 74, ['v', '#007a5e', '#ce1126', '#fcd116'], kit('cmr', 'halves', '#0f8052', '#0a6440', '#f7cf2e', '#c5162c', '#f0c420', '#f7e06a'), gkKit('cmr', '#eb5b25', '#7d2509')),
  N('swe', 'スウェーデン', 'SWE', 77, ['cross', '#006aa7', '#fecc02'], kit('swe', 'plain', '#ffd21f', '#f0be00', '#0a4d94', '#0a4d94', '#ffd21f', '#0a4d94'), gkKit('swe', '#d43d5c', '#6e1128')),
  N('mar', 'モロッコ', 'MAR', 83, ['disc', '#c1272d', '#006233'], kit('mar', 'sash', '#b81e2b', '#0f6a3b', '#0f6a3b', '#b81e2b', '#0f6a3b', '#ffffff'), gkKit('mar', '#34b3a0', '#0f5c50')),
  N('mex', 'メキシコ', 'MEX', 81, ['v', '#006847', '#ffffff', '#ce1126'], kit('mex', 'check', '#0c6b46', '#0a5a3a', '#e5243b', '#f7f7f5', '#c51a30', '#ffffff'), gkKit('mex', '#f2c230', '#94700b', '#222222')),
];
export const nation = (id: string) => NATIONS.find(n => n.id === id)!;

/** Selectable special uniforms (besides the national one). */
export const SPECIAL_KITS: Kit[] = [
  { ...kit('noir', 'pin', '#101116', '#1c1e27', '#e7c56a', '#101116', '#101116', '#e7c56a', 'ノワール・ゴールド'), unlock: { stat: 'goals', value: 40 } },
  { ...kit('sakura', 'gradient', '#ffd9e6', '#ff8fb4', '#7a1f45', '#ffffff', '#ffd9e6', '#7a1f45', '桜吹雪'), unlock: { stat: 'saves', value: 25 } },
  { ...kit('neon', 'chevron', '#141a3a', '#19f0d8', '#ff2fa8', '#141a3a', '#19f0d8', '#ffffff', 'ネオンナイト'), unlock: { stat: 'bestStreak', value: 12 } },
  { ...kit('champ', 'sash', '#fdf6e0', '#d6a531', '#b07d10', '#fdf6e0', '#d6a531', '#8a5f05', 'チャンピオン'), unlock: { stat: 'cups', value: 1 } },
];
export const findKit = (id: string, nationId: string): Kit => SPECIAL_KITS.find(k => k.id === id) ?? nation(nationId).kit;

export interface StadiumDef { id: string; name: string; city: string; blurb: string; unlock?: UnlockRule }
export const STADIUMS: StadiumDef[] = [
  { id: 'sakura', name: '桜都スーパードーム', city: '日本・東京', blurb: '摩天楼に囲まれた光のリング。夜桜が舞う近未来スタジアム。' },
  { id: 'crown', name: 'ロイヤル・クラウン・パーク', city: 'イングランド・ロンドン', blurb: '急勾配の四方スタンドと夜の雨。歌声が壁になる古典の聖地。' },
  { id: 'sol', name: 'エスタジオ・ド・ソル', city: 'ブラジル・リオ', blurb: '夕陽と岩山を望む巨大な一枚すり鉢。陽気な熱狂が降り注ぐ。', unlock: { stat: 'goals', value: 10 } },
  { id: 'alpen', name: 'アルペン・アレーナ', city: 'スイス・ツェルマット', blurb: '白銀の峰と澄んだ青空。木の大屋根が美しい山岳スタジアム。', unlock: { stat: 'saves', value: 8 } },
  { id: 'jewel', name: 'デザート・ジュエル', city: 'カタール・ドーハ', blurb: '黄金の格子屋根が輝く、砂漠の宝石。', unlock: { stat: 'wins', value: 5 } },
  { id: 'corona', name: 'グラン・コロナ', city: '決勝の地', blurb: '三層10万人。優勝者だけが凱旋できる、世界一の舞台。', unlock: { stat: 'cups', value: 1 } },
];
