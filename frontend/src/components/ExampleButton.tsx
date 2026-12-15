import React from 'react';
import styles from './ExampleButton.module.css';

/**
 * CSS Modules を使用したボタンコンポーネントの例
 * 
 * このコンポーネントは、CSS Modulesの使い方を示すサンプルです:
 * 1. styles オブジェクトからクラス名を参照
 * 2. 複数のクラスを組み合わせる方法
 * 3. 条件付きでクラスを適用する方法
 */

interface ExampleButtonProps {
  variant?: 'primary' | 'secondary';
  size?: 'small' | 'large';
  disabled?: boolean;
  children: React.ReactNode;
  onClick?: () => void;
}

export const ExampleButton: React.FC<ExampleButtonProps> = ({
  variant = 'primary',
  size,
  disabled = false,
  children,
  onClick,
}) => {
  // クラス名を動的に組み合わせる
  const classNames = [
    styles.button,
    styles[variant],
    size && styles[size],
    disabled && styles.disabled,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      className={classNames}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
};

/**
 * 使用例:
 * 
 * <ExampleButton variant="primary">保存</ExampleButton>
 * <ExampleButton variant="secondary" size="small">キャンセル</ExampleButton>
 * <ExampleButton variant="primary" size="large" disabled>無効</ExampleButton>
 * 
 * CSS Modulesの利点:
 * - クラス名の衝突を100%防止
 * - スタイルの影響範囲が明確
 * - TypeScriptで型補完が効く
 * - 未使用のスタイルを自動検出
 */
