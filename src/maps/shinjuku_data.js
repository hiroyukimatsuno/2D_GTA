// Declarative Data-Driven Master Definition for Greater Shinjuku (80 x 80 tiles)
// Covers 5 real-world megadistricts:
//   1. Kabukicho (Center: Ichibangai, Central Road, TOHO/Godzilla, CineCity, Golden Gai, Hanazono Shrine)
//   2. Shin-Okubo Koreatown & Okubo Park (North across Shokuan-dori)
//   3. Shinjuku East Exit, ALTA Plaza, Isetan & JR Shinjuku Station (South across Yasukuni-dori)
//   4. Nishi-Shinjuku Skyscrapers, Tocho Twin Towers & Central Park (West across JR Yamanote O-Guard!)
//   5. Shinjuku Ni-chome & Shinjuku Gyoen National Garden (Southeast across Meiji-dori)

export const PALETTES = {
  toho: {
    wallLit: '#edf2f7', wallMid: '#d5e0eb', wallShade: '#aebecd', plinth: '#7f93a8',
    roofLit: '#5b728a', roofMid: '#485d73', roofShade: '#354759', trim: '#f7fafc',
    awningA: '#c94c4c', awningB: '#faf6eb', roofStyle: 'flat',
  },
  tower: {
    wallLit: '#e3f1f7', wallMid: '#c4dfed', wallShade: '#98bdd1', plinth: '#759db3',
    roofLit: '#6c9db8', roofMid: '#54829c', roofShade: '#3c637a', trim: '#f2faff',
    awningA: '#4682b4', awningB: '#f7f8fa', roofStyle: 'flat',
  },
  tocho: {
    wallLit: '#dce3ec', wallMid: '#bdc8d6', wallShade: '#92a1b5', plinth: '#69788c',
    roofLit: '#526278', roofMid: '#414f63', roofShade: '#2e394a', trim: '#eef3f8',
    awningA: '#3b5998', awningB: '#f2f5f9', roofStyle: 'flat',
  },
  kabukiRed: {
    wallLit: '#f5ece0', wallMid: '#e6d6c3', wallShade: '#c7b39d', plinth: '#a8927c',
    roofLit: '#c96b59', roofMid: '#b05645', roofShade: '#8c4032', trim: '#fcf7f0',
    awningA: '#c94a4a', awningB: '#fcf6eb', roofStyle: 'flat',
  },
  goldenWood: {
    wallLit: '#d9ba96', wallMid: '#c29d76', wallShade: '#9e7a56', plinth: '#7d5f42',
    roofLit: '#636c7a', roofMid: '#4d5563', roofShade: '#383f4a', trim: '#f2e3cc',
    awningA: '#b84b44', awningB: '#f7eedc', roofStyle: 'pitched',
  },
  shrine: {
    wallLit: '#f2e8d8', wallMid: '#e0d1ba', wallShade: '#bfa98e', plinth: '#b84239',
    roofLit: '#4c806c', roofMid: '#3a6655', roofShade: '#284a3d', trim: '#c94238',
    awningA: '#c94238', awningB: '#faf4e6', roofStyle: 'pitched',
  },
  donki: {
    wallLit: '#f7e8bd', wallMid: '#e8d49b', wallShade: '#c9b379', plinth: '#4a5568',
    roofLit: '#5a6e8a', roofMid: '#475973', roofShade: '#344359', trim: '#fff9e6',
    awningA: '#d98a2b', awningB: '#fff9eb', roofStyle: 'flat',
  },
  hotel: {
    wallLit: '#eeeaf5', wallMid: '#dcd6eb', wallShade: '#bab2cf', plinth: '#968db0',
    roofLit: '#707da3', roofMid: '#5a668a', roofShade: '#424c6b', trim: '#f9f7fc',
    awningA: '#7a63a6', awningB: '#faf7f0', roofStyle: 'flat',
  },
  ward: {
    wallLit: '#e6efe8', wallMid: '#d0dfd4', wallShade: '#adc2b3', plinth: '#8da393',
    roofLit: '#72857a', roofMid: '#5b6e63', roofShade: '#43544a', trim: '#f5faf6',
    awningA: '#4e8064', awningB: '#f7f7f0', roofStyle: 'flat',
  },
  isetan: {
    wallLit: '#f5ead6', wallMid: '#e3d2b4', wallShade: '#c4af8d', plinth: '#8c7758',
    roofLit: '#7d6e58', roofMid: '#635644', roofShade: '#4a4031', trim: '#fff9ed',
    awningA: '#2f6b55', awningB: '#f7f1e1', roofStyle: 'flat',
  },
  koreatown: {
    wallLit: '#fde8e8', wallMid: '#f5cfcf', wallShade: '#d4a7a7', plinth: '#8f6565',
    roofLit: '#d95b72', roofMid: '#b8465b', roofShade: '#8f3244', trim: '#fff5f5',
    awningA: '#e04866', awningB: '#fff7f7', roofStyle: 'flat',
  },
};

