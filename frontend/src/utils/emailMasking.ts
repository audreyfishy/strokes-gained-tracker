/**
 * メールアドレスをマスキングする関数
 * セキュリティ向上のため、メールアドレスの一部を隠す
 * 
 * 例:
 * - user@example.com → u***@example.com
 * - longusername@domain.co.jp → lon***@domain.co.jp
 */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return '';

  const [localPart, domain] = email.split('@');
  
  if (!domain) return email; // @が含まれない場合はそのまま返す

  // ローカル部分をマスキング
  let maskedLocal: string;
  if (localPart.length <= 3) {
    // 3文字以下の場合は最初の1文字のみ表示
    maskedLocal = localPart.charAt(0) + '***';
  } else {
    // 4文字以上の場合は最初の3文字を表示
    maskedLocal = localPart.substring(0, 3) + '***';
  }

  return `${maskedLocal}@${domain}`;
}

/**
 * 表示名がない場合にメールアドレスの@前の部分を使用する関数
 * メールアドレス全体は表示しない
 */
export function getDisplayNameFromEmail(email: string | null | undefined): string {
  if (!email) return 'ユーザー';

  const [localPart] = email.split('@');
  return localPart || 'ユーザー';
}
