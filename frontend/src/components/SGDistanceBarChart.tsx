import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ChartOptions,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend
);

interface DistanceEntry {
  label: string;
  average: string;
  average_value?: number;
  samples: number;
  color: string;
}

interface SGDistanceBarChartProps {
  entries: DistanceEntry[];
  title?: string;
  unit?: 'yd' | 'ft';
  showSampleCount?: boolean;
}

export default function SGDistanceBarChart({
  entries,
  title = '距離別SG分析',
  unit = 'yd',
  showSampleCount = false,
}: SGDistanceBarChartProps) {
  if (entries.length === 0) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: '#6b7280' }}>
        データがありません
      </div>
    );
  }

  // データの準備
  const labels = entries.map((entry) => entry.label);
  const sgValues = entries.map((entry) => entry.average_value || parseFloat(entry.average) || 0);
  const sampleCounts = entries.map((entry) => entry.samples);

  // 色の設定 (正の値は緑系、負の値は赤系)
  const backgroundColors = sgValues.map((value) => {
    if (value > 0.1) return 'rgba(16, 185, 129, 0.7)'; // 緑 (良好)
    if (value > 0) return 'rgba(34, 197, 94, 0.5)'; // 薄緑
    if (value > -0.1) return 'rgba(251, 191, 36, 0.5)'; // 黄色
    if (value > -0.25) return 'rgba(249, 115, 22, 0.6)'; // オレンジ
    return 'rgba(239, 68, 68, 0.7)'; // 赤 (要改善)
  });

  const borderColors = sgValues.map((value) => {
    if (value > 0.1) return 'rgba(16, 185, 129, 1)';
    if (value > 0) return 'rgba(34, 197, 94, 1)';
    if (value > -0.1) return 'rgba(251, 191, 36, 1)';
    if (value > -0.25) return 'rgba(249, 115, 22, 1)';
    return 'rgba(239, 68, 68, 1)';
  });

  const data = {
    labels,
    datasets: [
      {
        label: 'SG値',
        data: sgValues,
        backgroundColor: backgroundColors,
        borderColor: borderColors,
        borderWidth: 2,
        borderRadius: 4,
      },
    ],
  };

  const options: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false,
      },
      title: {
        display: true,
        text: title,
        font: {
          size: 16,
          weight: 'bold',
        },
        color: '#0b1f33',
        padding: {
          top: 10,
          bottom: 20,
        },
      },
      tooltip: {
        backgroundColor: 'rgba(0, 0, 0, 0.8)',
        padding: 12,
        titleFont: {
          size: 14,
          weight: 'bold',
        },
        bodyFont: {
          size: 13,
        },
        callbacks: {
          label: (context) => {
            const parsedValue = context.parsed.y;
            const value = typeof parsedValue === 'number' ? parsedValue : 0;
            const index = context.dataIndex;
            const samples = sampleCounts[index];

            const lines = [
              `SG: ${value >= 0 ? '+' : ''}${value.toFixed(3)}`,
            ];

            if (showSampleCount) {
              lines.push(`サンプル数: ${samples}`);
            }

            return lines;
          },
          title: (context) => {
            return `${context[0].label} ${unit}`;
          },
        },
      },
    },
    scales: {
      x: {
        grid: {
          display: false,
        },
        ticks: {
          color: '#6b7280',
          font: {
            size: 11,
          },
          maxRotation: 45,
          minRotation: 0,
        },
      },
      y: {
        beginAtZero: true,
        grid: {
          color: 'rgba(0, 0, 0, 0.05)',
        },
        ticks: {
          color: '#6b7280',
          font: {
            size: 12,
          },
          callback: (value) => {
            const numValue = typeof value === 'number' ? value : parseFloat(value as string);
            return numValue >= 0 ? `+${numValue.toFixed(1)}` : numValue.toFixed(1);
          },
        },
        title: {
          display: true,
          text: 'Strokes Gained',
          color: '#0b1f33',
          font: {
            size: 13,
            weight: 'bold',
          },
        },
      },
    },
  };

  return (
    <div className="sg-distance-bar-chart" style={{ width: '100%', height: '400px', padding: '1rem' }}>
      <Bar data={data} options={options} />
      <div style={{ marginTop: '1rem', padding: '1rem', background: '#f9fafb', borderRadius: '8px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-around', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.875rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <div style={{ width: '16px', height: '16px', background: 'rgba(16, 185, 129, 0.7)', borderRadius: '3px' }} />
            <span>優秀 (&gt;+0.1)</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <div style={{ width: '16px', height: '16px', background: 'rgba(34, 197, 94, 0.5)', borderRadius: '3px' }} />
            <span>良好 (0~+0.1)</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <div style={{ width: '16px', height: '16px', background: 'rgba(251, 191, 36, 0.5)', borderRadius: '3px' }} />
            <span>平均的 (-0.1~0)</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <div style={{ width: '16px', height: '16px', background: 'rgba(249, 115, 22, 0.6)', borderRadius: '3px' }} />
            <span>要改善 (-0.25~-0.1)</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <div style={{ width: '16px', height: '16px', background: 'rgba(239, 68, 68, 0.7)', borderRadius: '3px' }} />
            <span>課題 (&lt;-0.25)</span>
          </div>
        </div>
      </div>
    </div>
  );
}