// Zones carved BEFORE roads (roads automatically cut cleanly across plazas where needed!)
// Format: [c1, r1, c2, r2, tileName]
export const ZONES = [
  // 1. Parks & Gardens
  [27, 14, 33, 19, 'PARK'],  // 大久保公園 (Okubo Park)
  [29, 16, 30, 17, 'WATER'], // 大久保公園の池
  [50, 41, 55, 47, 'PARK'],  // 花園神社 境内 (Hanazono Shrine)
  [53, 44, 53, 48, 'PLAZA'], // 花園神社 参道
  [4, 62, 14, 75, 'PARK'],   // 新宿中央公園 (Shinjuku Central Park — West)
  [7, 67, 10, 70, 'WATER'],  // 中央公園 滝・噴水池
  [60, 54, 75, 75, 'PARK'],  // 新宿御苑 (Shinjuku Gyoen National Garden — SE!)
  [64, 60, 71, 67, 'WATER'], // 新宿御苑 大池
  [67, 60, 68, 67, 'PLAZA'], // 御苑 池の太鼓橋 (Walkable stone bridge across Gyoen Pond!)

  // 2. Bustling Plazas & Pedestrian Alleys
  [34, 27, 43, 36, 'PLAZA'], // シネシティ広場 ＆ 東宝ビル前広場
  [50, 28, 55, 39, 'PLAZA'], // 新宿ゴールデン街 路地広場
  [31, 53, 41, 58, 'PLAZA'], // 新宿東口・アルタ前広場 (Shinjuku East Exit Plaza)
  [28, 68, 46, 74, 'PLAZA'], // JR新宿駅 東口〜南口駅前ペデストリアン広場
  [9, 43, 16, 48, 'PLAZA'],  // 東京都庁 都民広場 (Tocho Citizens' Plaza)
  [45, 38, 45, 48, 'PLAZA'], // さくら通り (Pedestrian alley)
  [27, 43, 47, 43, 'PLAZA'], // 歌舞伎町一番街横丁
  [38, 8, 54, 8, 'PLAZA'],   // 新大久保 イケメン通り横丁

  // 3. Off-street Pay 'n' Spray Garage Bays
  [37, 23, 38, 24, 'PLAZA'], // 歌舞伎町北ガレージベイ（花道通り脇）
  [46, 33, 47, 34, 'PLAZA'], // 区役所前ガレージベイ
  [18, 38, 19, 39, 'PLAZA'], // 西新宿ガレージベイ
  [44, 62, 45, 63, 'PLAZA'], // 新宿東口ガレージベイ
];

