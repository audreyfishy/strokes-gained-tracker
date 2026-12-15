import React, { useState, useEffect } from 'react';
import { useModal } from './ModalContext';
import styles from './ClubSelector.module.css';

export interface Club {
  id: string;
  name: string;
  category: string;
}

interface ClubSelectorProps {
  isOpen: boolean;
  onClose: () => void;
  selectedClubs: Club[];
  onSave: (clubs: Club[]) => void;
}

export const AVAILABLE_CLUBS: Club[] = [
  // ウッド (Woods)
  { id: 'DW', name: 'DW', category: 'Woods' },
  { id: '2W', name: '2W', category: 'Woods' },
  { id: '3W', name: '3W', category: 'Woods' },
  { id: '4W', name: '4W', category: 'Woods' },
  { id: '5W', name: '5W', category: 'Woods' },
  { id: '7W', name: '7W', category: 'Woods' },
  { id: '9W', name: '9W', category: 'Woods' },

  // ユーティリティ (Utility)
  { id: '2U', name: '2U', category: 'Utility' },
  { id: '3U', name: '3U', category: 'Utility' },
  { id: '4U', name: '4U', category: 'Utility' },
  { id: '5U', name: '5U', category: 'Utility' },
  { id: '6U', name: '6U', category: 'Utility' },
  { id: '7U', name: '7U', category: 'Utility' },
  { id: '8U', name: '8U', category: 'Utility' },
  { id: '9U', name: '9U', category: 'Utility' },

  // アイアン (Irons)
  { id: '0I', name: '0I', category: 'Irons' },
  { id: '1I', name: '1I', category: 'Irons' },
  { id: '2I', name: '2I', category: 'Irons' },
  { id: '3I', name: '3I', category: 'Irons' },
  { id: '4I', name: '4I', category: 'Irons' },
  { id: '5I', name: '5I', category: 'Irons' },
  { id: '6I', name: '6I', category: 'Irons' },
  { id: '7I', name: '7I', category: 'Irons' },
  { id: '8I', name: '8I', category: 'Irons' },
  { id: '9I', name: '9I', category: 'Irons' },

  // ウェッジ (Wedges)
  { id: 'PW', name: 'PW', category: 'Wedges' },
  { id: 'AW', name: 'AW', category: 'Wedges' },
  { id: 'SW', name: 'SW', category: 'Wedges' },
  { id: 'LW', name: 'LW', category: 'Wedges' },

  // その他
  { id: 'PT', name: 'PT', category: 'Others' },
  { id: 'CH', name: 'CH', category: 'Others' },
];

export const CATEGORY_NAMES: { [key: string]: string } = {
  Woods: 'ウッド',
  Utility: 'ユーティリティ',
  Irons: 'アイアン',
  Wedges: 'ウェッジ',
  Others: 'その他',
};

const ClubSelector: React.FC<ClubSelectorProps> = ({ isOpen, onClose, selectedClubs, onSave }) => {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pendingClubId, setPendingClubId] = useState<string>('');
  const { showModal } = useModal();

  useEffect(() => {
    // Initialize with current selection
    setSelected(new Set(selectedClubs.map(c => c.id)));
  }, [selectedClubs, isOpen]);

  const handleToggle = (clubId: string) => {
    const newSelected = new Set(selected);
    if (newSelected.has(clubId)) {
      // 選択済みのクラブをクリックした場合は削除
      newSelected.delete(clubId);
    } else {
      // 未選択のクラブをクリックした場合
      if (newSelected.size >= 14) {
        // 14本以上選択されている場合は、削除してから追加するか確認
        showModal({
          title: '確認',
          message: 'クラブは最大14本まで選択できます。既存のクラブを削除してこのクラブを追加しますか？',
          onConfirm: () => {
            const updatedSelected = new Set(selected);
            // 最初のクラブを削除して新しいクラブを追加
            const firstClub = Array.from(updatedSelected)[0];
            updatedSelected.delete(firstClub);
            updatedSelected.add(clubId);
            setSelected(updatedSelected);
          },
          confirmText: '削除して追加',
          cancelText: 'キャンセル',
          type: 'warning'
        });
        return;
      }
      newSelected.add(clubId);
    }
    setSelected(newSelected);
  };

  const handleSave = () => {
    const clubs = AVAILABLE_CLUBS.filter(c => selected.has(c.id));
    onSave(clubs);
    onClose();
  };

  const handleCancel = () => {
    // Reset to original selection
    setSelected(new Set(selectedClubs.map(c => c.id)));
    onClose();
  };

  if (!isOpen) return null;

  const clubsByCategory = AVAILABLE_CLUBS.reduce((acc, club) => {
    if (!acc[club.category]) {
      acc[club.category] = [];
    }
    acc[club.category].push(club);
    return acc;
  }, {} as { [key: string]: Club[] });

  return (
    <div className={styles.overlay} onClick={handleCancel}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2>クラブ選択</h2>
          <p className={styles.clubCount}>
            選択中: {selected.size} / 14本
          </p>
          <button className={styles.closeBtn} onClick={handleCancel}>×</button>
        </div>

        <div className={styles.body}>
          {Object.entries(clubsByCategory).map(([category, clubs]) => (
            <div key={category} className={styles.category}>
              <h3>{CATEGORY_NAMES[category]}</h3>
              <div className={styles.grid}>
                {clubs.map(club => (
                  <button
                    key={club.id}
                    className={`${styles.clubBtn} ${selected.has(club.id) ? styles.selected : ''}`}
                    onClick={() => handleToggle(club.id)}
                  >
                    {club.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className={styles.footer}>
          <button className={styles.btnCancel} onClick={handleCancel}>
            キャンセル
          </button>
          <button className={styles.btnSave} onClick={handleSave}>
            保存
          </button>
        </div>
      </div>
    </div>
  );
};

export default ClubSelector;
