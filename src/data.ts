import { AppData } from './types';

export const initialData: AppData = {
  masters: [
    {
      id: 'm1',
      name: 'Cinematic Portrait',
      content: 'masterpiece, best quality, highly detailed, cinematic lighting, 8k resolution, raw photo',
    },
    {
      id: 'm2',
      name: 'Anime Illustration',
      content: 'masterpiece, best quality, ultra-detailed, illustration, vibrant colors, anime style',
    },
    {
      id: 'm3',
      name: 'Cyberpunk Aesthetic',
      content: 'masterpiece, best quality, neon lighting, highly detailed, cyberpunk style, dark atmosphere',
    },
  ],
  negatives: [
    {
      id: 'n1',
      name: 'Standard Negative',
      content: 'lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, blurry',
    },
  ],
  parts: [
    // Section 1: 構図・アングル・人数構成
    { id: 'p1_1', section: 1, category: 'Composition', name: '1 Girl', content: '1girl, solo', isPinned: true },
    { id: 'p1_2', section: 1, category: 'Composition', name: '1 Boy', content: '1boy, solo', isPinned: false },
    { id: 'p1_3', section: 1, category: 'Composition', name: 'Cowboy Shot', content: 'cowboy shot', isPinned: true },
    { id: 'p1_4', section: 1, category: 'Composition', name: 'Close up', content: 'close up, portrait', isPinned: false },
    { id: 'p1_5', section: 1, category: 'Composition', name: 'From Below', content: 'from below', isPinned: false },

    // Section 2: ポーズ・アクション
    { id: 'p2_1', section: 2, category: 'Pose', name: 'Sitting', content: 'sitting', isPinned: true },
    { id: 'p2_2', section: 2, category: 'Pose', name: 'Lying Down', content: 'lying, on stomach', isPinned: false },
    { id: 'p2_3', section: 2, category: 'Pose', name: 'Standing', content: 'standing', isPinned: false },
    { id: 'p2_4', section: 2, category: 'Pose', name: 'Looking Back', content: 'looking back over shoulder', isPinned: true },
    { id: 'p2_5', section: 2, category: 'Pair', name: 'Back to Back', content: 'two girls, back to back', isPinned: false },
    { id: 'p2_6', section: 2, category: 'Pair', name: 'Holding Hands', content: 'two people, holding hands', isPinned: false },
    { id: 'p2_7', section: 2, category: 'Group', name: '3 Girls', content: '3 girls, group', isPinned: false },
    { id: 'p2_8', section: 2, category: 'Group', name: 'Crowd', content: 'crowd, multiple people', isPinned: false },

    // Section 3: 詳細な特徴・肉体ディテール・エフェクト
    { id: 'p3_1', section: 3, category: 'Features', name: 'Detailed Eyes', content: 'detailed beautiful eyes', isPinned: true },
    { id: 'p3_2', section: 3, category: 'Features', name: 'Blonde Hair', content: 'blonde hair, long hair', isPinned: false },
    { id: 'p3_3', section: 3, category: 'Effects', name: 'Lens Flare', content: 'lens flare, bloom', isPinned: true },
    { id: 'p3_4', section: 3, category: 'Effects', name: 'Particulate', content: 'floating dust, glowing particles', isPinned: false },
    { id: 'p3_5', section: 3, category: 'Features', name: 'Tattoo', content: 'intricate body tattoo', isPinned: false },

    // Section 4: 衣装・シチュエーション・背景
    { id: 'p4_1', section: 4, category: 'Costume', name: 'Techwear', content: 'black techwear jacket, tactical gear', isPinned: true },
    { id: 'p4_2', section: 4, category: 'Costume', name: 'Suit', content: 'formal black suit, tie', isPinned: false },
    { id: 'p4_3', section: 4, category: 'Background', name: 'Rainy City', content: 'rainy city street, neon signs, night', isPinned: true },
    { id: 'p4_4', section: 4, category: 'Background', name: 'Sci-fi Lab', content: 'sci-fi laboratory, monitors, cables', isPinned: false },
    { id: 'p4_5', section: 4, category: 'Situation', name: 'Looking at Viewer', content: 'looking at viewer, serious expression', isPinned: true },
  ],
};