// Continuous Road Network (carved ON TOP of zones so zero roads are ever severed!)
// Format: [c1, r1, c2, r2]
export const ROADS = [
  // Outer Shinjuku Ring Boulevards
  [2, 2, 77, 3],     // 北外周（大久保通り北）
  [2, 76, 77, 77],   // 南外周（甲州街道・南口通り）
  [2, 2, 3, 77],     // 西外周（十二社通り・西新宿公園通り）
  [76, 2, 77, 77],   // 東外周（外苑西・明治東通り）

  // Major East-West Arterials
  [2, 12, 77, 13],   // 大久保通り (Okubo-dori: Shin-Okubo main street!)
  [2, 21, 77, 22],   // 職安通り / 青梅街道北連絡 (Shokuan-dori — passes under JR O-Guard North!)
  [26, 25, 48, 26],  // 花道通り (Hanamichi-dori — Kabukicho North)
  [2, 36, 25, 37],   // 青梅街道 (Ome-kaido — Nishi-Shinjuku to O-Guard!)
  [26, 37, 48, 38],  // 歌舞伎町中通り (Kabukicho Naka-dori)
  [48, 39, 77, 40],  // ゴールデン街南・二丁目北通り (Crank continuation east!)
  [2, 49, 77, 51],   // 靖国通り (Yasukuni-dori: Grand 3-lane boulevard straight through Shinjuku O-Guard!)
  [26, 60, 58, 61],  // 新宿通り (Shinjuku-dori: Alta / Isetan / Kinokuniya main shopping street!)
  [2, 61, 26, 62],   // 西新宿中央通り (Connects Tocho & Central Park through South O-Guard to Shinjuku-dori!)

  // Major North-South Arterials
  [11, 2, 12, 77],   // 西新宿議事堂通り (Nishi-Shinjuku Skyscraper Avenue past Tocho!)
  [20, 2, 21, 77],   // 西新宿駅前通り (West side of JR tracks)
  [26, 2, 27, 77],   // 西武新宿通り (East side of JR tracks — Seibu-Shinjuku to East Exit!)
  [32, 38, 33, 50],  // 歌舞伎町一番街通り (Ichibangai South)
  [33, 25, 34, 38],  // 一番街クランク北 (Cranks past CineCity Plaza)
  [35, 13, 36, 25],  // 大久保公園東通り (Connects to Shin-Okubo!)
  [39, 37, 40, 50],  // セントラルロード / ゴジラロード (Straight from Yasukuni-dori to TOHO Cinemas!)
  [42, 51, 43, 68],  // 東口駅前通り (Connects Yasukuni-dori -> Alta -> Shinjuku-dori -> JR Station!)
  [48, 13, 49, 61],  // 区役所通り (Kuyakusho-dori — Shin-Okubo through Kabukicho to Shinjuku-dori!)
  [57, 2, 58, 77],   // 明治通り (Meiji-dori: Major North-South boulevard East of Kabukicho & Isetan!)
  [67, 2, 68, 52],   // 新宿二丁目仲通り (East entertainment avenue ending at Shinjuku Gyoen North Gate)
];

// Elevated JR Yamanote Line Viaduct along c = 24 (placed AFTER roads, leaving underpass tunnels open at road crossings!)
export const JR_VIADUCT_COL = 24;

