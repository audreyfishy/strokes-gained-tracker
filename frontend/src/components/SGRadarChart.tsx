import React from 'react';
import {
  Chart as ChartJS,
  RadialLinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip,
  Legend,
} from 'chart.js';
import { Radar } from 'react-chartjs-2';

// Register Chart.js components
ChartJS.register(
  RadialLinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip,
  Legend
);

interface Comparison {
  label: string;
  offTee: number;
  approach: number;
  aroundGreen: number;
  putting: number;
  color?: string;
}

interface SGRadarChartProps {
  sgOffTee: number;
  sgApproach: number;
  sgAroundGreen: number;
  sgPutting: number;
  pgaBaseline?: Comparison | null;
  selectedPlayer?: Comparison | null;
}

const SGRadarChart: React.FC<SGRadarChartProps> = ({
  sgOffTee,
  sgApproach,
  sgAroundGreen,
  sgPutting,
  pgaBaseline,
  selectedPlayer,
}) => {
  const datasets: any[] = [
    {
      label: 'あなたのSG',
      data: [sgOffTee, sgApproach, sgAroundGreen, sgPutting],
      backgroundColor: 'rgba(14, 165, 233, 0.2)',
      borderColor: 'rgba(14, 165, 233, 1)',
      borderWidth: 2,
      pointBackgroundColor: 'rgba(14, 165, 233, 1)',
      pointBorderColor: '#fff',
      pointHoverBackgroundColor: '#fff',
      pointHoverBorderColor: 'rgba(14, 165, 233, 1)',
      pointRadius: 5,
    },
  ];

  // 選手を選んでいない場合のみPGA平均を表示
  if (!selectedPlayer && pgaBaseline) {
    datasets.push({
      label: pgaBaseline.label || 'PGA平均',
      data: [
        pgaBaseline.offTee,
        pgaBaseline.approach,
        pgaBaseline.aroundGreen,
        pgaBaseline.putting,
      ],
      backgroundColor: 'rgba(239, 68, 68, 0.12)',
      borderColor: 'rgba(239, 68, 68, 0.85)',
      borderWidth: 2,
      borderDash: [6, 6],
      pointBackgroundColor: 'rgba(239, 68, 68, 1)',
      pointBorderColor: '#fff',
      pointHoverBackgroundColor: '#fff',
      pointHoverBorderColor: 'rgba(239, 68, 68, 1)',
      pointRadius: 4,
    });
  }

  // 選手を選んでいる場合は選手のデータを表示
  if (selectedPlayer) {
    datasets.push({
      label: selectedPlayer.label,
      data: [
        selectedPlayer.offTee,
        selectedPlayer.approach,
        selectedPlayer.aroundGreen,
        selectedPlayer.putting,
      ],
      backgroundColor: 'rgba(16, 185, 129, 0.15)',
      borderColor: 'rgba(16, 185, 129, 0.85)',
      borderWidth: 2,
      pointBackgroundColor: 'rgba(16, 185, 129, 1)',
      pointBorderColor: '#fff',
      pointHoverBackgroundColor: '#fff',
      pointHoverBorderColor: 'rgba(16, 185, 129, 1)',
      pointRadius: 4,
    });
  }

  const data = {
    labels: [
      'OTT',
      'APP',
      'ARG',
      'PUT',
    ],
    datasets,
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      r: {
        angleLines: {
          display: true,
          color: 'rgba(0, 0, 0, 0.1)',
        },
        grid: {
          color: 'rgba(0, 0, 0, 0.1)',
        },
        pointLabels: {
          font: {
            size: 13,
            weight: 700,
          },
          color: '#1e293b',
          padding: 12,
        },
        ticks: {
          display: true,
          stepSize: 0.5,
          font: {
            size: 10,
          },
          color: '#666',
          backdropColor: 'transparent',
        },
        suggestedMin: -1,
        suggestedMax: 1,
      },
    },
    plugins: {
      legend: {
        display: true,
        position: 'bottom' as const,
        labels: {
          font: {
            size: 11,
          },
          padding: 15,
          usePointStyle: true,
          boxWidth: 11,
        },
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
            if (context.parsed.r !== null) {
              label += context.parsed.r.toFixed(2);
            }
            return label;
          },
        },
      },
    },
  };

  return (
    <div className="sg-radar-chart">
      <Radar data={data} options={options} />
    </div>
  );
};

export default SGRadarChart;