export const initialObjectSpaceData: AppData = {
  masters: [
    {
      id: 'os_m1',
      name: 'Studio Object Photography',
      content: 'masterpiece, best quality, commercial product photography, crisp focus, high resolution, 8k, realistic textures, subtle shadows',
    },
    {
      id: 'os_m2',
      name: 'Traditional Craft Still Life',
      content: 'masterpiece, best quality, museum exhibition lighting, fine art still life photography, shallow depth of field, rich organic textures, quiet atmosphere',
    },
    {
      id: 'os_m3',
      name: 'Architectural & Interior',
      content: 'masterpiece, best quality, architectural digest photography, natural daylight, balanced composition, photorealistic, sharp details',
    },
  ],
  negatives: [
    {
      id: 'os_n1',
      name: 'Object & Space Negative',
      content: 'lowres, blurry, deformed geometry, distorted perspective, floating disconnected parts, harsh overexposed glare, plastic fake look, watermark, text, signature, people, human',
    },
  ],
  memos: [
    {
      id: 'os_memo_1',
      name: '物体・空間プロンプト構成メモ',
      content: 'no humans, still life,\n[被写体・オブジェクト],\n[設置場所・台座],\n[空間・背景],\n[素材・質感 / ライティング / カメラ]',
    },
  ],
  parts: [
    // Section 1: 構図・カメラ (Composition & Camera)
    { id: 'os_p1_1', section: 1, category: 'カメラ・画角', name: 'アイレベル (Eye Level)', content: 'eye-level shot, straight-on view', isPinned: true },
    { id: 'os_p1_2', section: 1, category: 'カメラ・画角', name: 'やや俯瞰 (Slightly High Angle)', content: 'slightly high angle, three-quarter view', isPinned: true },
    { id: 'os_p1_3', section: 1, category: 'カメラ・画角', name: '真俯瞰 (Top-down Flatlay)', content: 'top-down view, flat lay composition', isPinned: false },
    { id: 'os_p1_4', section: 1, category: 'カメラ・画角', name: 'マクロ接写 (Macro Close-up)', content: 'macro photography, extreme close-up, shallow depth of field', isPinned: false },
    { id: 'os_p1_5', section: 1, category: '構図・余白', name: '中央配置・余白あり', content: 'centered composition, minimalist negative space', isPinned: false },
    { id: 'os_p1_6', section: 1, category: '構図・余白', name: '人物なし (No Humans)', content: 'no humans, still life', isPinned: true },

    // Section 2: 物体・オブジェクト (Object & Subject)
    { id: 'os_p2_1', section: 2, category: 'オブジェクト種別', name: 'フィギュア・造形物', content: 'intricately sculpted collectible figurine, fine painted details', isPinned: true },
    { id: 'os_p2_2', section: 2, category: 'オブジェクト種別', name: '盆栽 (Bonsai)', content: 'aged Japanese pine bonsai tree, gnarled trunk, mossy soil', isPinned: true },
    { id: 'os_p2_3', section: 2, category: 'オブジェクト種別', name: '伝統工芸・陶磁器', content: 'handcrafted ceramic vase, traditional Japanese pottery, subtle glaze variations', isPinned: true },
    { id: 'os_p2_4', section: 2, category: 'オブジェクト種別', name: '木工・漆器', content: 'traditional Japanese lacquerware bowl, delicate gold maki-e accents', isPinned: false },
    { id: 'os_p2_5', section: 2, category: 'オブジェクト種別', name: 'インダストリアルプロダクト', content: 'precision machined aluminum instrument, anodized finish, industrial design object', isPinned: false },
    { id: 'os_p2_6', section: 2, category: '配置・設置状態', name: '木製テーブルの上', content: 'placed on a weathered dark wood table', isPinned: true },
    { id: 'os_p2_7', section: 2, category: '配置・設置状態', name: '展示台座・ペデスタル', content: 'displayed on a matte stone pedestal', isPinned: false },
    { id: 'os_p2_8', section: 2, category: '配置・設置状態', name: '床の間・和の敷物', content: 'resting on a woven tatami mat and wooden display board', isPinned: false },

    // Section 3: 空間・環境 (Space & Environment)
    { id: 'os_p3_1', section: 3, category: '空間・インテリア', name: '和室・床の間', content: 'traditional Japanese tatami room, shoji paper screens, calm interior', isPinned: true },
    { id: 'os_p3_2', section: 3, category: '空間・インテリア', name: 'ミニマルスタジオ背景', content: 'clean minimalist studio backdrop, neutral warm gray wall', isPinned: true },
    { id: 'os_p3_3', section: 3, category: '空間・インテリア', name: '職人のアトリエ', content: 'quiet craftsman workshop, wooden shelves, soft natural clutter in background', isPinned: false },
    { id: 'os_p3_4', section: 3, category: '空間・インテリア', name: 'コンクリート建築空間', content: 'brutalist concrete interior, architectural geometry, clean shadows', isPinned: false },
    { id: 'os_p3_5', section: 3, category: '風景・屋外空間', name: '枯山水・日本庭園', content: 'zen rock garden, raked gravel, moss-covered stones, quiet courtyard', isPinned: false },
    { id: 'os_p3_6', section: 3, category: '風景・屋外空間', name: '朝霧の針葉樹林', content: 'misty pine forest at dawn, atmospheric depth, tranquil wilderness', isPinned: false },

    // Section 4: 質感・光・演出 (Material & Lighting)
    { id: 'os_p4_1', section: 4, category: 'マテリアル・質感', name: '釉薬・セラミック質感', content: 'ceramic glaze texture, subtle crazing, tactile matte clay', isPinned: true },
    { id: 'os_p4_2', section: 4, category: 'マテリアル・質感', name: '木目・経年変化', content: 'natural wood grain texture, aged patina, fine surface imperfections', isPinned: false },
    { id: 'os_p4_3', section: 4, category: 'マテリアル・質感', name: '艶消し金属・ヘアライン', content: 'brushed matte metal texture, subtle specular highlights', isPinned: false },
    { id: 'os_p4_4', section: 4, category: 'マテリアル・質感', name: '透過ガラス・翡翠', content: 'translucent glass and jade material, soft subsurface scattering', isPinned: false },
    { id: 'os_p4_5', section: 4, category: 'ライティング・空気感', name: '障子越しの柔らかい自然光', content: 'soft diffused window light through shoji screen, gentle shadow falloff', isPinned: true },
    { id: 'os_p4_6', section: 4, category: 'ライティング・空気感', name: '展示スポット・リムライト', content: 'dramatic museum spotlight, crisp rim lighting, dark background falloff', isPinned: false },
    { id: 'os_p4_7', section: 4, category: 'ライティング・空気感', name: '斜陽・ゴールデンアワー', content: 'warm golden hour directional sunlight, long soft shadows', isPinned: false },

    // Section 5: その他 (Others)
    { id: 'os_p5_1', section: 5, category: '除外・ネガティブ指定', name: '人物除外 (No People)', content: 'people, human, face, hands', isPinned: false, isNegative: true },
  ],
};