// Hand-Placed Authentic Buildings (100% 接道義務: every single building faces an open street, alley, or plaza!)
// Format: { c, r, w, h, height, pal, accent, sign, interiorId? }
export const BUILDINGS = [
  // === 1. 歌舞伎町コア (KABUKICHO CORE) ===
  { c: 38, r: 28, w: 5, h: 3, height: 2.15, pal: 'toho', accent: '#c94c4c', sign: 'TOHO CINEMAS' },
  { c: 44, r: 27, w: 3, h: 2, height: 1.45, pal: 'kabukiRed', accent: '#d98836', sign: 'カラオケ館' },
  { c: 44, r: 31, w: 3, h: 2, height: 1.35, pal: 'hotel', accent: '#7a63a6', sign: '裏カジノ・ゲーム', interiorId: 'casino' },
  { c: 29, r: 27, w: 4, h: 4, height: 2.35, pal: 'tower', accent: '#4682b4', sign: '歌舞伎町タワー' },
  { c: 29, r: 33, w: 3, h: 3, height: 1.45, pal: 'kabukiRed', accent: '#c9534b', sign: '西武新宿 PePe' },
  { c: 29, r: 39, w: 2, h: 3, height: 1.30, pal: 'hotel', accent: '#4a85a8', sign: '歌舞伎町アジト', interiorId: 'safehouse' },
  { c: 29, r: 45, w: 2, h: 3, height: 1.25, pal: 'donki', accent: '#d98836', sign: '焼肉・ホルモン' },

  // 一番街 ＆ セントラルロード
  { c: 35, r: 39, w: 3, h: 3, height: 1.35, pal: 'kabukiRed', accent: '#c94a4a', sign: '居酒屋 一番街' },
  { c: 35, r: 45, w: 3, h: 3, height: 1.50, pal: 'donki', accent: '#d98a2b', sign: 'ドン・キホーテ', interiorId: 'donki' },
  { c: 42, r: 39, w: 2, h: 3, height: 1.25, pal: 'hotel', accent: '#8263a3', sign: '雀荘・クラブ' },
  { c: 42, r: 45, w: 2, h: 3, height: 1.15, pal: 'kabukiRed', accent: '#c94a4a', sign: '歌舞伎町交番' },

  // 区役所通り沿い
  { c: 46, r: 39, w: 2, h: 3, height: 1.55, pal: 'ward', accent: '#4e8064', sign: '新宿区役所' },
  { c: 46, r: 45, w: 2, h: 3, height: 1.45, pal: 'toho', accent: '#4a85a8', sign: '新宿中央銀行', interiorId: 'bank' },

  // 新宿ゴールデン街 (Tiny cozy wooden bars & ramen shop!)
  { c: 51, r: 29, w: 1, h: 2, height: 0.65, pal: 'goldenWood', accent: '#b84b44', sign: 'BAR 琥珀', interiorId: 'ramen_bar' },
  { c: 53, r: 29, w: 1, h: 2, height: 0.62, pal: 'goldenWood', accent: '#c97836', sign: '博多ラーメン' },
  { c: 55, r: 29, w: 1, h: 2, height: 0.66, pal: 'goldenWood', accent: '#4f8266', sign: 'スナック花園' },
  { c: 51, r: 33, w: 1, h: 2, height: 0.64, pal: 'goldenWood', accent: '#b84b44', sign: 'やきとり横丁' },
  { c: 53, r: 33, w: 1, h: 2, height: 0.68, pal: 'goldenWood', accent: '#8263a3', sign: 'ジャズ酒場' },
  { c: 55, r: 33, w: 1, h: 2, height: 0.62, pal: 'goldenWood', accent: '#c97836', sign: 'おでん処' },
  { c: 51, r: 37, w: 1, h: 1, height: 0.65, pal: 'goldenWood', accent: '#4f8266', sign: '深夜食堂' },
  { c: 53, r: 37, w: 1, h: 1, height: 0.63, pal: 'goldenWood', accent: '#b84b44', sign: '純喫茶' },

  // 花園神社
  { c: 51, r: 41, w: 4, h: 2, height: 0.92, pal: 'shrine', accent: '#c94238', sign: '花園神社' },

  // 職安通り北・ホテル街
  { c: 38, r: 14, w: 4, h: 2, height: 1.35, pal: 'hotel', accent: '#7a63a6', sign: 'ホテル街' },
  { c: 38, r: 18, w: 4, h: 2, height: 1.15, pal: 'kabukiRed', accent: '#d98836', sign: 'バッティング' },
  { c: 43, r: 14, w: 4, h: 2, height: 1.30, pal: 'donki', accent: '#4a85a8', sign: '天然温泉スパ' },
  { c: 43, r: 18, w: 4, h: 2, height: 1.20, pal: 'kabukiRed', accent: '#c9534b', sign: 'サウナ＆カプセル' },
  { c: 51, r: 14, w: 4, h: 2, height: 1.35, pal: 'ward', accent: '#4e8064', sign: '東新宿スクエア' },
  { c: 51, r: 18, w: 4, h: 2, height: 1.20, pal: 'hotel', accent: '#8263a3', sign: 'ライブハウス' },

  // === 2. 新大久保コリアンタウン (SHIN-OKUBO KOREATOWN — North) ===
  { c: 29, r: 5, w: 4, h: 2, height: 1.25, pal: 'koreatown', accent: '#e04866', sign: '新大久保駅ビル' },
  { c: 29, r: 9, w: 4, h: 2, height: 1.15, pal: 'donki', accent: '#d98a2b', sign: '韓国スーパー' },
  { c: 35, r: 5, w: 4, h: 2, height: 1.20, pal: 'koreatown', accent: '#e04866', sign: 'サムギョプサル' },
  { c: 41, r: 5, w: 4, h: 2, height: 1.15, pal: 'hotel', accent: '#8263a3', sign: 'K-COSME & CAFE' },
  { c: 47, r: 5, w: 4, h: 2, height: 1.25, pal: 'koreatown', accent: '#c94a4a', sign: '屋台タッカルビ' },
  { c: 39, r: 9, w: 4, h: 2, height: 1.10, pal: 'goldenWood', accent: '#c97836', sign: 'チーズハットグ' },
  { c: 45, r: 9, w: 4, h: 2, height: 1.15, pal: 'koreatown', accent: '#e04866', sign: 'ソウル市場' },
  { c: 51, r: 9, w: 4, h: 2, height: 1.20, pal: 'donki', accent: '#d98836', sign: '韓流チキン' },
  { c: 60, r: 5, w: 5, h: 3, height: 1.40, pal: 'ward', accent: '#4e8064', sign: '戸山ハイツ' },
  { c: 60, r: 15, w: 5, h: 3, height: 1.35, pal: 'toho', accent: '#4a85a8', sign: '東新宿オフィス' },
  { c: 70, r: 5, w: 4, h: 3, height: 1.30, pal: 'hotel', accent: '#7a63a6', sign: '明治通りタワー' },
  { c: 70, r: 15, w: 4, h: 3, height: 1.25, pal: 'kabukiRed', accent: '#c9534b', sign: '新宿北病院' },

  // === 3. 新宿駅東口・アルタ・伊勢丹 (SHINJUKU EAST EXIT & ISETAN — South) ===
  { c: 35, r: 53, w: 5, h: 3, height: 1.85, pal: 'tower', accent: '#c94c4c', sign: '新宿 ALTA' },
  { c: 28, r: 54, w: 2, h: 4, height: 1.50, pal: 'donki', accent: '#d98a2b', sign: '百果園・東口街' },
  { c: 45, r: 54, w: 2, h: 4, height: 1.65, pal: 'toho', accent: '#4a85a8', sign: '紀伊國屋書店' },
  { c: 51, r: 53, w: 5, h: 5, height: 1.95, pal: 'isetan', accent: '#2f6b55', sign: '伊勢丹 ISETAN' },
  { c: 30, r: 63, w: 5, h: 3, height: 1.75, pal: 'toho', accent: '#c94c4c', sign: 'ビックロ・東口' },
  { c: 37, r: 63, w: 4, h: 3, height: 1.65, pal: 'isetan', accent: '#d98836', sign: 'ルミネエスト' },
  { c: 51, r: 63, w: 5, h: 4, height: 1.70, pal: 'hotel', accent: '#7a63a6', sign: 'マルイ本館' },
  { c: 31, r: 70, w: 10, h: 3, height: 1.80, pal: 'tocho', accent: '#2f855a', sign: 'JR 新宿駅 SHINJUKU STA.' },
  { c: 49, r: 70, w: 6, h: 4, height: 2.05, pal: 'tower', accent: '#4682b4', sign: 'NEWoMan 南口' },

  // === 4. 西新宿超高層ビル街 ＆ 東京都庁 (NISHI-SHINJUKU SKYSCRAPERS — West) ===
  // 東京都庁 第一本庁舎（ツインタワー風ランドマーク！）
  { c: 5, r: 42, w: 4, h: 6, height: 2.75, pal: 'tocho', accent: '#3b5998', sign: '東京都庁 第一庁舎' },
  { c: 5, r: 53, w: 4, h: 5, height: 2.45, pal: 'tocho', accent: '#3b5998', sign: '東京都庁 第二庁舎' },
  { c: 14, r: 40, w: 4, h: 4, height: 2.40, pal: 'tower', accent: '#4682b4', sign: '京王プラザホテル' },
  { c: 14, r: 53, w: 4, h: 5, height: 2.50, pal: 'toho', accent: '#4a85a8', sign: '新宿センタービル' },
  { c: 14, r: 26, w: 4, h: 4, height: 2.55, pal: 'tower', accent: '#4682b4', sign: 'コクーンタワー' },
  { c: 14, r: 33, w: 4, h: 3, height: 2.30, pal: 'tocho', accent: '#5280b3', sign: '損保ジャパンビル' },
  { c: 5, r: 25, w: 4, h: 4, height: 2.35, pal: 'toho', accent: '#3b5998', sign: '新宿住友ビル' },
  { c: 5, r: 32, w: 4, h: 4, height: 2.40, pal: 'tower', accent: '#4682b4', sign: '新宿三井ビル' },
  { c: 5, r: 15, w: 4, h: 4, height: 1.85, pal: 'ward', accent: '#4e8064', sign: '西新宿アイランド' },
  { c: 14, r: 15, w: 4, h: 4, height: 1.95, pal: 'toho', accent: '#4a85a8', sign: '新宿野村ビル' },
  { c: 5, r: 6, w: 4, h: 4, height: 1.35, pal: 'hotel', accent: '#7a63a6', sign: '北新宿マンション' },
  { c: 14, r: 6, w: 4, h: 4, height: 1.40, pal: 'kabukiRed', accent: '#c9534b', sign: '青梅街道ビル' },
  { c: 17, r: 65, w: 3, h: 5, height: 2.20, pal: 'tocho', accent: '#3b5998', sign: 'パークハイアット' },

  // === 5. 新宿二丁目 ＆ 新宿御苑北 (NI-CHOME & GYOEN — East/Southeast) ===
  { c: 60, r: 26, w: 4, h: 3, height: 1.30, pal: 'hotel', accent: '#d946ef', sign: 'CLUB ARCADIA' },
  { c: 60, r: 32, w: 4, h: 3, height: 1.25, pal: 'koreatown', accent: '#ec4899', sign: '二丁目 BAR 街' },
  { c: 70, r: 26, w: 4, h: 3, height: 1.35, pal: 'hotel', accent: '#8b5cf6', sign: 'RAINBOW LOUNGE' },
  { c: 70, r: 32, w: 4, h: 3, height: 1.20, pal: 'goldenWood', accent: '#d98836', sign: '深夜ビストロ' },
  { c: 60, r: 43, w: 5, h: 3, height: 1.35, pal: 'isetan', accent: '#2f6b55', sign: '御苑前カフェテラス' },
  { c: 70, r: 43, w: 4, h: 3, height: 1.25, pal: 'ward', accent: '#4e8064', sign: '新宿御苑 管理門' },
];

