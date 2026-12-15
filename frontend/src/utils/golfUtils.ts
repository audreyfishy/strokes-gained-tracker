/**
 * ゴルフ関連のユーティリティ関数
 */

/**
 * ライを正規化する関数（日本語/英語両方対応）
 * @param lie ライの種類
 * @returns 正規化されたライ ('tee', 'fairway', 'rough', 'sand', 'recovery', 'green')
 */
export const normalizeLie = (lie: string): string => {
  if (!lie) return 'unknown';
  const lower = lie.toLowerCase().trim();

  // 日本語から英語へのマッピング
  const mapping: { [key: string]: string } = {
    'ティーショット': 'tee',
    'ティー': 'tee',
    'tee': 'tee',
    'フェアウェイ': 'fairway',
    'fairway': 'fairway',
    'ラフ': 'rough',
    'rough': 'rough',
    'バンカー': 'sand',
    'bunker': 'sand',
    'sand': 'sand',
    'トラブル': 'recovery',
    'リカバリー': 'recovery',
    'recovery': 'recovery',
    'グリーン': 'green',
    'green': 'green',
  };

  return mapping[lower] || 'fairway';
};

/**
 * ライがグリーンかどうかを判定
 * @param lie ライの種類
 * @returns グリーンならtrue
 */
export const isGreen = (lie: string): boolean => {
  return normalizeLie(lie) === 'green';
};

/**
 * ライがティーショットかどうかを判定
 * @param lie ライの種類
 * @returns ティーショットならtrue
 */
export const isTee = (lie: string): boolean => {
  return normalizeLie(lie) === 'tee';
};

/**
 * ライがフェアウェイかどうかを判定
 * @param lie ライの種類
 * @returns フェアウェイならtrue
 */
export const isFairway = (lie: string): boolean => {
  return normalizeLie(lie) === 'fairway';
};

/**
 * ライがバンカーかどうかを判定
 * @param lie ライの種類
 * @returns バンカーならtrue
 */
export const isBunker = (lie: string): boolean => {
  return normalizeLie(lie) === 'sand';
};
