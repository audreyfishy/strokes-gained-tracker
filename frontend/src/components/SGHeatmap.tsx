import React from 'react';

interface HolePerformance {
  hole_number: number;
  sg_off_tee: number;
  sg_approach: number;
  sg_around_green: number;
  sg_putting: number;
  total_sg: number;
  strokes: number;
  par: number;
}

interface SGHeatmapProps {
  holeData: HolePerformance[];
  title?: string;
}

export default function SGHeatmap({
  holeData,
  title = 'ホール別パフォーマンス',
}: SGHeatmapProps) {
  if (holeData.length === 0) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: '#6b7280' }}>
        データがありません
      </div>
    );
  }

  const categories = [
    { key: 'sg_off_tee', label: 'Off Tee' },
    { key: 'sg_approach', label: 'Approach' },
    { key: 'sg_around_green', label: 'Around Green' },
    { key: 'sg_putting', label: 'Putting' },
  ];

  // 色を計算する関数
  const getColor = (value: number): string => {
    if (value > 0.3) return '#10b981'; // 濃い緑
    if (value > 0.15) return '#34d399'; // 緑
    if (value > 0) return '#6ee7b7'; // 薄緑
    if (value === 0) return '#e5e7eb'; // グレー
    if (value > -0.15) return '#fbbf24'; // 黄色
    if (value > -0.3) return '#f59e0b'; // オレンジ
    if (value > -0.5) return '#f97316'; // 濃いオレンジ
    return '#ef4444'; // 赤
  };

  // テキスト色を決定 (背景色に応じて)
  const getTextColor = (value: number): string => {
    if (Math.abs(value) < 0.01) return '#6b7280'; // グレーの場合
    if (Math.abs(value) > 0.15) return '#ffffff'; // 濃い色の場合は白
    return '#0b1f33'; // 薄い色の場合は黒
  };

  return (
    <div className="sg-heatmap" style={{ width: '100%', padding: '1rem' }}>
      <h3 style={{ margin: '0 0 1.5rem 0', fontSize: '1.1rem', color: '#0b1f33', fontWeight: 'bold' }}>
        {title}
      </h3>

      <div style={{ overflowX: 'auto', paddingBottom: '1rem' }}>
        <div style={{ minWidth: '600px' }}>
          {/* ヘッダー */}
          <div style={{ display: 'grid', gridTemplateColumns: '80px repeat(18, 1fr)', gap: '2px', marginBottom: '2px' }}>
            <div style={{
              background: '#f3f4f6',
              padding: '0.5rem',
              fontWeight: 'bold',
              fontSize: '0.75rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#6b7280'
            }}>
              Category
            </div>
            {Array.from({ length: 18 }, (_, i) => (
              <div
                key={i}
                style={{
                  background: '#f3f4f6',
                  padding: '0.5rem',
                  textAlign: 'center',
                  fontWeight: 'bold',
                  fontSize: '0.75rem',
                  color: '#374151'
                }}
              >
                {i + 1}
              </div>
            ))}
          </div>

          {/* データ行 */}
          {categories.map((category) => (
            <div
              key={category.key}
              style={{
                display: 'grid',
                gridTemplateColumns: '80px repeat(18, 1fr)',
                gap: '2px',
                marginBottom: '2px',
              }}
            >
              {/* カテゴリラベル */}
              <div
                style={{
                  background: '#f9fafb',
                  padding: '0.5rem',
                  fontWeight: '600',
                  fontSize: '0.7rem',
                  display: 'flex',
                  alignItems: 'center',
                  color: '#4b5563',
                  borderRight: '2px solid #e5e7eb'
                }}
              >
                {category.label}
              </div>

              {/* 各ホールのセル */}
              {Array.from({ length: 18 }, (_, i) => {
                const holeNum = i + 1;
                const holePerf = holeData.find((h) => h.hole_number === holeNum);
                const value = holePerf ? holePerf[category.key as keyof HolePerformance] as number : 0;

                return (
                  <div
                    key={holeNum}
                    style={{
                      background: getColor(value),
                      padding: '0.5rem',
                      textAlign: 'center',
                      fontSize: '0.75rem',
                      fontWeight: '600',
                      color: getTextColor(value),
                      cursor: 'pointer',
                      transition: 'transform 0.2s',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '40px'
                    }}
                    title={`ホール${holeNum} ${category.label}: ${value >= 0 ? '+' : ''}${value.toFixed(2)}`}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = 'scale(1.1)';
                      e.currentTarget.style.zIndex = '10';
                      e.currentTarget.style.boxShadow = '0 4px 6px rgba(0,0,0,0.1)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = 'scale(1)';
                      e.currentTarget.style.zIndex = '1';
                      e.currentTarget.style.boxShadow = 'none';
                    }}
                  >
                    {value !== 0 && (value >= 0 ? '+' : '')}{value.toFixed(1)}
                  </div>
                );
              })}
            </div>
          ))}

          {/* 合計行 */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '80px repeat(18, 1fr)',
              gap: '2px',
              marginTop: '8px',
              paddingTop: '8px',
              borderTop: '2px solid #d1d5db'
            }}
          >
            <div
              style={{
                background: '#e5e7eb',
                padding: '0.5rem',
                fontWeight: 'bold',
                fontSize: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                color: '#1f2937',
              }}
            >
              Total SG
            </div>
            {Array.from({ length: 18 }, (_, i) => {
              const holeNum = i + 1;
              const holePerf = holeData.find((h) => h.hole_number === holeNum);
              const value = holePerf ? holePerf.total_sg : 0;

              return (
                <div
                  key={holeNum}
                  style={{
                    background: getColor(value),
                    padding: '0.5rem',
                    textAlign: 'center',
                    fontSize: '0.8rem',
                    fontWeight: 'bold',
                    color: getTextColor(value),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '40px'
                  }}
                  title={`ホール${holeNum} Total SG: ${value >= 0 ? '+' : ''}${value.toFixed(2)}`}
                >
                  {value !== 0 && (value >= 0 ? '+' : '')}{value.toFixed(1)}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 凡例 */}
      <div style={{ marginTop: '1.5rem', padding: '1rem', background: '#f9fafb', borderRadius: '8px' }}>
        <div style={{ fontSize: '0.85rem', fontWeight: '600', marginBottom: '0.5rem', color: '#374151' }}>
          SG値の評価
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', fontSize: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <div style={{ width: '20px', height: '20px', background: '#10b981', borderRadius: '3px' }} />
            <span>&gt;+0.3</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <div style={{ width: '20px', height: '20px', background: '#34d399', borderRadius: '3px' }} />
            <span>+0.15~0.3</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <div style={{ width: '20px', height: '20px', background: '#6ee7b7', borderRadius: '3px' }} />
            <span>0~0.15</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <div style={{ width: '20px', height: '20px', background: '#e5e7eb', borderRadius: '3px' }} />
            <span>0</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <div style={{ width: '20px', height: '20px', background: '#fbbf24', borderRadius: '3px' }} />
            <span>-0.15~0</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <div style={{ width: '20px', height: '20px', background: '#f59e0b', borderRadius: '3px' }} />
            <span>-0.3~-0.15</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <div style={{ width: '20px', height: '20px', background: '#f97316', borderRadius: '3px' }} />
            <span>-0.5~-0.3</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <div style={{ width: '20px', height: '20px', background: '#ef4444', borderRadius: '3px' }} />
            <span>&lt;-0.5</span>
          </div>
        </div>
      </div>
    </div>
  );
}