// Traffic Light Intersections (working N-S / E-W signal phases!)
export const TRAFFIC_LIGHTS = [
  { col: 26, row: 50, name: '新宿大ガード東交差点' },
  { col: 39, row: 50, name: '歌舞伎町・靖国通り交差点' },
  { col: 48, row: 50, name: '区役所通り・靖国通り交差点' },
  { col: 57, row: 50, name: '明治通り・靖国通り交差点' },
  { col: 42, row: 60, name: 'アルタ前・新宿通り交差点' },
  { col: 57, row: 60, name: '伊勢丹前・明治通り交差点' },
  { col: 11, row: 50, name: '都庁前交差点' },
  { col: 11, row: 36, name: '西新宿・青梅街道交差点' },
  { col: 35, row: 21, name: '職安通り・大久保公園交差点' },
  { col: 57, row: 21, name: '東新宿交差点' },
];

// Enterable Building Doorways (glowing welcome mat right outside the building's front door!)
export const DOORWAYS = [
  {
    id: 'donki',
    label: 'ドン・キホーテ 武装店',
    prompt: '[E] ドン・キホーテ店内へ入る（武装・ニトロ購入）',
    x: 36.5,
    y: 48.4,
    color: '#f7d560',
  },
  {
    id: 'bank',
    label: '新宿中央銀行',
    prompt: '[E] 新宿中央銀行ロビーへ入る（金庫強盗可能！）',
    x: 47.0,
    y: 48.4,
    color: '#74ccf2',
  },
  {
    id: 'ramen_bar',
    label: 'ゴールデン街「BAR 琥珀・博多ラーメン」',
    prompt: '[E] BAR 琥珀＆ラーメン店内へ入る（回復・最大HP強化）',
    x: 51.5,
    y: 31.4,
    color: '#ff8787',
  },
  {
    id: 'safehouse',
    label: '歌舞伎町ペントハウス（アジト）',
    prompt: '[E] 歌舞伎町アジトへ入る（セーブ・武器庫・ガレージ）',
    x: 30.0,
    y: 42.4,
    color: '#69f082',
  },
  {
    id: 'casino',
    label: '歌舞伎町 裏カジノ＆スロット',
    prompt: '[E] 裏カジノ店内へ入る（ハイ＆ロー・スロット）',
    x: 45.5,
    y: 33.4,
    color: '#e599f7',
  },
];
