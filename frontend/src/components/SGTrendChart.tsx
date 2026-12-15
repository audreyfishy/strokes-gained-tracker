import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line } from 'react-chartjs-2';

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

interface RoundData {
  date: string;
  sgTotal: number;
  sgOffTee: number;
  sgApproach: number;
  sgAroundGreen: number;
  sgPutting: number;
}

interface SGTrendChartProps {
  rounds: RoundData[];
  showCategories?: boolean;
}

const SGTrendChart = ({
  rounds,
  showCategories = false,
}: SGTrendChartProps) => {
  // Sort rounds by date
  const sortedRounds = [...rounds].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  const labels = sortedRounds.map((round) =>
    new Date(round.date).toLocaleDateString('ja-JP', {
      month: 'short',
      day: 'numeric',
    })
  );

  const datasets = [
    {
      label: 'SG Total',
      data: sortedRounds.map((round) => round.sgTotal),
      borderColor: 'rgba(75, 192, 192, 1)',
      backgroundColor: 'rgba(75, 192, 192, 0.1)',
      tension: 0.3,
      borderWidth: 2,
      pointRadius: 4,
      pointHoverRadius: 6,
      fill: true,
    },
  ];

  if (showCategories) {
    datasets.push(
      {
        label: 'Off the Tee',
        data: sortedRounds.map((round) => round.sgOffTee),
        borderColor: 'rgba(255, 99, 132, 1)',
        backgroundColor: 'rgba(255, 99, 132, 0.1)',
        tension: 0.3,
        borderWidth: 2,
        pointRadius: 3,
        pointHoverRadius: 5,
        fill: false,
      },
      {
        label: 'Approach',
        data: sortedRounds.map((round) => round.sgApproach),
        borderColor: 'rgba(54, 162, 235, 1)',
        backgroundColor: 'rgba(54, 162, 235, 0.1)',
        tension: 0.3,
        borderWidth: 2,
        pointRadius: 3,
        pointHoverRadius: 5,
        fill: false,
      },
      {
        label: 'Around the Green',
        data: sortedRounds.map((round) => round.sgAroundGreen),
        borderColor: 'rgba(255, 206, 86, 1)',
        backgroundColor: 'rgba(255, 206, 86, 0.1)',
        tension: 0.3,
        borderWidth: 2,
        pointRadius: 3,
        pointHoverRadius: 5,
        fill: false,
      },
      {
        label: 'Putting',
        data: sortedRounds.map((round) => round.sgPutting),
        borderColor: 'rgba(153, 102, 255, 1)',
        backgroundColor: 'rgba(153, 102, 255, 0.1)',
        tension: 0.3,
        borderWidth: 2,
        pointRadius: 3,
        pointHoverRadius: 5,
        fill: false,
      }
    );
  }

  const data = {
    labels,
    datasets,
  };

  // Calculate Y-axis range based on data
  const allValues = sortedRounds.flatMap((round) => [
    round.sgTotal,
    ...(showCategories ? [round.sgOffTee, round.sgApproach, round.sgAroundGreen, round.sgPutting] : []),
  ]);
  const minValue = Math.min(...allValues, 0);
  const maxValue = Math.max(...allValues, 0);
  const padding = Math.max(Math.abs(maxValue - minValue) * 0.15, 1);
  const yMin = Math.floor((minValue - padding) * 2) / 2;
  const yMax = Math.ceil((maxValue + padding) * 2) / 2;

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: true,
        position: 'top' as const,
        labels: {
          font: {
            size: 12,
          },
          padding: 15,
          usePointStyle: true,
        },
      },
      title: {
        display: false,
      },
      tooltip: {
        backgroundColor: 'rgba(0, 0, 0, 0.8)',
        padding: 12,
        titleFont: {
          size: 14,
          weight: 'bold' as const,
        },
        bodyFont: {
          size: 13,
        },
        callbacks: {
          label: function (context: any) {
            let label = context.dataset.label || '';
            if (label) {
              label += ': ';
            }
            if (context.parsed.y !== null) {
              const value = context.parsed.y;
              const prefix = value > 0 ? '+' : '';
              label += prefix + value.toFixed(2);
            }
            return label;
          },
        },
      },
    },
    scales: {
      y: {
        min: yMin,
        max: yMax,
        grid: {
          color: (context: any) => {
            if (context.tick.value === 0) {
              return 'rgba(0, 0, 0, 0.3)';
            }
            return 'rgba(0, 0, 0, 0.08)';
          },
          lineWidth: (context: any) => {
            if (context.tick.value === 0) {
              return 2;
            }
            return 1;
          },
        },
        ticks: {
          font: {
            size: 11,
          },
          color: '#666',
          callback: function (value: string | number) {
            const numValue = typeof value === 'string' ? parseFloat(value) : value;
            const prefix = numValue > 0 ? '+' : '';
            return prefix + numValue.toFixed(1);
          },
        },
        title: {
          display: true,
          text: 'Strokes Gained',
          font: {
            size: 12,
            weight: 'bold' as const,
          },
        },
      },
      x: {
        grid: {
          display: false,
        },
        ticks: {
          font: {
            size: 11,
          },
          color: '#666',
          maxRotation: 45,
          minRotation: 0,
        },
      },
    },
  };

  return (
    <div className="sg-trend-chart" style={{ height: '280px', width: '100%' }}>
      <Line data={data} options={options} />
    </div>
  );
};

export default SGTrendChart;
